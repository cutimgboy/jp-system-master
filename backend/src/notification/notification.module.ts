import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PushTemplateEntity } from './entities/push-template.entity';
import { PushRecordEntity } from './entities/push-record.entity';
import { UserMessageEntity } from './entities/user-message.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity } from '../user/entities/user-account.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { InviteRewardClaimEntity } from '../rebate/entities/invite-reward-claim.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { NewbieTaskClaimEntity } from '../campaign/entities/newbie-task-claim.entity';
import { CheckinRecordEntity, CheckinClaimEntity } from '../campaign/entities/checkin-record.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';
import { ScheduledBroadcastEntity } from './entities/scheduled-broadcast.entity';
import { NotificationService } from './notification.service';
import { NotificationJobsService } from './notification-jobs.service';
import { BroadcastQueueService } from './broadcast-queue.service';
import { NotificationUserController } from './notification-user.controller';
import { NotificationAdminController } from './notification-admin.controller';
import { AppPushMessageAdminController } from './notification-app-push-admin.controller';
import { AlertModule } from '../alert/alert.module';

/**
 * 系统推送模块：
 * NotificationService（发送/渲染/频控/邀请里程碑）+ 定时任务 + 管理端/用户端接口
 */
@Module({
  imports: [
    AlertModule,
    TypeOrmModule.forFeature([
      PushTemplateEntity,
      PushRecordEntity,
      UserMessageEntity,
      UserEntity,
      UserAccountEntity,
      TradeOrderEntity,
      ExchangeRateEntity,
      DepositRecordEntity,
      InviteRewardClaimEntity,
      CampaignConfigEntity,
      NewbieTaskClaimEntity,
      CheckinRecordEntity,
      CheckinClaimEntity,
      UserAccountOpenEntity,
      CountryConfigEntity,
      ScheduledBroadcastEntity,
    ]),
  ],
  providers: [NotificationService, NotificationJobsService, BroadcastQueueService],
  controllers: [NotificationUserController, NotificationAdminController, AppPushMessageAdminController],
  exports: [NotificationService],
})
export class NotificationModule {}
