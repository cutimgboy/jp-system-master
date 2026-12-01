import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { FundFlowEntity, FundFlowType } from '../user/entities/fund-flow.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';

/**
 * 管理端-资金流水 / 用户出入金记录
 * 契约：
 *  GET /admin/fund-flows            （资产管理-资金明细）
 *  GET /admin/users/:id/flows       （用户详情-资金历史）
 *  GET /admin/users/:id/deposits    （用户详情-出入金银行信息-入金申请记录）
 *  GET /admin/users/:id/withdrawals （用户详情-出入金银行信息-出金申请记录）
 */
@ApiTags('管理端-资金流水')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin')
export class AdminFundFlowController {
  constructor(
    @InjectRepository(FundFlowEntity)
    private readonly fundFlowRepository: Repository<FundFlowEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(WithdrawalRecordEntity)
    private readonly withdrawalRepository: Repository<WithdrawalRecordEntity>,
    private readonly dataSource: DataSource,
  ) {}

  private fmtTime(value: Date | string | null | undefined): string | null {
    if (!value) return null;
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /** 卡号脱敏：与银行卡管理端一致，仅保留尾号 */
  private maskCardNumber(accountNumber: string | null): string {
    if (!accountNumber) return '';
    const tail = String(accountNumber).slice(-4);
    return `**** **** **** ${tail}`;
  }

  /** 关联单号 DEP12/WD3/ORD45 → { refType, refId } */
  private parseRelatedNo(relatedNo: string | null): { refType: string; refId: number } {
    if (!relatedNo) return { refType: '', refId: 0 };
    const match = relatedNo.match(/^([A-Za-z]+)(\d+)$/);
    if (match) return { refType: match[1].toLowerCase(), refId: Number(match[2]) };
    return { refType: relatedNo.toLowerCase(), refId: 0 };
  }

  /** 流水状态 → 前端 0处理中/1成功/2失败 */
  private flowStatusOf(raw: string): 0 | 1 | 2 {
    if (raw === 'frozen') return 0;
    if (raw === 'fail' || raw === 'failed') return 2;
    return 1;
  }

  /** 资金流水类型筛选：支持业务分组（deposit/withdraw/profit/loss/rebate/activity_reward/adjust）或精确 flowType */
  private flowTypesOfGroup(type?: string): string[] | undefined {
    if (!type || type === 'all') return undefined;
    const groups: Record<string, FundFlowType[]> = {
      deposit: [
        FundFlowType.DEPOSIT,
        FundFlowType.DEPOSIT_MAKEUP,
        FundFlowType.DEPOSIT_REFUND,
        FundFlowType.DEPOSIT_CHARGEBACK,
      ],
      withdraw: [
        FundFlowType.WITHDRAWAL_APPLY,
        FundFlowType.WITHDRAWAL_APPROVED,
        FundFlowType.WITHDRAWAL_REJECTED,
      ],
      profit: [FundFlowType.TRADE_WIN],
      loss: [FundFlowType.TRADE_LOSS],
      rebate: [FundFlowType.REBATE],
      activity_reward: [FundFlowType.BONUS, FundFlowType.INVITE_REWARD],
      adjust: [FundFlowType.ADJUST],
      // 条件单冻结/解冻（限价/定时创建即占用资金，非现金流出）
      conditional: [FundFlowType.CONDITIONAL_FREEZE],
    };
    if (type in groups) return groups[type];
    if (Object.values(FundFlowType).includes(type as FundFlowType)) return [type];
    return undefined;
  }

  /** 流水实体 → 前端 MockFundFlow 契约（extra：出金/入金流水的手续费与实际到账补充字段，其余类型为空） */
  private serializeFlow(
    flow: FundFlowEntity,
    nickname?: string | null,
    extra?: { feeUsd: number; actualAmountUsd: number } | null,
  ) {
    const amount = Number(flow.amount);
    const balanceAfter = Number(flow.balanceAfter);
    const balanceBefore =
      flow.direction === 'in' ? balanceAfter - amount : balanceAfter + amount;
    const { refType, refId } = this.parseRelatedNo(flow.relatedNo);
    return {
      id: flow.id,
      flowNo: flow.flowNo,
      userId: flow.userId,
      userNickname: nickname ?? null,
      accountType: flow.accountType,
      bizType: flow.flowType,
      direction: flow.direction,
      amount,
      currency: flow.currency,
      balanceBefore: Number(balanceBefore.toFixed(2)),
      balanceAfter,
      refType,
      refId,
      // 新版业务单号（DP/WD/TR+日期+随机段）无法从字符串解析出数字 id，直接透传原始关联单号
      relatedNo: flow.relatedNo ?? null,
      channelRef: null,
      lockedRate: null,
      /** 手续费（USD）：出金=渠道费快照；入金=0（Visa 收单手续费平台承担，全额入账） */
      feeUsd: extra?.feeUsd ?? null,
      /** 实际到账金额（USD）：出金=OCT 打款净额（amount-fee）；入金=入账金额 */
      actualAmountUsd: extra?.actualAmountUsd ?? null,
      status: this.flowStatusOf(flow.status),
      operatorId: null,
      remark: flow.remark,
      createTime: this.fmtTime(flow.createdAt),
    };
  }

  /**
   * 出金流水手续费补充：批量查 withdrawal_records（新单号按 order_no，旧单号 WD+数字按 id）
   * 返回 key：order_no 与 `WD${id}` 两种形态，覆盖新旧单号
   */
  private async withdrawFeeMap(
    flows: FundFlowEntity[],
  ): Promise<Map<string, { feeUsd: number; actualAmountUsd: number }>> {
    const map = new Map<string, { feeUsd: number; actualAmountUsd: number }>();
    const wdFlows = flows.filter((f) => (f.relatedNo ?? '').toUpperCase().startsWith('WD'));
    if (!wdFlows.length) return map;
    const orderNos = Array.from(new Set(wdFlows.map((f) => f.relatedNo as string)));
    const numericIds = Array.from(
      new Set(
        wdFlows
          .map((f) => this.parseRelatedNo(f.relatedNo).refId)
          .filter((id) => id > 0),
      ),
    );
    const rows: any[] = [];
    if (orderNos.length) {
      rows.push(
        ...(await this.dataSource.query(
          `SELECT id, order_no, fee, actualAmount FROM withdrawal_records WHERE order_no IN (${orderNos.map(() => '?').join(',')})`,
          orderNos,
        )),
      );
    }
    if (numericIds.length) {
      rows.push(
        ...(await this.dataSource.query(
          `SELECT id, order_no, fee, actualAmount FROM withdrawal_records WHERE id IN (${numericIds.map(() => '?').join(',')})`,
          numericIds,
        )),
      );
    }
    for (const row of rows) {
      const extra = { feeUsd: Number(row.fee ?? 0), actualAmountUsd: Number(row.actualAmount ?? 0) };
      if (row.order_no) map.set(row.order_no, extra);
      map.set(`WD${row.id}`, extra);
    }
    return map;
  }

  /** 入金/出金流水的手续费与实际到账补充（入金全额到账手续费 0；出金查 withdrawal_records 快照） */
  private async flowExtraOf(
    flows: FundFlowEntity[],
  ): Promise<Map<number, { feeUsd: number; actualAmountUsd: number }>> {
    const feeMap = await this.withdrawFeeMap(flows);
    const extraMap = new Map<number, { feeUsd: number; actualAmountUsd: number }>();
    for (const flow of flows) {
      const related = flow.relatedNo ?? '';
      if (related.toUpperCase().startsWith('WD')) {
        const extra = feeMap.get(related);
        if (extra) extraMap.set(flow.id, extra);
      } else if (flow.flowType === FundFlowType.DEPOSIT) {
        // 入金全额入账（收单手续费由平台承担，未从用户金额扣减）
        extraMap.set(flow.id, { feeUsd: 0, actualAmountUsd: Number(flow.amount) });
      }
    }
    return extraMap;
  }

  /**
   * 资金流水列表（分页 + 筛选 + 汇总）
   * 契约：GET /admin/fund-flows?page=&limit=&userId=&type=&accountType=&status=
   */
  @Get('fund-flows')
  @ApiOperation({ summary: '资金流水列表（资产管理-资金明细）' })
  async getFundFlows(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('userId') userId?: string,
    @Query('type') type?: string,
    @Query('accountType') accountType?: string,
    @Query('status') status?: string,
  ) {
    try {
      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

      const qb = this.fundFlowRepository.createQueryBuilder('f');
      const uid = Number(userId);
      if (uid && !isNaN(uid)) qb.andWhere('f.userId = :uid', { uid });
      const types = this.flowTypesOfGroup(type);
      if (types) {
        qb.andWhere('f.flowType IN (:...types)', { types });
      }
      if (accountType === 'real' || accountType === 'demo') {
        qb.andWhere('f.accountType = :accountType', { accountType });
      }
      if (status === 'pending') {
        qb.andWhere("f.status = 'frozen'");
      } else if (status === 'success') {
        qb.andWhere("f.status != 'frozen'");
      }

      qb.orderBy('f.createdAt', 'DESC');
      const [entities, total] = await qb
        .skip((safePage - 1) * safeLimit)
        .take(safeLimit)
        .getManyAndCount();

      // 汇总（不受分页影响）：笔数 / 成功流入 / 成功流出（折USD）/ 处理中
      const sumQb = this.fundFlowRepository.createQueryBuilder('f');
      sumQb
        .select('COUNT(*)', 'cnt')
        .addSelect(
          "COALESCE(SUM(CASE WHEN f.direction='in' AND f.status!='frozen' THEN f.amount ELSE 0 END),0)",
          'inSum',
        )
        .addSelect(
          "COALESCE(SUM(CASE WHEN f.direction='out' AND f.status!='frozen' THEN f.amount ELSE 0 END),0)",
          'outSum',
        )
        .addSelect("COALESCE(SUM(CASE WHEN f.status='frozen' THEN 1 ELSE 0 END),0)", 'pendingCnt')
        // 条件单冻结不是现金流出（资金占用，余额不变），不计入汇总，避免流入/流出合计失真
        .andWhere('f.flowType != :nonCashFlowType', { nonCashFlowType: FundFlowType.CONDITIONAL_FREEZE });
      if (uid && !isNaN(uid)) sumQb.andWhere('f.userId = :uid', { uid });
      if (types && types.length > 0) sumQb.andWhere('f.flowType IN (:...types)', { types });
      if (accountType === 'real' || accountType === 'demo') {
        sumQb.andWhere('f.accountType = :accountType', { accountType });
      }
      const sumRow: any = await sumQb.getRawOne();

      const userIds = Array.from(new Set(entities.map((e) => e.userId)));
      const nickMap = new Map<number, string>();
      if (userIds.length > 0) {
        const users: any[] = await this.dataSource.query(
          `SELECT id, nickname, username FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`,
          userIds,
        );
        for (const u of users) nickMap.set(u.id, u.nickname || u.username || `用户${u.id}`);
      }
      const extraMap = await this.flowExtraOf(entities);

      return {
        data: {
          records: entities.map((e) => this.serializeFlow(e, nickMap.get(e.userId), extraMap.get(e.id) ?? null)),
          total,
          page: safePage,
          limit: safeLimit,
          totalPages: Math.max(Math.ceil(total / safeLimit), 1),
          summary: {
            count: Number(sumRow?.cnt ?? 0),
            // 金额均为 USD 记账，无需再按汇率折算
            inAmountUsd: Number(Number(sumRow?.inSum ?? 0).toFixed(2)),
            outAmountUsd: Number(Number(sumRow?.outSum ?? 0).toFixed(2)),
            pending: Number(sumRow?.pendingCnt ?? 0),
          },
        },
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }

  /**
   * 用户资金流水（用户详情-资金历史）
   * 契约：GET /admin/users/:id/flows
   */
  @Get('users/:id/flows')
  @ApiOperation({ summary: '用户资金流水列表（用户详情-资金历史）' })
  async getUserFlows(
    @Param('id') id: number,
    @Query('type') type?: string,
    @Query('accountType') accountType?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    try {
      const uid = Number(id);
      if (!uid || isNaN(uid)) {
        return { data: null, code: 1, msg: '用户不存在' };
      }
      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);

      const where: any = { userId: uid };
      const types = this.flowTypesOfGroup(type);
      if (types && types.length > 0) where.flowType = In(types);
      if (accountType === 'real' || accountType === 'demo') where.accountType = accountType;

      const [entities, total] = await this.fundFlowRepository.findAndCount({
        where,
        order: { createdAt: 'DESC' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      });

      const users: any[] = await this.dataSource.query(
        'SELECT id, nickname, username FROM users WHERE id = ? LIMIT 1',
        [uid],
      );
      const nickname = users?.[0]?.nickname || users?.[0]?.username || `用户${uid}`;
      const extraMap = await this.flowExtraOf(entities);

      return {
        data: entities.map((e) => this.serializeFlow(e, nickname, extraMap.get(e.id) ?? null)),
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }

  /**
   * 用户入金申请记录（用户详情-出入金银行信息）
   * 状态映射到收单回调口径：0待审核→0收单处理中 / 1入账→2自动入账成功 / 2拒绝→3扣款失败 / 3已退款→4 / 4拒付→5
   * 契约：GET /admin/users/:id/deposits
   */
  @Get('users/:id/deposits')
  @ApiOperation({ summary: '用户入金申请记录（用户详情-出入金银行信息）' })
  async getUserDeposits(@Param('id') id: number) {
    try {
      const uid = Number(id);
      if (!uid || isNaN(uid)) {
        return { data: null, code: 1, msg: '用户不存在' };
      }
      const records = await this.depositRepository.find({
        where: { userId: uid },
        order: { createTime: 'DESC' },
      });
      const statusMap: Record<number, number> = { 0: 0, 1: 2, 2: 3, 3: 4, 4: 5 };
      return {
        data: records.map((d) => {
          const amount = Number(d.amount);
          const mapped = statusMap[d.status] ?? d.status;
          return {
            id: d.id,
            userId: d.userId,
            amount,
            currency: 'USD',
            bankName: d.userBankName || '',
            accountName: d.userAccountName || '',
            accountNumber: this.maskCardNumber(d.userAccountNumber),
            channel: 'visa' as const,
            acquirer: '模拟收单网关',
            acquirerTxnId: `APY${String(d.id).padStart(10, '0')}`,
            threeDs: true,
            binCountry: 'VN',
            status: mapped,
            lockedRate: null,
            /** Visa 收单手续费由平台承担，用户全额入账，当前恒为 0 */
            feeUsd: 0,
            creditedUsd: mapped === 2 ? Number(amount.toFixed(2)) : null,
            reviewerId: d.reviewerId ?? null,
            reviewTime: this.fmtTime(d.reviewTime),
            remark: d.remark ?? null,
            createTime: this.fmtTime(d.createTime),
          };
        }),
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }

  /**
   * 用户出金申请记录（用户详情-出入金银行信息）
   * 状态映射到 OCT 原路退回口径：0待审核→0 / 1通过→2打款成功 / 2驳回→3已拒绝
   * 契约：GET /admin/users/:id/withdrawals
   */
  @Get('users/:id/withdrawals')
  @ApiOperation({ summary: '用户出金申请记录（用户详情-出入金银行信息）' })
  async getUserWithdrawals(@Param('id') id: number) {
    try {
      const uid = Number(id);
      if (!uid || isNaN(uid)) {
        return { data: null, code: 1, msg: '用户不存在' };
      }
      const records = await this.withdrawalRepository.find({
        where: { userId: uid },
        order: { createTime: 'DESC' },
      });
      const statusMap: Record<number, number> = { 0: 0, 1: 2, 2: 3 };
      return {
        data: records.map((w) => {
          const anyW = w as any;
          const mapped = statusMap[w.status] ?? w.status;
          return {
            id: w.id,
            userId: w.userId,
            amount: Number(w.amount),
            currency: 'USD',
            bankName: w.userBankName || '',
            accountName: w.userAccountName || '',
            accountNumber: this.maskCardNumber(w.userAccountNumber),
            status: mapped,
            lockedExchangeRate: null,
            feeUsd: Number(anyW.fee ?? 0),
            /** OCT 实际打款净额（USD）：仅打款成功有值 */
            actualAmountUsd: mapped === 2 ? Number(anyW.actualAmount ?? 0) : null,
            reviewerId: w.reviewerId ?? null,
            reviewTime: this.fmtTime(w.reviewTime),
            remark: anyW.rejectReason ?? null,
            createTime: this.fmtTime(w.createTime),
          };
        }),
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return { data: null, code: 1, msg: error?.message || '获取失败' };
    }
  }
}
