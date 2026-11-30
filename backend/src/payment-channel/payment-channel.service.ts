import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { PaymentChannelEntity } from './entities/payment-channel.entity';
import { PaymentChannelLogEntity } from './entities/payment-channel-log.entity';
import { CreatePaymentChannelDto } from './dto/create-payment-channel.dto';
import { UpdatePaymentChannelDto } from './dto/update-payment-channel.dto';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';

/**
 * 出入金渠道服务
 */
@Injectable()
export class PaymentChannelService implements OnModuleInit {
  private readonly logger = new Logger(PaymentChannelService.name);

  constructor(
    @InjectRepository(PaymentChannelEntity)
    private readonly channelRepository: Repository<PaymentChannelEntity>,
    @InjectRepository(PaymentChannelLogEntity)
    private readonly logRepository: Repository<PaymentChannelLogEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 启动时若渠道表为空，seed 两条默认渠道（Visa 入金收单 + OCT 出金）
   */
  async onModuleInit(): Promise<void> {
    try {
      const count = await this.channelRepository.count();
      if (count > 0) {
        return;
      }

      const seedChannels = this.channelRepository.create([
        {
          type: 'deposit',
          name: 'Visa 信用卡入金（默认渠道）',
          region: 'VN',
          provider: 'Visa 收单',
          merchantId: 'VISA-ACQUIRING',
          cardBrand: 'VISA',
          feeRate: 0,
          feeFixedUsd: null,
          perTxLimit: 10000,
          dailyLimit: 50000,
          currencies: ['VND'],
          threeDs: true,
          originalCardOnly: false,
          enabled: true,
          sort: 1,
          systemBankName: 'Visa 收单',
          systemAccountName: 'J.P. Trading',
          systemAccountNumber: 'VISA-ACQUIRING',
          updater: 'system',
        },
        {
          type: 'withdraw',
          name: 'Visa 原卡退回 OCT（默认渠道）',
          region: 'VN',
          provider: 'Visa 收单',
          merchantId: 'VISA-ACQUIRING-OCT',
          cardBrand: 'VISA',
          feeRate: 0,
          feeFixedUsd: 2,
          perTxLimit: 5000,
          dailyLimit: 20000,
          currencies: [],
          threeDs: false,
          originalCardOnly: true,
          enabled: true,
          sort: 2,
          systemBankName: null,
          systemAccountName: null,
          systemAccountNumber: null,
          updater: 'system',
        },
      ]);
      await this.channelRepository.save(seedChannels);
      this.logger.log('payment_channels 表为空，已 seed 默认入金/出金渠道');
    } catch (error) {
      // seed 失败不阻断启动
      this.logger.error('seed 默认支付渠道失败:', error);
    }
  }

  /**
   * decimal 列返回值为字符串，统一转数字并补充管理端字段（updatedTime）
   */
  private toChannelDto(channel: PaymentChannelEntity): Record<string, any> {
    return {
      ...channel,
      feeRate: Number(channel.feeRate),
      feeFixedUsd:
        channel.feeFixedUsd === null || channel.feeFixedUsd === undefined
          ? null
          : Number(channel.feeFixedUsd),
      perTxLimit: Number(channel.perTxLimit),
      dailyLimit: Number(channel.dailyLimit),
      currencies: Array.isArray(channel.currencies) ? channel.currencies : [],
      updatedTime: channel.updateTime,
    };
  }

  /**
   * 用户侧：获取指定类型已启用的渠道，按 sort 升序
   */
  async findEnabledByType(type: 'deposit' | 'withdraw'): Promise<Record<string, any>[]> {
    const channels = await this.channelRepository.find({
      where: { type, enabled: true },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return channels.map((channel) => this.toChannelDto(channel));
  }

  /**
   * 渠道地区是否覆盖指定国家（用户侧准入匹配）：
   * - region 支持逗号分隔多国（如 'VN,TH'），'*' 或 'GLOBAL' 表示全地区通用；
   * - 渠道未配置地区（空）视为不参与国家匹配（fail-closed：仅当用户国家未知时才回退使用）。
   */
  regionCovers(region: string | null | undefined, countryCode: string): boolean {
    const normalized = (region || '').trim().toUpperCase();
    if (!normalized) return false;
    if (normalized === '*' || normalized === 'GLOBAL') return true;
    return normalized.split(',').some((part) => part.trim() === countryCode);
  }

  /**
   * 国家入参归一化：兼容国家名（中文名/英文名）与 ISO 码。
   * 历史问题：APP 旧版本把 user.country 国家名（如「中国台湾」）直接当国家码传入，
   * 与渠道地区 ISO 码匹配必然失败 → fail-closed 返回空 → 前端回退兜底收款账户，
   * 后台调整收款方信息不生效。这里按开户国家配置（码→中文名→英文名）容错解析，
   * 与 deposit/withdrawal 服务的国家解析口径一致。
   */
  private async normalizeCountryCode(country: string): Promise<string> {
    const raw = (country || '').trim();
    if (!raw) return '';
    if (/^[A-Z]{2}$/.test(raw.toUpperCase())) return raw.toUpperCase();
    try {
      const repo = this.dataSource.getRepository(CountryConfigEntity);
      const config =
        (await repo.findOne({ where: { countryNameZh: raw } })) ||
        (await repo.findOne({ where: { countryNameEn: raw } }));
      if (config?.countryCode) return String(config.countryCode).toUpperCase();
    } catch {
      // 配置表不可用时按原值返回（保持 fail-closed 语义）
    }
    return raw.toUpperCase();
  }

  /**
   * 用户侧：按开户国家匹配已启用渠道。
   * countryCode 为空（未开户/历史数据无国家）时保持原口径返回全部启用渠道，
   * 避免老用户被误伤；国家已知但无匹配渠道时返回空数组，由调用方 fail-closed 拒绝。
   */
  async findEnabledByTypeForCountry(
    type: 'deposit' | 'withdraw',
    countryCode: string,
  ): Promise<Record<string, any>[]> {
    const channels = await this.findEnabledByType(type);
    const code = await this.normalizeCountryCode(countryCode);
    if (!code) return channels;
    return channels.filter((channel) => this.regionCovers(channel.region as string, code));
  }

  /**
   * 管理端：渠道列表 + 变更留痕（契约：GET /admin/payment-channels）
   */
  async findAllAdmin(): Promise<{
    channels: Record<string, any>[];
    logs: Record<string, any>[];
  }> {
    const channels = await this.channelRepository.find({
      order: { type: 'ASC', sort: 'ASC', id: 'ASC' },
    });
    const logs = await this.logRepository.find({ order: { id: 'DESC' } });

    return {
      channels: channels.map((channel) => this.toChannelDto(channel)),
      logs: logs.map((log) => ({
        id: log.id,
        time: log.createTime,
        operator: log.operator,
        action: log.action,
        detail: log.detail,
      })),
    };
  }

  /**
   * 管理端：新增渠道（契约：POST /admin/payment-channels）
   */
  async create(data: CreatePaymentChannelDto, operator: string): Promise<Record<string, any>> {
    // 商户号在同类型 + 同国家/地区内唯一（同一收单商户号可签约覆盖多个国家/地区，跨地区复用合法）
    const region = data.region || 'VN';
    const duplicated = await this.channelRepository.findOne({
      where: { type: data.type, region, merchantId: data.merchantId },
    });
    if (duplicated) {
      throw new BadRequestException('该国家/地区下同类型渠道已存在相同商户号，请检查后重新填写');
    }
    const channel = this.channelRepository.create({
      type: data.type,
      name: data.name,
      region,
      provider: data.provider,
      merchantId: data.merchantId,
      cardBrand: 'VISA',
      feeRate: data.feeRate,
      feeFixedUsd: data.feeFixedUsd ?? null,
      perTxLimit: data.perTxLimit,
      dailyLimit: data.dailyLimit,
      currencies: data.currencies ?? [],
      threeDs: data.threeDs ?? false,
      originalCardOnly: data.type === 'withdraw', // 出金原卡校验强制开启
      enabled: data.enabled ?? true,
      sort: 0,
      systemBankName: data.systemBankName ?? (data.type === 'deposit' ? data.provider : null),
      systemAccountName: data.systemAccountName ?? (data.type === 'deposit' ? 'J.P. Trading' : null),
      systemAccountNumber: data.systemAccountNumber ?? (data.type === 'deposit' ? data.merchantId : null),
      updater: operator,
    });
    const saved = await this.channelRepository.save(channel);

    await this.logRepository.save(
      this.logRepository.create({
        channelId: saved.id,
        action: 'create',
        detail: `新增${saved.type === 'deposit' ? '入金' : '出金'}渠道 ${saved.id}（${saved.name}），收单机构 ${saved.provider}`,
        operator,
      }),
    );

    return this.toChannelDto(saved);
  }

  /**
   * 管理端：编辑渠道配置（契约：PUT /admin/payment-channels/:id）
   */
  async update(
    id: number,
    data: UpdatePaymentChannelDto,
    operator: string,
  ): Promise<Record<string, any> | null> {
    const channel = await this.channelRepository.findOne({ where: { id } });
    if (!channel) {
      return null;
    }

    const changes: string[] = [];
    if (data.provider !== undefined && data.provider !== channel.provider) {
      changes.push(`收单机构：${channel.provider} → ${data.provider}`);
      channel.provider = data.provider;
    }
    if (data.merchantId !== undefined && data.merchantId !== channel.merchantId) {
      changes.push(`商户号：${channel.merchantId} → ${data.merchantId}`);
      channel.merchantId = data.merchantId;
    }
    if (data.feeRate !== undefined && Number(data.feeRate) !== Number(channel.feeRate)) {
      changes.push(`手续费率：${Number(channel.feeRate)}% → ${Number(data.feeRate)}%`);
      channel.feeRate = data.feeRate;
    }
    if (data.feeFixedUsd !== undefined) {
      const nextFixed = data.feeFixedUsd === null ? null : Number(data.feeFixedUsd);
      const currentFixed =
        channel.feeFixedUsd === null || channel.feeFixedUsd === undefined
          ? null
          : Number(channel.feeFixedUsd);
      if (nextFixed !== currentFixed) {
        changes.push(
          `固定手续费：${currentFixed === null ? '-' : currentFixed} → ${nextFixed === null ? '-' : nextFixed} USD/笔`,
        );
        channel.feeFixedUsd = nextFixed;
      }
    }
    if (data.perTxLimit !== undefined && Number(data.perTxLimit) !== Number(channel.perTxLimit)) {
      changes.push(`单笔限额：${Number(channel.perTxLimit)} → ${Number(data.perTxLimit)} USD`);
      channel.perTxLimit = data.perTxLimit;
    }
    if (data.dailyLimit !== undefined && Number(data.dailyLimit) !== Number(channel.dailyLimit)) {
      changes.push(`日累计限额：${Number(channel.dailyLimit)} → ${Number(data.dailyLimit)} USD`);
      channel.dailyLimit = data.dailyLimit;
    }
    if (data.currencies !== undefined && channel.type === 'deposit') {
      const current = Array.isArray(channel.currencies) ? channel.currencies : [];
      const next = data.currencies ?? [];
      const changed =
        current.length !== next.length || next.some((code) => !current.includes(code));
      if (changed) {
        changes.push(`支持币种：${current.join('/') || '-'} → ${next.join('/') || '-'}`);
        channel.currencies = next;
      }
    }
    if (data.threeDs !== undefined && channel.type === 'deposit' && data.threeDs !== channel.threeDs) {
      changes.push(`3DS 验证：${channel.threeDs ? '开' : '关'} → ${data.threeDs ? '开' : '关'}`);
      channel.threeDs = data.threeDs;
    }
    const acctFields: Array<[string, 'systemBankName' | 'systemAccountName' | 'systemAccountNumber']> = [
      ['收款银行', 'systemBankName'],
      ['收款户名', 'systemAccountName'],
      ['收款账号', 'systemAccountNumber'],
    ];
    for (const [label, key] of acctFields) {
      if (data[key] === undefined) continue;
      const next = data[key] === null ? null : String(data[key]).trim() || null;
      const current = channel[key] === undefined ? null : channel[key];
      if (next !== current) {
        changes.push(`${label}：${current ?? '-'} → ${next ?? '-'}`);
        channel[key] = next;
      }
    }

    channel.updater = operator;
    const saved = await this.channelRepository.save(channel);

    await this.logRepository.save(
      this.logRepository.create({
        channelId: channel.id,
        action: 'update',
        detail: changes.length
          ? `渠道 ${channel.id}（${channel.name}）${changes.join('；')}`
          : `渠道 ${channel.id}（${channel.name}）配置已保存（无变更项）`,
        operator,
      }),
    );

    return this.toChannelDto(saved);
  }

  /**
   * 管理端：启用/停用渠道（契约：PUT /admin/payment-channels/:id/toggle）
   */
  async toggle(id: number, operator: string): Promise<Record<string, any> | null> {
    const channel = await this.channelRepository.findOne({ where: { id } });
    if (!channel) {
      return null;
    }

    channel.enabled = !channel.enabled;
    channel.updater = operator;
    const saved = await this.channelRepository.save(channel);

    await this.logRepository.save(
      this.logRepository.create({
        channelId: channel.id,
        action: channel.enabled ? 'enable' : 'disable',
        detail: `${channel.enabled ? '启用' : '停用'}渠道 ${channel.id}（${channel.name}）`,
        operator,
      }),
    );

    return this.toChannelDto(saved);
  }
}
