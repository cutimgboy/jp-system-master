import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExchangeRateEntity } from './entities/exchange-rate.entity';
import { ExchangeRateLogEntity } from './entities/exchange-rate-log.entity';
import { CreateExchangeRateDto, UpdateExchangeRateDto } from './dto/exchange-rate.dto';
import { StaffAlertService } from '../alert/alert.service';
import { AlertConfigService } from '../alert/alert-config.service';

/** 时间桶工具：yyyymmddHHmm / yyyymmdd 格式（事件去重键用） */
function fmtBucket(d: Date, withMinutes: boolean): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}`;
  return withMinutes ? `${base}${p(d.getMinutes())}` : base;
}

/**
 * 汇率配置服务
 * seed 基准：1 USD 兑换该币种金额（用户侧 GET /api/exchange-rates；管理端 /admin/exchange-rates）
 */
@Injectable()
export class ExchangeRateService implements OnModuleInit {
  private readonly logger = new Logger(ExchangeRateService.name);

  constructor(
    @InjectRepository(ExchangeRateEntity)
    private readonly rateRepository: Repository<ExchangeRateEntity>,
    @InjectRepository(ExchangeRateLogEntity)
    private readonly logRepository: Repository<ExchangeRateLogEntity>,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
  ) {}

  /** 各币种最后一次写入失败的 dedupKey（恢复通知用：成功后指向原失败告警） */
  private readonly fxLastFailDedup = new Map<string, string>();

  /**
   * 启动时补齐默认币种（幂等：只插入缺失币种，不覆盖后台已配置的汇率）
   * 覆盖范围 = USD/USDT 基准 + 开户国家配置（registration_country_config）全部 supported 国家的本币
   * seed 基准：1 USD 兑换该币种金额，均为后台可手动覆盖的基准值
   */
  private static readonly SEED_RATES: Array<{ code: string; name: string; symbol: string; ratePerUsd: number }> = [
    { code: 'USD', name: '美元', symbol: '$', ratePerUsd: 1 },
    { code: 'USDT', name: 'USDT（泰达币）', symbol: '₮', ratePerUsd: 1 },
    // 东南亚
    { code: 'VND', name: '越南盾', symbol: '₫', ratePerUsd: 25450 },
    { code: 'THB', name: '泰国铢', symbol: '฿', ratePerUsd: 32.5 },
    { code: 'IDR', name: '印度尼西亚盾', symbol: 'Rp', ratePerUsd: 15800 },
    { code: 'MYR', name: '马来西亚林吉特', symbol: 'RM', ratePerUsd: 4.45 },
    { code: 'SGD', name: '新加坡元', symbol: 'S$', ratePerUsd: 1.34 },
    { code: 'KHR', name: '柬埔寨瑞尔', symbol: '៛', ratePerUsd: 4050 },
    { code: 'MMK', name: '缅甸元', symbol: 'K', ratePerUsd: 2100 },
    { code: 'LAK', name: '老挝基普', symbol: '₭', ratePerUsd: 21500 },
    { code: 'BND', name: '文莱元', symbol: 'B$', ratePerUsd: 1.34 },
    { code: 'PHP', name: '菲律宾比索', symbol: '₱', ratePerUsd: 58.2 },
    // 东亚
    { code: 'JPY', name: '日元', symbol: '¥', ratePerUsd: 152 },
    { code: 'HKD', name: '港元', symbol: 'HK$', ratePerUsd: 7.8 },
    { code: 'TWD', name: '新台湾元', symbol: 'NT$', ratePerUsd: 32.5 },
    { code: 'MOP', name: '澳门元', symbol: 'MOP$', ratePerUsd: 8.03 },
    { code: 'CNY', name: '人民币', symbol: '¥', ratePerUsd: 7.15 },
    // 南亚
    { code: 'INR', name: '印度卢比', symbol: '₹', ratePerUsd: 87.5 },
    { code: 'PKR', name: '巴基斯坦卢比', symbol: '₨', ratePerUsd: 278 },
    { code: 'BDT', name: '孟加拉塔卡', symbol: '৳', ratePerUsd: 120 },
    { code: 'LKR', name: '斯里兰卡卢比', symbol: '₨', ratePerUsd: 295 },
    { code: 'NPR', name: '尼泊尔卢比', symbol: '₨', ratePerUsd: 140 },
    // 中东
    { code: 'AED', name: '阿联酋迪拉姆', symbol: 'د.إ', ratePerUsd: 3.67 },
    { code: 'SAR', name: '沙特里亚尔', symbol: '﷼', ratePerUsd: 3.75 },
    { code: 'QAR', name: '卡塔尔里亚尔', symbol: '﷼', ratePerUsd: 3.64 },
    { code: 'KWD', name: '科威特第纳尔', symbol: 'د.ك', ratePerUsd: 0.31 },
    { code: 'OMR', name: '阿曼里亚尔', symbol: '﷼', ratePerUsd: 0.385 },
    { code: 'BHD', name: '巴林第纳尔', symbol: '.د.ب', ratePerUsd: 0.377 },
    { code: 'ILS', name: '以色列新谢克尔', symbol: '₪', ratePerUsd: 3.65 },
    { code: 'TRY', name: '土耳其里拉', symbol: '₺', ratePerUsd: 41.5 },
    // 欧洲
    { code: 'GBP', name: '英镑', symbol: '£', ratePerUsd: 0.77 },
    { code: 'EUR', name: '欧元', symbol: '€', ratePerUsd: 0.86 },
    { code: 'PLN', name: '波兰兹罗提', symbol: 'zł', ratePerUsd: 3.65 },
    { code: 'CHF', name: '瑞士法郎', symbol: 'CHF', ratePerUsd: 0.8 },
    { code: 'SEK', name: '瑞典克朗', symbol: 'kr', ratePerUsd: 9.5 },
    { code: 'NOK', name: '挪威克朗', symbol: 'kr', ratePerUsd: 10.1 },
    { code: 'DKK', name: '丹麦克朗', symbol: 'kr', ratePerUsd: 6.4 },
    { code: 'CZK', name: '捷克克朗', symbol: 'Kč', ratePerUsd: 21 },
    { code: 'RON', name: '罗马尼亚列伊', symbol: 'lei', ratePerUsd: 4.35 },
    // 美洲
    { code: 'CAD', name: '加拿大元', symbol: 'C$', ratePerUsd: 1.38 },
    { code: 'MXN', name: '墨西哥比索', symbol: '$', ratePerUsd: 18.5 },
    { code: 'BRL', name: '巴西雷亚尔', symbol: 'R$', ratePerUsd: 5.4 },
    { code: 'ARS', name: '阿根廷比索', symbol: '$', ratePerUsd: 1420 },
    { code: 'CLP', name: '智利比索', symbol: '$', ratePerUsd: 940 },
    { code: 'COP', name: '哥伦比亚比索', symbol: '$', ratePerUsd: 3900 },
    { code: 'PEN', name: '秘鲁索尔', symbol: 'S/', ratePerUsd: 3.55 },
    // 非洲 / 大洋洲
    { code: 'ZAR', name: '南非兰特', symbol: 'R', ratePerUsd: 17.2 },
    { code: 'NGN', name: '尼日利亚奈拉', symbol: '₦', ratePerUsd: 1500 },
    { code: 'KES', name: '肯尼亚先令', symbol: 'KSh', ratePerUsd: 129 },
    { code: 'EGP', name: '埃及镑', symbol: 'E£', ratePerUsd: 48.5 },
    { code: 'GHS', name: '加纳塞迪', symbol: '₵', ratePerUsd: 12.5 },
    { code: 'MAD', name: '摩洛哥迪拉姆', symbol: 'DH', ratePerUsd: 9.1 },
    { code: 'AUD', name: '澳大利亚元', symbol: 'A$', ratePerUsd: 1.52 },
    { code: 'NZD', name: '新西兰元', symbol: 'NZ$', ratePerUsd: 1.68 },
  ];

  async onModuleInit(): Promise<void> {
    try {
      const existing = await this.rateRepository.find();
      const existingCodes = new Set(existing.map((rate) => rate.currencyCode));
      const missing = ExchangeRateService.SEED_RATES.filter((item) => !existingCodes.has(item.code));
      if (missing.length === 0) {
        return;
      }

      // 排序接续存量最大 sort，避免打乱后台已配置的展示顺序
      const startSort = existing.length ? Math.max(0, ...existing.map((rate) => rate.sort)) : 0;
      const saved = await this.rateRepository.save(
        this.rateRepository.create(
          missing.map((item, index) => ({
            currencyCode: item.code,
            name: item.name,
            symbol: item.symbol,
            ratePerUsd: item.ratePerUsd,
            prevRatePerUsd: null,
            source: 'manual' as const,
            apiSource: '系统初始化基准汇率',
            status: 'active' as const,
            enabled: true,
            sort: startSort + index + 1,
            updater: 'system',
          })),
        ),
      );

      await this.logRepository.save(
        this.logRepository.create(
          saved.map((item) => ({
            currencyCode: item.currencyCode,
            ratePerUsd: item.ratePerUsd,
            changePct: null,
            source: 'manual' as const,
            updater: 'system',
            note: '补充已支持开户国家基准汇率',
          })),
        ),
      );

      this.logger.log(`已补充缺失汇率币种: ${saved.map((item) => item.currencyCode).join(',')}`);
    } catch (error) {
      // seed 失败不阻断启动
      this.logger.error('seed 默认汇率失败:', error);
    }
  }

  /**
   * decimal 列返回值为字符串，统一转数字并补充契约字段（code/updatedTime/nextUpdateTime）
   */
  private toRateDto(rate: ExchangeRateEntity): Record<string, any> {
    return {
      id: rate.id,
      code: rate.currencyCode,
      name: rate.name,
      symbol: rate.symbol,
      ratePerUsd: Number(rate.ratePerUsd),
      prevRatePerUsd:
        rate.prevRatePerUsd === null || rate.prevRatePerUsd === undefined
          ? null
          : Number(rate.prevRatePerUsd),
      source: rate.source,
      apiSource: rate.apiSource,
      status: rate.status,
      enabled: !!rate.enabled,
      sort: rate.sort,
      updatedTime: rate.updateTime,
      nextUpdateTime: null,
      updater: rate.updater,
    };
  }

  /**
   * 用户侧：已启用汇率，按 sort 升序（契约：GET /api/exchange-rates）
   */
  async findEnabledRates(): Promise<Record<string, any>[]> {
    const rates = await this.rateRepository.find({
      where: { enabled: true },
      order: { sort: 'ASC', id: 'ASC' },
    });
    return rates.map((rate) => this.toRateDto(rate));
  }

  /**
   * 管理端：全量汇率列表（契约：GET /admin/exchange-rates）
   */
  async findAllAdmin(): Promise<Record<string, any>[]> {
    const rates = await this.rateRepository.find({
      order: { sort: 'ASC', id: 'ASC' },
    });
    return rates.map((rate) => this.toRateDto(rate));
  }

  /**
   * 管理端：新增币种（契约：POST /admin/exchange-rates）
   */
  async create(data: CreateExchangeRateDto, operator: string): Promise<Record<string, any>> {
    const code = String(data.code).trim().toUpperCase();
    const exists = await this.rateRepository.findOne({ where: { currencyCode: code } });
    if (exists) {
      throw new Error(`币种 ${code} 已存在`);
    }

    const saved = await this.rateRepository.save(
      this.rateRepository.create({
        currencyCode: code,
        name: data.name,
        symbol: data.symbol || code,
        ratePerUsd: data.ratePerUsd,
        prevRatePerUsd: null,
        source: 'manual',
        apiSource: '后台手动新增',
        status: 'active',
        enabled: data.enabled ?? true,
        sort: data.sort ?? 0,
        updater: operator,
      }),
    );

    await this.logRepository.save(
      this.logRepository.create({
        currencyCode: saved.currencyCode,
        ratePerUsd: saved.ratePerUsd,
        changePct: null,
        source: 'manual',
        updater: operator,
        note: `新增币种 ${saved.currencyCode}`,
      }),
    );

    return this.toRateDto(saved);
  }

  /**
   * 管理端：编辑汇率/配置（契约：PUT /admin/exchange-rates/:code { ratePerUsd, reason }）
   * 汇率变化时记录上次汇率并把来源改为手动覆盖，写入变更留痕
   */
  async update(
    code: string,
    data: UpdateExchangeRateDto,
    operator: string,
  ): Promise<Record<string, any> | null> {
    const rate = await this.rateRepository.findOne({
      where: { currencyCode: String(code).trim().toUpperCase() },
    });
    if (!rate) {
      return null;
    }

    const oldRateValue = Number(rate.ratePerUsd);
    try {
      const changes: string[] = [];
      if (data.ratePerUsd !== undefined && Number(data.ratePerUsd) !== Number(rate.ratePerUsd)) {
        const oldRate = Number(rate.ratePerUsd);
        const newRate = Number(data.ratePerUsd);
        changes.push(`汇率：${oldRate} → ${newRate}${data.reason ? `（${data.reason}）` : ''}`);
        rate.prevRatePerUsd = rate.ratePerUsd;
        rate.ratePerUsd = data.ratePerUsd;
        rate.source = 'manual';
        rate.apiSource = '手动覆盖';
        rate.status = 'active';
      }
      if (data.name !== undefined && data.name !== rate.name) {
        changes.push(`名称：${rate.name} → ${data.name}`);
        rate.name = data.name;
      }
      if (data.symbol !== undefined && data.symbol !== rate.symbol) {
        changes.push(`符号：${rate.symbol} → ${data.symbol}`);
        rate.symbol = data.symbol;
      }
      if (data.status !== undefined && data.status !== rate.status) {
        changes.push(`生效状态：${rate.status} → ${data.status}`);
        rate.status = data.status;
      }
      if (data.sort !== undefined && Number(data.sort) !== rate.sort) {
        changes.push(`排序：${rate.sort} → ${Number(data.sort)}`);
        rate.sort = data.sort;
      }

      rate.updater = operator;
      const saved = await this.rateRepository.save(rate);

      await this.logRepository.save(
        this.logRepository.create({
          currencyCode: saved.currencyCode,
          ratePerUsd: saved.ratePerUsd,
          changePct:
            saved.prevRatePerUsd && Number(saved.prevRatePerUsd) > 0
              ? ((Number(saved.ratePerUsd) - Number(saved.prevRatePerUsd)) /
                  Number(saved.prevRatePerUsd)) *
                100
              : null,
          source: 'manual',
          updater: operator,
          note: changes.length ? changes.join('；') : '配置已保存（无变更项）',
        }),
      );

      // 后台事件通知：写入恢复成功（上次失败后首次成功，P2，recoverOf 指向原失败告警）
      this.maybeEmitFxUpdateRecover(saved.currencyCode);
      // 后台事件通知：单次变动超阈值（P1）
      void this.maybeEmitFxSpike(saved.currencyCode, oldRateValue, Number(saved.ratePerUsd));

      return this.toRateDto(saved);
    } catch (error) {
      // 后台事件通知：汇率写入失败（P1，按币种+小时桶去重）
      this.emitFxUpdateFail(String(code).trim().toUpperCase(), error);
      throw error;
    }
  }

  /** 汇率写入失败告警：dedupKey 按币种+小时桶，记录待恢复状态 */
  private emitFxUpdateFail(code: string, error: unknown): void {
    try {
      const dedupKey = `fx:update-fail:${code}:${fmtBucket(new Date(), true).slice(0, 10)}`;
      this.fxLastFailDedup.set(code, dedupKey);
      const msg = error instanceof Error ? error.message : String(error);
      void this.staffAlert.emit({
        module: 'funds',
        eventType: 'fx.update-fail',
        level: 'P1',
        title: '汇率更新失败',
        summary: `${code} 汇率写入失败：${msg.slice(0, 120)}`,
        payload: { code, error: msg.slice(0, 200) },
        dedupKey,
        occurredAt: new Date(),
      });
    } catch {
      // 通知失败不影响原异常抛出
    }
  }

  /** 汇率写入恢复告警：上次失败后首次成功时，emit recoverOf 指向原失败告警 */
  private maybeEmitFxUpdateRecover(code: string): void {
    try {
      const failKey = this.fxLastFailDedup.get(code);
      if (!failKey) return;
      this.fxLastFailDedup.delete(code);
      void this.staffAlert.emit({
        module: 'funds',
        eventType: 'fx.update-recover',
        level: 'P2',
        title: '汇率更新恢复',
        summary: `${code} 汇率写入已恢复成功`,
        payload: { code },
        dedupKey: failKey,
        recoverOf: failKey,
        occurredAt: new Date(),
      });
    } catch {
      // 通知失败不影响主流程
    }
  }

  /** 汇率异常波动告警：单次更新与前值比变动超过 events fx.spike.changePct（默认 5%）时告警 */
  private async maybeEmitFxSpike(code: string, oldRate: number, newRate: number): Promise<void> {
    try {
      if (!(oldRate > 0) || newRate === oldRate) return;
      const changePct = ((newRate - oldRate) / oldRate) * 100;
      let thresholdPct = 5;
      const cfg = await this.alertConfig.getEventThreshold('fx.spike');
      const parsed = Number(cfg?.['changePct']);
      if (Number.isFinite(parsed) && parsed >= 0) thresholdPct = parsed;
      if (Math.abs(changePct) <= thresholdPct) return;

      void this.staffAlert.emit({
        module: 'funds',
        eventType: 'fx.spike',
        level: 'P1',
        title: '汇率异常波动',
        summary: `${code} 汇率单次变动 ${changePct.toFixed(2)}%（${oldRate} → ${newRate}），超过阈值 ${thresholdPct}%`,
        payload: { code, oldRate, newRate, changePct: Number(changePct.toFixed(4)) },
        dedupKey: `fx:spike:${code}:${fmtBucket(new Date(), false)}`,
        occurredAt: new Date(),
      });
    } catch {
      // 通知失败不影响主流程
    }
  }

  /**
   * 管理端：启用/停用币种（契约：PUT /admin/exchange-rates/:code/toggle）
   */
  async toggle(code: string, operator: string): Promise<Record<string, any> | null> {
    const rate = await this.rateRepository.findOne({
      where: { currencyCode: String(code).trim().toUpperCase() },
    });
    if (!rate) {
      return null;
    }

    rate.enabled = !rate.enabled;
    rate.updater = operator;
    const saved = await this.rateRepository.save(rate);

    await this.logRepository.save(
      this.logRepository.create({
        currencyCode: saved.currencyCode,
        ratePerUsd: saved.ratePerUsd,
        changePct: null,
        source: 'manual',
        updater: operator,
        note: `${saved.enabled ? '启用' : '停用'}币种 ${saved.currencyCode}`,
      }),
    );

    return this.toRateDto(saved);
  }

  /**
   * 管理端：某币种汇率变更历史（契约：GET /admin/exchange-rates/:code/history）
   */
  async findHistory(code: string): Promise<Record<string, any>[]> {
    const currencyCode = String(code).trim().toUpperCase();
    const logs = await this.logRepository.find({
      where: { currencyCode },
      order: { id: 'DESC' },
    });
    return logs.map((log) => ({
      id: log.id,
      code: log.currencyCode,
      ratePerUsd: Number(log.ratePerUsd),
      changePct:
        log.changePct === null || log.changePct === undefined
          ? null
          : Number(log.changePct),
      source: log.source,
      fetchedTime: log.fetchedTime,
      updater: log.updater,
      note: log.note,
    }));
  }
}
