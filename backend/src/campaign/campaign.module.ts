import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewbieTaskClaimEntity } from './entities/newbie-task-claim.entity';
import { InteractionEventEntity } from './entities/interaction-event.entity';
import { ChallengeTaskClaimEntity } from './entities/challenge-task-claim.entity';
import { CheckinRecordEntity, CheckinClaimEntity } from './entities/checkin-record.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { BankCardEntity } from '../bank-card/entities/bank-card.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { UserModule } from '../user/user.module';
import { NotificationModule } from '../notification/notification.module';
import { NewbieService } from './newbie.service';
import { CheckinService } from './checkin.service';
import { ChallengeService } from './challenge.service';
import {
  NewbieController,
  NewbieAdminController,
  InteractionReportController,
  CheckinController,
  CheckinAdminController,
  ChallengeController,
  ChallengeAdminController,
} from './campaign.controller';

@Module({
  imports: [
    UserModule,
    NotificationModule,
    TypeOrmModule.forFeature([
      NewbieTaskClaimEntity,
      InteractionEventEntity,
      ChallengeTaskClaimEntity,
      CheckinRecordEntity,
      CheckinClaimEntity,
      CampaignConfigEntity,
      UserEntity,
      UserAccountEntity,
      UserAccountOpenEntity,
      TradeOrderEntity,
      DepositRecordEntity,
      BankCardEntity,
      ProductEntity,
      ExchangeRateEntity,
    ]),
  ],
  controllers: [NewbieController, NewbieAdminController, InteractionReportController, CheckinController, CheckinAdminController, ChallengeController, ChallengeAdminController],
  providers: [NewbieService, CheckinService, ChallengeService],
  exports: [NewbieService, CheckinService, ChallengeService],
})
export class CampaignModule {}
