import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExchangeRateLogEntity } from './entities/exchange-rate-log.entity';
import { RedisService } from '../redis/redis.service';
import { StaffAlertService } from '../alert/alert.service';
import { AlertConfigService } from '../alert/alert-config.service';
import { HeartbeatMonitorService } from '../alert/heartbeat-monitor.service';

/**
 * 汇率数据失效监控（后台事件通知 P2 埋点）：
 * - 每 10 分钟扫描一次 exchange_rate_logs 各币种最近一次成功更新时间；
 *   距 now 超过 staleMultiplier(默认 2) × 正常周期(默认 24h) → emit fx.stale（P0，dedupKey fx:stale:{code}）
 * - 恢复：处于告警态的币种出现新留痕 → emit recoverOf 指向原告警
 * - 正常周期说明：代码中汇率无自动拉取任务（exchange_rate_logs.source 仅 manual），
 *   汇率由后台人工维护，新鲜度基准默认取 24h，可通过 events 配置 fx.stale.normalPeriodSec 覆盖
 * - 仅监控留痕 ≥2 条（被实际维护过）的币种：仅首次 seed 基准值的币种不纳入监控，避免误报
 */
@Injectable()
export class ExchangeRateAlertService {
  private readonly logger = new Logger(ExchangeRateAlertService.name);
  /** 本实例是否正在扫描（防同实例 cron 重入；跨实例由 Redis 分布式锁保证） */
  private running = false;
  /** 当前处于 fx.stale 告警态的币种（内存态，重启后重新判定） */
  private readonly staleCodes = new Set<string>();

  constructor(
    @InjectRepository(ExchangeRateLogEntity)
    private readonly logRepository: Repository<ExchangeRateLogEntity>,
    private readonly redis: RedisService,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
    private readonly heartbeat: HeartbeatMonitorService,
  ) {}

  /** 每 10 分钟一次失效扫描（跨实例 Redis 锁互斥，tick 结束主动释放） */
  @Cron('0 */10 * * * *')
  async scanStaleRates(): Promise<void> {
    void this.heartbeat.beat('fx-stale-scan');
    if (this.running) return;
    this.running = true;
    let locked = false;
    try {
      locked = await this.redis.acquireLock('cron:fx-stale-scan', 550);
      if (!locked) return;

      // 阈值参数：staleMultiplier 默认 2，正常周期默认 24h（events 配置 fx.stale 可覆盖）
      const cfg = (await this.alertConfig.getEventThreshold('fx.stale')) ?? {};
      const parsedMultiplier = Number(cfg?.['staleMultiplier']);
      const staleMultiplier =
        Number.isFinite(parsedMultiplier) && parsedMultiplier > 0 ? parsedMultiplier : 2;
      const parsedPeriod = Number(cfg?.['normalPeriodSec']);
      const normalPeriodSec =
        Number.isFinite(parsedPeriod) && parsedPeriod > 0 ? parsedPeriod : 86400;
      const thresholdMs = staleMultiplier * normalPeriodSec * 1000;

      const rows = await this.logRepository
        .createQueryBuilder('log')
        .select('log.currencyCode', 'code')
        .addSelect('MAX(log.fetchedTime)', 'lastAt')
        .addSelect('COUNT(*)', 'cnt')
        .groupBy('log.currencyCode')
        .getRawMany<{ code: string; lastAt: string; cnt: string }>();

      const now = Date.now();
      for (const row of rows) {
        const code = row.code;
        if (!code) continue;
        // 仅首次 seed 基准值的币种（留痕 1 条）不监控，避免对从未维护过的币种误报
        if (Number(row.cnt) < 2) continue;
        const lastMs = new Date(row.lastAt).getTime();
        if (!Number.isFinite(lastMs)) continue;
        const staleHours = Math.round((now - lastMs) / 3_600_000);
        const key = `fx:stale:${code}`;

        if (now - lastMs > thresholdMs) {
          // 数据超期未更新（P0）：处于告警态则跳过，由恢复路径闭环
          if (this.staleCodes.has(code)) continue;
          this.staleCodes.add(code);
          void this.staffAlert.emit({
            module: 'funds',
            eventType: 'fx.stale',
            level: 'P0',
            title: '汇率数据超期未更新',
            summary: `${code} 最近一次更新距今 ${staleHours} 小时，超过阈值 ${Math.round(thresholdMs / 3_600_000)} 小时`,
            payload: {
              code,
              lastUpdateAt: new Date(lastMs).toISOString(),
              staleHours,
              thresholdHours: Math.round(thresholdMs / 3_600_000),
            },
            dedupKey: key,
            occurredAt: new Date(),
          });
        } else if (this.staleCodes.has(code)) {
          // 恢复：出现新留痕，原 open 告警闭环
          this.staleCodes.delete(code);
          void this.staffAlert.emit({
            module: 'funds',
            eventType: 'fx.stale-recover',
            level: 'P2',
            title: '汇率数据更新恢复',
            summary: `${code} 汇率数据已恢复更新`,
            payload: { code, lastUpdateAt: new Date(lastMs).toISOString() },
            dedupKey: key,
            recoverOf: key,
            occurredAt: new Date(),
          });
        }
      }
    } catch (error) {
      this.logger.error(`汇率失效扫描异常: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      // releaseLock 失败不能阻断 running 重置：否则锁 TTL 兜底前扫描将永久跳过
      if (locked) {
        try {
          await this.redis.releaseLock('cron:fx-stale-scan');
        } catch (releaseError) {
          this.logger.error(`释放扫描锁失败（等待 TTL 兜底）: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`);
        }
      }
      this.running = false;
    }
  }
}
