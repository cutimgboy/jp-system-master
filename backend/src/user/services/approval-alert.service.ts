import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { AdminApprovalEntity } from '../entities/admin-approval.entity';
import { RedisService } from '../../redis/redis.service';
import { StaffAlertService } from '../../alert/alert.service';
import { AlertConfigService } from '../../alert/alert-config.service';
import { HeartbeatMonitorService } from '../../alert/heartbeat-monitor.service';
import { APPROVAL_KIND_TEXT } from './approval.service';

/**
 * 同一审批单同一轮的去重窗口（秒）：
 * 取 30 天（远大于单轮最大跨度 slaMinutes × escalateMultiplier），
 * 保证 eventId 时间桶在整轮生命周期内稳定 → 同轮只发一次；
 * 轮跨度跨月切桶的极端情形最多多发一条，可接受
 */
const APPROVAL_TIMEOUT_DEDUP_WINDOW_SEC = 30 * 24 * 3600;

/**
 * 审批超时扫描与升级（后台事件通知 P3，事件 E13）：
 * - 每 10 秒扫描 pending 审批单；审批属 P0，非工作时间不暂停计时（确认单 7.5 决策）
 * - 已等待 ≥ slaMinutes（默认 120）→ approval.timeout（P0 提醒，@风控）
 * - 已等待 ≥ slaMinutes × escalateMultiplier（默认 2，即 4h）→ approval.escalate（P0 升级，@super_admin）
 * - 轮次封顶 maxRounds（默认 2）：round=1 提醒、round≥2 升级（升级后每 1×SLA 再升一轮）；
 *   封顶后不再提醒（每日摘要提示留 P4）
 * - dedupKey = approval:timeout:{id}:{round}，各轮只发一次
 */
@Injectable()
export class ApprovalAlertService {
  private readonly logger = new Logger(ApprovalAlertService.name);
  /** 本实例是否正在扫描（防同实例 cron 重入；跨实例由 Redis 分布式锁保证） */
  private running = false;

  constructor(
    @InjectRepository(AdminApprovalEntity)
    private readonly approvalRepository: Repository<AdminApprovalEntity>,
    private readonly redis: RedisService,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
    private readonly heartbeat: HeartbeatMonitorService,
  ) {}

  /** 每 10 秒一次超时扫描（跨实例 Redis 锁互斥，tick 结束主动释放） */
  @Cron('*/10 * * * * *')
  async scanApprovalTimeout(): Promise<void> {
    void this.heartbeat.beat('approval-timeout-scan');
    if (this.running) return;
    this.running = true;
    let locked = false;
    try {
      locked = await this.redis.acquireLock('cron:approval-timeout-scan', 8);
      if (!locked) return;

      // 阈值参数（30s 配置缓存后生效）：slaMinutes 默认 120 / escalateMultiplier 默认 2 / maxRounds 默认 2
      const cfg = (await this.alertConfig.getEventThreshold('approval.timeout')) ?? {};
      const slaMinutes = this.positiveNum(cfg?.['slaMinutes'], 120);
      const escalateMultiplier = this.positiveNum(cfg?.['escalateMultiplier'], 2);
      const maxRounds = this.positiveNum(cfg?.['maxRounds'], 2);

      // 只捞已超时的 pending 单（未超时的不进内存）
      const cutoff = new Date(Date.now() - slaMinutes * 60_000);
      const pending = await this.approvalRepository.find({
        where: { status: 'pending', createTime: LessThan(cutoff) },
        order: { createTime: 'ASC' },
      });

      for (const item of pending) {
        const waitedMin = (Date.now() - new Date(item.createTime).getTime()) / 60_000;
        const escalateMin = slaMinutes * escalateMultiplier;
        // 轮次：round=1 提醒（SLA ~ 升级阈值之间）；round≥2 升级（每 1×SLA 递进，封顶 maxRounds）
        const round =
          waitedMin >= escalateMin
            ? Math.min(maxRounds, 2 + Math.floor((waitedMin - escalateMin) / slaMinutes))
            : 1;
        const escalate = round >= 2;
        const kindText = APPROVAL_KIND_TEXT[item.kind] ?? item.kind;

        await this.staffAlert.emit({
          module: 'reviews',
          eventType: escalate ? 'approval.escalate' : 'approval.timeout',
          level: 'P0',
          title: escalate ? '审批超时升级' : '审批超时提醒',
          summary: escalate
            ? `审批单 #${item.id}（${kindText}）已等待 ${(waitedMin / 60).toFixed(1)} 小时未处理，升级至超级管理员（第 ${round - 1} 轮升级）`
            : `审批单 #${item.id}（${kindText}）已等待 ${Math.round(waitedMin)} 分钟未处理（SLA ${slaMinutes} 分钟），请尽快处理`,
          payload: {
            approvalId: item.id,
            type: item.kind,
            userId: item.userId,
            amount: Number(item.amount),
            currency: item.currency,
            applicant: item.applicantName,
            waitedMin: Math.round(waitedMin),
            round,
            slaMinutes,
          },
          dedupKey: `approval:timeout:${item.id}:${round}`,
          dedupWindowSec: APPROVAL_TIMEOUT_DEDUP_WINDOW_SEC,
          deepLink: '/reviews/approvals',
          needApproval: true,
          mentionRoles: escalate ? ['super_admin'] : ['risk'],
          occurredAt: new Date(),
        });
      }
    } catch (error) {
      this.logger.error(`审批超时扫描异常: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      // releaseLock 失败不能阻断 running 重置：否则锁 TTL 兜底前扫描将永久跳过
      if (locked) {
        try {
          await this.redis.releaseLock('cron:approval-timeout-scan');
        } catch (releaseError) {
          this.logger.error(`释放扫描锁失败（等待 TTL 兜底）: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`);
        }
      }
      this.running = false;
    }
  }

  /** 正数校验兜底：配置非法时回退默认值 */
  private positiveNum(value: unknown, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
