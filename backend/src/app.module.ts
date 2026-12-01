import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PostsModule } from './posts/posts.module';
import { UserModule } from './user/user.module';
import { RedisModule } from './redis/redis.module';
import { CfdModule } from './cfd/cfd.module';
import { QuoteModule } from './quote/quote.module';
import { MarketStateModule } from './market/market-state.module';
import { TickStateEntity } from './market/state/tick-state.entity';
import { TickStateLogEntity } from './market/state/tick-state-log.entity';
import { AdminModule } from './admin/admin.module';
import { BankCardModule } from './bank-card/bank-card.module';
import { SystemBankCardModule } from './system-bank-card/system-bank-card.module';
import { DepositModule } from './deposit/deposit.module';
import { PaymentChannelModule } from './payment-channel/payment-channel.module';
import { WithdrawalModule } from './withdrawal/withdrawal.module';
import { RewardModule } from './reward/reward.module';
import { RebateModule } from './rebate/rebate.module';
import { CommunityModule } from './community/community.module';
import { MessageModule } from './message/message.module';
import { ExchangeRateModule } from './exchange-rate/exchange-rate.module';
import { MigrationModule } from './migration/migration.module';
import { UploadModule } from './upload/upload.module';
import { JwtAuthGuard } from './user/guards/jwt-auth.guard';
import envConfig from '../config/env';

// 数据实体
import { PostsEntity } from './posts/entities/posts.entity';
import { UserEntity } from './user/entities/user.entity';
import { UserAccountEntity } from './user/entities/user-account.entity';
import { BonusFlowRecordEntity } from './user/entities/bonus-flow-record.entity';
import { TradeOrderEntity } from './user/entities/trade-order.entity';
import { UserIdentityEntity } from './user/entities/user-identity.entity';
import { UserAccountOpenEntity } from './user/entities/user-account-open.entity';
import { UserOperationLogEntity } from './user/entities/user-operation-log.entity';
import { UserLoginLogEntity } from './user/entities/user-login-log.entity';
import { SmsRecordEntity } from './user/entities/sms-record.entity';
import { EmailRecordEntity } from './user/entities/email-record.entity';
import { FundFlowEntity } from './user/entities/fund-flow.entity';
import { AdminApprovalEntity } from './user/entities/admin-approval.entity';
import { TradingSettingsEntity } from './cfd/entities/trading-settings.entity';
import { StockInfoEntity } from './cfd/entities/stock-info.entity';
import { CryptoInfoEntity } from './cfd/entities/crypto-info.entity';
import { ProductEntity } from './cfd/entities/product.entity';
import { HotTradeConfigEntity } from './cfd/entities/hot-trade-config.entity';
import { StockTickEntity } from './quote/entities/stock-tick.entity';
import { StockKlineEntity } from './quote/entities/stock-kline.entity';
import { MarketPushConfigEntity } from './quote/entities/market-push-config.entity';
import { BankCardEntity } from './bank-card/entities/bank-card.entity';
import { SystemBankCardEntity } from './system-bank-card/entities/system-bank-card.entity';
import { DepositRecordEntity } from './deposit/entities/deposit-record.entity';
import { PaymentChannelEntity } from './payment-channel/entities/payment-channel.entity';
import { PaymentChannelLogEntity } from './payment-channel/entities/payment-channel-log.entity';
import { WithdrawalRecordEntity } from './withdrawal/entities/withdrawal-record.entity';
import { RewardSettingEntity } from './reward/entities/reward-setting.entity';
import { RewardClaimEntity } from './reward/entities/reward-claim.entity';
import { RebateRecordEntity } from './rebate/entities/rebate-record.entity';
import { RebateConfigEntity } from './rebate/entities/rebate-config.entity';
import { InviteRewardClaimEntity } from './rebate/entities/invite-reward-claim.entity';
import { RebateFreezeEntity } from './rebate/entities/rebate-freeze.entity';
import { CampaignConfigEntity } from './rebate/entities/campaign-config.entity';
import { LeaderboardEntity } from './community/entities/leaderboard.entity';
import { CommunitySettingsEntity } from './community/entities/community-settings.entity';
import { WeeklyLeaderboardSnapshotEntity } from './community/entities/weekly-leaderboard-snapshot.entity';
import { DepositFeedConfigEntity } from './community/entities/deposit-feed-config.entity';
import { MarketHolidayEntity } from './admin/entities/market-holiday.entity';
import { AdminAccountEntity } from './admin/entities/admin-account.entity';
import { AdminRoleEntity } from './admin/entities/admin-role.entity';
import { PermissionsGuard } from './admin/guards/permissions.guard';
import { MessageEntity } from './message/entities/message.entity';
import { CountryConfigEntity } from './country-config/entities/country-config.entity';
import { ExchangeRateEntity } from './exchange-rate/entities/exchange-rate.entity';
import { ExchangeRateLogEntity } from './exchange-rate/entities/exchange-rate-log.entity';
import { MigrationEntity } from './migration/entities/migration.entity';
import { CountryConfigModule } from './country-config/country-config.module';
import { CampaignModule } from './campaign/campaign.module';
import { NewbieTaskClaimEntity } from './campaign/entities/newbie-task-claim.entity';
import { InteractionEventEntity } from './campaign/entities/interaction-event.entity';
import { ChallengeTaskClaimEntity } from './campaign/entities/challenge-task-claim.entity';
import { CheckinRecordEntity, CheckinClaimEntity } from './campaign/entities/checkin-record.entity';
import { NotificationModule } from './notification/notification.module';
import { AlertModule } from './alert/alert.module';
import { AdminAlertEntity } from './alert/entities/admin-alert.entity';
import { NotifySendLogEntity } from './alert/entities/notify-send-log.entity';
import { NotifyDeadLetterEntity } from './alert/entities/notify-dead-letter.entity';
import { NotifyConfigEntity } from './alert/entities/notify-config.entity';
import { FeedbackModule } from './feedback/feedback.module';
import { FeedbackRecordEntity } from './feedback/entities/feedback-record.entity';
import { FeedbackReplyEntity } from './feedback/entities/feedback-reply.entity';
import { CustomerServiceModule } from './customer-service/customer-service.module';
import { ServiceMessageEntity } from './customer-service/entities/service-message.entity';
import { ServiceChatConversationEntity } from './customer-service/entities/service-chat-conversation.entity';
import { ServiceQuickReplyEntity } from './customer-service/entities/service-quick-reply.entity';
import { PushTemplateEntity } from './notification/entities/push-template.entity';
import { PushRecordEntity } from './notification/entities/push-record.entity';
import { UserMessageEntity } from './notification/entities/user-message.entity';
import { ScheduledBroadcastEntity } from './notification/entities/scheduled-broadcast.entity';
import { EventTrackDiEntity } from './track/entities/event-track.entity';
import { UserLifecycleEntity } from './track/entities/user-lifecycle.entity';
import { ChurnAlertEntity } from './track/entities/churn-alert.entity';
import { TrackModule } from './track/track.module';
import { LearnModule } from './learn/learn.module';
import { LearnCategoryEntity } from './learn/entities/learn-category.entity';
import { LearnArticleEntity } from './learn/entities/learn-article.entity';
import { RejectReasonModule } from './common/reject-reason.module';
import { FundRejectReasonEntity } from './common/funds-reject-reason.entity';
import { SystemConfigEntity } from './withdrawal/entities/system-config.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // 设置为全局
      envFilePath: envConfig.envFilePath,
      ignoreEnvFile: envConfig.ignoreEnvFile,
    }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        return {
          type: 'mysql', // 数据库类型
          entities: [
            PostsEntity,
            UserEntity,
            UserAccountEntity,
            BonusFlowRecordEntity,
            TradeOrderEntity,
            UserIdentityEntity,
            UserAccountOpenEntity,
            UserOperationLogEntity,
            UserLoginLogEntity,
            SmsRecordEntity,
            EmailRecordEntity,
            FundFlowEntity,
            AdminApprovalEntity,
            TradingSettingsEntity,
            StockInfoEntity,
            CryptoInfoEntity,
            ProductEntity,
            HotTradeConfigEntity,
            StockTickEntity,
            StockKlineEntity,
            MarketPushConfigEntity,
            TickStateEntity,
            TickStateLogEntity,
            BankCardEntity,
            SystemBankCardEntity,
            DepositRecordEntity,
            PaymentChannelEntity,
            PaymentChannelLogEntity,
            WithdrawalRecordEntity,
            RewardSettingEntity,
            RewardClaimEntity,
            RebateRecordEntity,
            RebateConfigEntity,
            InviteRewardClaimEntity,
            RebateFreezeEntity,
            CampaignConfigEntity,
            LeaderboardEntity,
            CommunitySettingsEntity,
            WeeklyLeaderboardSnapshotEntity,
            DepositFeedConfigEntity,
            MarketHolidayEntity,
            AdminAccountEntity,
            AdminRoleEntity,
            MessageEntity,
            CountryConfigEntity,
            ExchangeRateEntity,
            ExchangeRateLogEntity,
            MigrationEntity,
            NewbieTaskClaimEntity,
            InteractionEventEntity,
            ChallengeTaskClaimEntity,
            CheckinRecordEntity,
            CheckinClaimEntity,
            PushTemplateEntity,
            PushRecordEntity,
            UserMessageEntity,
            ScheduledBroadcastEntity,
            FeedbackRecordEntity,
            FeedbackReplyEntity,
            ServiceMessageEntity,
            ServiceChatConversationEntity,
            ServiceQuickReplyEntity,
            EventTrackDiEntity,
            LearnCategoryEntity,
            LearnArticleEntity,
            UserLifecycleEntity,
            ChurnAlertEntity,
            FundRejectReasonEntity,
            SystemConfigEntity,
            AdminAlertEntity,
            NotifySendLogEntity,
            NotifyDeadLetterEntity,
            NotifyConfigEntity,
          ], // 数据表实体，synchronize为true时，自动创建表，生产环境建议关闭
          host: configService.get('DB_HOST'), // 主机，默认为localhost
          port: configService.get<number>('DB_PORT'), // 端口号
          username: configService.get('DB_USER'), // 用户名
          password: configService.get('DB_PASSWD'), // 密码
          database: configService.get('DB_DATABASE'), //数据库名
          timezone: '+08:00', //服务器上配置的时区
          synchronize: false, // 禁止启动时自动改表；结构变更必须走显式迁移，避免 DROP COLUMN 丢失数据
        };
      },
    }),
    RedisModule,
    MigrationModule,
    UploadModule,
    PostsModule,
    UserModule,
    CfdModule,
    QuoteModule,
    MarketStateModule,
    AdminModule,
    BankCardModule,
    SystemBankCardModule,
    DepositModule,
    PaymentChannelModule,
    WithdrawalModule,
    RewardModule,
    RebateModule,
    CommunityModule,
    MessageModule,
    CountryConfigModule,
    ExchangeRateModule,
    CampaignModule,
    NotificationModule,
    AlertModule,
    FeedbackModule,
    CustomerServiceModule,
    TrackModule,
    LearnModule,
    RejectReasonModule,
  ],
  controllers: [AppController],
  // 注册为全局守卫（JwtAuthGuard 全局化已暂时关闭，仅全局启用后台细粒度权限守卫）
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}
