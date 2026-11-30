import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAlertEntity } from './entities/admin-alert.entity';
import { NotifySendLogEntity } from './entities/notify-send-log.entity';
import { NotifyDeadLetterEntity } from './entities/notify-dead-letter.entity';
import { NotifyConfigEntity } from './entities/notify-config.entity';
import { StaffAlertService } from './alert.service';
import { AlertConfigService } from './alert-config.service';
import { AlertRoutingService } from './alert-routing.service';
import { AlertRateLimitService } from './alert-ratelimit.service';
import { AlertRenderService } from './alert-render.service';
import { AlertDispatcherService } from './alert-dispatcher.service';
import { AlertWorkerService } from './alert-worker.service';
import { HeartbeatMonitorService } from './heartbeat-monitor.service';
import { TelegramChannel } from './channels/telegram.channel';
import { FeishuChannel } from './channels/feishu.channel';
import { AlertController } from './alert.controller';

/**
 * 后台事件通知模块（Telegram/飞书双渠道）：
 * - StaffAlertService.emit 为统一入口（业务模块注入调用，通知失败不反噬业务）
 * - AlertWorkerService 每 5s tick 消费 Redis 队列：路由 → 静默时段 → 限流 → 渲染 → 发送 → 重试/死信
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      AdminAlertEntity,
      NotifySendLogEntity,
      NotifyDeadLetterEntity,
      NotifyConfigEntity,
    ]),
  ],
  providers: [
    StaffAlertService,
    AlertConfigService,
    AlertRoutingService,
    AlertRateLimitService,
    AlertRenderService,
    AlertDispatcherService,
    AlertWorkerService,
    HeartbeatMonitorService,
    TelegramChannel,
    FeishuChannel,
    {
      // 渠道适配器集合：新增渠道在此注入即可
      provide: 'ALERT_CHANNEL_ADAPTERS',
      useFactory: (telegram: TelegramChannel, feishu: FeishuChannel) => [telegram, feishu],
      inject: [TelegramChannel, FeishuChannel],
    },
  ],
  controllers: [AlertController],
  exports: [StaffAlertService, AlertConfigService, HeartbeatMonitorService],
})
export class AlertModule {}
