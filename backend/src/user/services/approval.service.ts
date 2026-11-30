import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdminApprovalEntity, ADMIN_APPROVAL_KINDS, type AdminApprovalKind } from '../entities/admin-approval.entity';
import { UserEntity } from '../entities/user.entity';
import { BonusService } from './bonus.service';
import { AccountOpenService } from './account-open.service';
import { StaffAlertService } from '../../alert/alert.service';
import type { BonusSource } from '../entities/bonus-flow-record.entity';

/** 操作人（提交人/审批人）统一形状：与 account-open.controller operatorOf 输出一致 */
export interface ApprovalOperator {
  id?: number;
  name: string;
}

/** 审批类型 → 中文文案（操作日志/列表展示用） */
export const APPROVAL_KIND_TEXT: Record<AdminApprovalKind, string> = {
  balance: '人工调账',
  deposit_backfill: '入金补录',
  bonus_grant: '赠金发放',
  bonus_deduct: '赠金扣减',
  withdrawal: '大额出金二审',
};

/** 大额出金二审执行器：由 WithdrawalService 启动时注册（避免 user ↔ withdrawal 模块循环依赖）， */
export interface WithdrawalSecondaryHandler {
  /** 二审通过：执行打款出账（冻结释放 + balance 扣减 + 流水打款成功） */
  onApprove: (record: AdminApprovalEntity, operator: ApprovalOperator) => Promise<void>;
  /** 二审驳回：解冻资金退回（不重复扣减） */
  onReject: (record: AdminApprovalEntity, operator: ApprovalOperator, remark?: string) => Promise<void>;
}

@Injectable()
export class ApprovalService {
  constructor(
    @InjectRepository(AdminApprovalEntity)
    private readonly approvalRepository: Repository<AdminApprovalEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly bonusService: BonusService,
    private readonly accountOpenService: AccountOpenService,
    private readonly staffAlert: StaffAlertService,
  ) {}

  /** 大额出金二审执行器（WithdrawalService onModuleInit 注册，未注册时二审审批会明确报错兜底） */
  private withdrawalSecondaryHandler: WithdrawalSecondaryHandler | null = null;

  /** 注册大额出金二审执行器（审批通过打款 / 驳回解冻的真正实现留在出金模块） */
  registerWithdrawalSecondary(handler: WithdrawalSecondaryHandler) {
    this.withdrawalSecondaryHandler = handler;
  }

  /** 提交二级审批单（高危操作暂不执行，审批通过后由 execute 落库） */
  async create(params: {
    kind: AdminApprovalKind;
    userId: number;
    amount: number;
    reason?: string;
    reasonKey?: string;
    source?: string;
    entryMode?: string;
    orderNo?: string;
    ip?: string | null;
    applicant: ApprovalOperator;
  }) {
    const user = await this.userRepository.findOne({ where: { id: params.userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const record = await this.approvalRepository.save(
      this.approvalRepository.create({
        kind: params.kind,
        userId: params.userId,
        userNickname: user.nickname ?? null,
        userPhone: user.phone ?? null,
        amount: params.amount,
        currency: 'USD',
        reason: params.reason ?? null,
        reasonKey: params.reasonKey ?? null,
        source: params.source ?? null,
        entryMode: params.entryMode ?? null,
        orderNo: params.orderNo ?? null,
        status: 'pending',
        applicantId: params.applicant.id !== undefined ? String(params.applicant.id) : null,
        applicantName: params.applicant.name,
      }),
    );
    await this.accountOpenService.recordOperation(
      params.userId,
      params.applicant,
      `${APPROVAL_KIND_TEXT[params.kind]}·二级审批`,
      `提交二级审批：金额 ${params.amount} USD${params.orderNo ? `（单号 ${params.orderNo}）` : ''}${params.reason ? `（原因：${params.reason}）` : ''}，待审批`,
      { orderNo: params.orderNo ?? null, ip: params.ip },
    );

    // 后台事件通知：二级审批待处理（P0，@风控，按审批单幂等去重）
    void this.staffAlert.emit({
      module: 'reviews',
      eventType: 'approval.pending',
      level: 'P0',
      title: '二级审批待处理',
      summary: `${APPROVAL_KIND_TEXT[params.kind]}：用户 #${params.userId} 金额 ${params.amount} USD，提交人 ${params.applicant.name}`,
      payload: {
        approvalId: record.id,
        type: params.kind,
        amount: Number(params.amount),
        currency: 'USD',
        initiator: params.applicant.name,
      },
      dedupKey: `approval:pending:${record.id}`,
      deepLink: '/reviews/approvals',
      needApproval: true,
      mentionRoles: ['risk'],
      occurredAt: new Date(),
    });

    return record;
  }

  /** 审批单列表（分页/状态/类型筛选，时间倒序） */
  async list(query: { status?: string; kind?: string; page?: number; limit?: number }) {
    const where: Record<string, any> = {};
    if (query.status && query.status !== 'all') where.status = query.status;
    if (query.kind && query.kind !== 'all') where.kind = query.kind;
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const [records, total] = await this.approvalRepository.findAndCount({
      where,
      order: { createTime: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });
    return { records, total, page, limit };
  }

  /** 审批通过：执行原高危操作 → 审批单闭环 + 操作日志（允许提交人自行审批，单管理员场景可用） */
  async approve(id: number, reviewer: ApprovalOperator, remark?: string, ip?: string | null) {
    const record = await this.approvalRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('审批单不存在');
    }
    if (record.status !== 'pending') {
      throw new BadRequestException('该审批单已处理，请刷新列表');
    }
    // 先执行原操作，失败（如可扣赠金不足）则审批单保持待审批并透出错误
    await this.execute(record, reviewer);
    record.status = 'approved';
    record.reviewerId = reviewer.id !== undefined ? String(reviewer.id) : null;
    record.reviewerName = reviewer.name;
    record.reviewRemark = remark?.trim() || null;
    record.reviewedAt = new Date();
    await this.approvalRepository.save(record);
    await this.accountOpenService.recordOperation(
      record.userId,
      reviewer,
      `${APPROVAL_KIND_TEXT[record.kind]}·二级审批`,
      `审批通过并执行：金额 ${Number(record.amount)} USD${remark?.trim() ? `，备注：${remark.trim()}` : ''}`,
      { orderNo: record.orderNo, ip },
    );

    // 后台事件通知：审批完成（通过并已执行，P2）
    void this.staffAlert.emit({
      module: 'reviews',
      eventType: 'approval.done',
      level: 'P2',
      title: '二级审批已通过',
      summary: `审批单 #${record.id}（${APPROVAL_KIND_TEXT[record.kind]}）已由 ${reviewer.name} 通过并执行`,
      payload: {
        approvalId: record.id,
        result: 'approved',
        operator: reviewer.name,
        remark: remark?.trim() || undefined,
      },
      dedupKey: `approval:done:${record.id}`,
      deepLink: '/reviews/approvals',
      occurredAt: new Date(),
    });

    return record;
  }

  /** 审批驳回：不执行任何资金操作（出金二审除外：需解冻资金），仅闭环审批单 + 操作日志 */
  async reject(id: number, reviewer: ApprovalOperator, remark?: string, ip?: string | null) {
    const record = await this.approvalRepository.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('审批单不存在');
    }
    if (record.status !== 'pending') {
      throw new BadRequestException('该审批单已处理，请刷新列表');
    }
    // 出金二审驳回：先解冻资金（失败则审批单保持待审批并透出错误），再闭环审批单
    if (record.kind === 'withdrawal') {
      if (!this.withdrawalSecondaryHandler) {
        throw new BadRequestException('大额出金二审执行器未就绪，请稍后重试');
      }
      await this.withdrawalSecondaryHandler.onReject(record, reviewer, remark);
    }
    record.status = 'rejected';
    record.reviewerId = reviewer.id !== undefined ? String(reviewer.id) : null;
    record.reviewerName = reviewer.name;
    record.reviewRemark = remark?.trim() || null;
    record.reviewedAt = new Date();
    await this.approvalRepository.save(record);
    await this.accountOpenService.recordOperation(
      record.userId,
      reviewer,
      `${APPROVAL_KIND_TEXT[record.kind]}·二级审批`,
      `审批驳回${record.kind === 'withdrawal' ? '，冻结资金已解冻退回' : '：未执行'}：金额 ${Number(record.amount)} USD${remark?.trim() ? `，备注：${remark.trim()}` : ''}`,
      { orderNo: record.orderNo, ip },
    );

    // 后台事件通知：审批完成（驳回，P2）
    void this.staffAlert.emit({
      module: 'reviews',
      eventType: 'approval.done',
      level: 'P2',
      title: '二级审批已驳回',
      summary: `审批单 #${record.id}（${APPROVAL_KIND_TEXT[record.kind]}）已由 ${reviewer.name} 驳回`,
      payload: {
        approvalId: record.id,
        result: 'rejected',
        operator: reviewer.name,
        remark: remark?.trim() || undefined,
      },
      dedupKey: `approval:done:${record.id}`,
      deepLink: '/reviews/approvals',
      occurredAt: new Date(),
    });

    return record;
  }

  /** 审批通过后执行原高危操作（口径与原 adjustments 直接执行完全一致，操作人为审批人） */
  private async execute(record: AdminApprovalEntity, operator: ApprovalOperator) {
    const amount = Number(record.amount);
    const reason = record.reason ?? undefined;
    const reasonKey = record.reasonKey ?? undefined;
    switch (record.kind) {
      case 'balance':
        await this.bonusService.adjustRealBalance(record.userId, amount, operator.id, reason, reasonKey);
        break;
      case 'deposit_backfill':
        await this.bonusService.backfillDeposit(record.userId, amount, operator.id, reason, reasonKey);
        break;
      case 'bonus_grant':
        await this.bonusService.grantBonus({
          userId: record.userId,
          amount,
          source: (record.source ?? 'manual') as BonusSource,
          entryMode: (record.entryMode as 'direct' | 'pending') || 'direct',
          operatorId: operator.id,
          remark: reason,
          reasonKey,
        });
        break;
      case 'bonus_deduct':
        await this.bonusService.deductBonus({
          userId: record.userId,
          amount,
          operatorId: operator.id,
          remark: reason,
          reasonKey,
        });
        break;
      case 'withdrawal':
        // 大额出金二审：执行器由 WithdrawalService 启动时注册，通过后才真正打款出账
        if (!this.withdrawalSecondaryHandler) {
          throw new BadRequestException('大额出金二审执行器未就绪，请稍后重试');
        }
        await this.withdrawalSecondaryHandler.onApprove(record, operator);
        break;
      default:
        throw new BadRequestException('无效的审批类型');
    }
  }
}
