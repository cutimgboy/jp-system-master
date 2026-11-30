import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminOrderController } from './admin-order.controller';
import { AdminMarketController } from './admin-market.controller';
import { AdminFundFlowController } from './admin-fund-flow.controller';
import { AdminHotTradeController } from './admin-hot-trade.controller';
import { AdminRewardsController } from './admin-rewards.controller';
import { AdminAccountController } from './admin-account.controller';
import { AdminAccountService } from './admin-account.service';
import { AdminSeedService } from './admin-seed.service';
import { AdminAccountEntity } from './entities/admin-account.entity';
import { AdminRoleEntity } from './entities/admin-role.entity';
import { AdminRewardsService } from './admin-rewards.service';
import { UserModule } from '../user/user.module';
import { RedisModule } from '../redis/redis.module';
import { ProductEntity } from '../cfd/entities/product.entity';
import { TradingSettingsEntity } from '../cfd/entities/trading-settings.entity';
import { HotTradeConfigEntity } from '../cfd/entities/hot-trade-config.entity';
import { MarketHolidayEntity } from './entities/market-holiday.entity';
import { FundFlowEntity } from '../user/entities/fund-flow.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { UserEntity } from '../user/entities/user.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { UserOperationLogEntity } from '../user/entities/user-operation-log.entity';
import { StockTickEntity } from '../quote/entities/stock-tick.entity';
import { MarketPushConfigEntity } from '../quote/entities/market-push-config.entity';
import { NewbieTaskClaimEntity } from '../campaign/entities/newbie-task-claim.entity';
import { ChallengeTaskClaimEntity } from '../campaign/entities/challenge-task-claim.entity';
import { CheckinRecordEntity, CheckinClaimEntity } from '../campaign/entities/checkin-record.entity';
import { InviteRewardClaimEntity } from '../rebate/entities/invite-reward-claim.entity';
import { RebateRecordEntity } from '../rebate/entities/rebate-record.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { RewardClaimEntity } from '../reward/entities/reward-claim.entity';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { TrackModule } from '../track/track.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    UserModule,
    RedisModule,
    NotificationModule,
    TrackModule,
    TypeOrmModule.forFeature([
      ProductEntity,
      TradingSettingsEntity,
      HotTradeConfigEntity,
      MarketHolidayEntity,
      FundFlowEntity,
      DepositRecordEntity,
      WithdrawalRecordEntity,
      UserEntity,
      TradeOrderEntity,
      UserOperationLogEntity,
      StockTickEntity,
      MarketPushConfigEntity,
      NewbieTaskClaimEntity,
      ChallengeTaskClaimEntity,
      CheckinRecordEntity,
      CheckinClaimEntity,
      InviteRewardClaimEntity,
      RebateRecordEntity,
      CampaignConfigEntity,
      RewardClaimEntity,
      AdminAccountEntity,
      AdminRoleEntity,
    ]),
  ],
  controllers: [AdminOrderController, AdminMarketController, AdminFundFlowController, AdminHotTradeController, AdminRewardsController, AdminAccountController, AdminAnalyticsController],
  providers: [AdminRewardsService, AdminAccountService, AdminSeedService],
})
export class AdminModule {}
