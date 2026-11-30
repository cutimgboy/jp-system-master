import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FundRejectReasonEntity } from './funds-reject-reason.entity';
import {
  DEPOSIT_REJECT_REASON_KEYS,
  findDepositRejectReason,
  findRebateRejectReason,
  findWithdrawalRejectReason,
  REBATE_REJECT_REASON_KEYS,
  WITHDRAWAL_REJECT_REASON_KEYS,
} from './funds-reject-reasons';
import {
  findAddressRejectReason,
  findIdentityRejectReason,
  KYC_ADDRESS_REJECT_REASON_KEYS,
  KYC_IDENTITY_REJECT_REASON_KEYS,
} from './kyc-reject-reasons';
import { REJECT_REASON_I18N_EXTRA, REJECT_REASON_I18N_LANGS } from './reject-reason-i18n-extra';

/** 审核驳回原因场景（与迁移 016 建表注释一致） */
export const REJECT_REASON_SCENES = ['deposit', 'withdrawal', 'rebate', 'kyc_identity', 'kyc_address'] as const;
export type RejectReasonScene = (typeof REJECT_REASON_SCENES)[number];

/** 静态兜底：DB 异常/未迁移时按原静态常量校验，保证审核流程不中断 */
const STATIC_FALLBACK: Record<string, Set<string>> = {
  deposit: DEPOSIT_REJECT_REASON_KEYS,
  withdrawal: WITHDRAWAL_REJECT_REASON_KEYS,
  rebate: REBATE_REJECT_REASON_KEYS,
  kyc_identity: KYC_IDENTITY_REJECT_REASON_KEYS,
  kyc_address: KYC_ADDRESS_REJECT_REASON_KEYS,
};

export interface UpsertRejectReasonDto {
  scene?: string;
  reasonKey?: string;
  i18n?: Record<string, string>;
  status?: number;
  sort?: number;
  updater?: string;
}

/** 按 reasonKey 命中静态兜底定义（含 7 语扩展合并后的完整 18 语 i18n） */
const STATIC_FINDERS: Record<string, (key?: string | null) => { key: string; i18n: Record<string, string> } | null> = {
  deposit: findDepositRejectReason,
  withdrawal: findWithdrawalRejectReason,
  rebate: findRebateRejectReason,
  kyc_identity: findIdentityRejectReason,
  kyc_address: findAddressRejectReason,
};

/** 推送 varsI18n 泛化构建：18 语全量映射 {reason} 变量（缺失语言由 notification 端按回退链渲染） */
export function reasonI18nToVars(i18n: Record<string, string> | null | undefined): Record<string, { reason: string }> | null {
  if (!i18n) return null;
  const vars: Record<string, { reason: string }> = {};
  for (const lang of REJECT_REASON_I18N_LANGS) {
    const text = i18n[lang]?.trim();
    if (text) vars[lang] = { reason: text };
  }
  return Object.keys(vars).length ? vars : null;
}

/** 静态兜底 i18n + 7 语扩展合并（迁移未跑/DB 异常时保证推送仍有完整多语言） */
function mergeStaticI18n(scene: string, reasonKey: string): Record<string, string> | null {
  const base = STATIC_FINDERS[scene]?.(reasonKey);
  if (!base) return null;
  const extra = REJECT_REASON_I18N_EXTRA[scene]?.[reasonKey] ?? {};
  return { ...base.i18n, ...extra };
}

/** 后台审核驳回原因字典服务：审核端校验 + 后台 CRUD */
@Injectable()
export class RejectReasonService {
  private readonly logger = new Logger(RejectReasonService.name);

  constructor(
    @InjectRepository(FundRejectReasonEntity)
    private readonly repository: Repository<FundRejectReasonEntity>,
  ) {}

  private assertScene(scene: string) {
    if (!REJECT_REASON_SCENES.includes(scene as RejectReasonScene)) {
      throw new BadRequestException(`无效的审核场景：${scene}`);
    }
  }

  /** 场景下全部启用键（DB 为准，DB 空或异常时回退静态常量） */
  async enabledKeys(scene: string): Promise<Set<string>> {
    this.assertScene(scene);
    try {
      const rows = await this.repository.find({ where: { scene, status: 1 }, select: ['reasonKey'] });
      if (rows.length > 0) {
        return new Set(rows.map((row) => row.reasonKey));
      }
      // 迁移未跑/种子为空时回退静态（含 DB 已有但全停用的边界：以静态兜底，避免审核不可用）
      return STATIC_FALLBACK[scene] ?? new Set();
    } catch (error) {
      this.logger.warn(`驳回原因字典查询失败，回退静态常量：${(error as Error).message}`);
      return STATIC_FALLBACK[scene] ?? new Set();
    }
  }

  /** 按 key 查完整多语言文案（DB 优先并补 7 语扩展，回退静态+扩展合并），供推送 varsI18n 使用 */
  async resolveI18n(scene: string, reasonKey: string | null | undefined): Promise<Record<string, string> | null> {
    if (!reasonKey?.trim()) return null;
    this.assertScene(scene);
    const key = reasonKey.trim();
    try {
      const row = await this.repository.findOne({ where: { scene, reasonKey: key } });
      if (row) {
        // DB 行可能建立于 7 语扩展落地前，合并补齐缺失语言
        return { ...mergeStaticI18n(scene, key), ...row.i18n };
      }
    } catch (error) {
      this.logger.warn(`驳回原因多语言查询失败，回退静态：${(error as Error).message}`);
    }
    return mergeStaticI18n(scene, key);
  }

  /** 后台列表（scene 可选，默认含停用项；审核端下拉只取启用项） */
  async list(scene?: string, includeDisabled = true): Promise<FundRejectReasonEntity[]> {
    if (scene) this.assertScene(scene);
    const where: Record<string, unknown> = {};
    if (scene) where.scene = scene;
    if (!includeDisabled) where.status = 1;
    return this.repository.find({ where, order: { scene: 'ASC', sort: 'ASC', id: 'ASC' } });
  }

  /** 新增字典项（reasonKey 场景内唯一，且与静态常量不冲突） */
  async create(dto: UpsertRejectReasonDto): Promise<FundRejectReasonEntity> {
    const scene = String(dto.scene ?? '').trim();
    const reasonKey = String(dto.reasonKey ?? '').trim();
    this.assertScene(scene);
    if (!reasonKey || reasonKey.length > 128) {
      throw new BadRequestException('驳回原因（中文文案）不能为空且不超过 128 字');
    }
    const staticKeys = STATIC_FALLBACK[scene] ?? new Set<string>();
    if (staticKeys.has(reasonKey)) {
      throw new BadRequestException('该原因已存在于默认字典中，请直接编辑或停用');
    }
    const dup = await this.repository.findOne({ where: { scene, reasonKey } });
    if (dup) {
      throw new BadRequestException('同场景下已存在相同的驳回原因');
    }
    const row = this.repository.create({
      scene,
      reasonKey,
      i18n: { 'zh-CN': reasonKey, ...(dto.i18n ?? {}) },
      status: dto.status === 0 ? 0 : 1,
      sort: Number.isFinite(dto.sort) ? Number(dto.sort) : 0,
      updater: dto.updater ?? null,
    });
    return this.repository.save(row);
  }

  /** 编辑字典项（文案/多语言/启停/排序） */
  async update(id: number, dto: UpsertRejectReasonDto, updater?: string): Promise<FundRejectReasonEntity> {
    const row = await this.repository.findOne({ where: { id } });
    if (!row) throw new BadRequestException('驳回原因不存在');
    if (dto.reasonKey !== undefined) {
      const reasonKey = String(dto.reasonKey).trim();
      if (!reasonKey || reasonKey.length > 128) {
        throw new BadRequestException('驳回原因（中文文案）不能为空且不超过 128 字');
      }
      if (reasonKey !== row.reasonKey) {
        const dup = await this.repository.findOne({ where: { scene: row.scene, reasonKey } });
        if (dup) throw new BadRequestException('同场景下已存在相同的驳回原因');
        row.reasonKey = reasonKey;
      }
    }
    if (dto.i18n !== undefined) {
      // zh-CN 与 reasonKey 恒等（「中文文案即 key」约定），不以表单覆盖
      const merged = { ...row.i18n, ...dto.i18n, 'zh-CN': row.reasonKey };
      row.i18n = merged;
    }
    if (dto.status !== undefined) row.status = dto.status === 0 ? 0 : 1;
    if (dto.sort !== undefined && Number.isFinite(dto.sort)) row.sort = Number(dto.sort);
    row.updater = dto.updater ?? updater ?? row.updater;
    return this.repository.save(row);
  }
}
