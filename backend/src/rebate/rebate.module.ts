import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from '../user/user.module';
import { RebateAdminController, AdminInviteFriendsController } from './rebate-admin.controller';
import { RebateUserController } from './rebate.controller';
import { RebateService } from './rebate.service';
import { RebateRecordEntity } from './entities/rebate-record.entity';
import { RebateConfigEntity } from './entities/rebate-config.entity';
import { InviteRewardClaimEntity } from './entities/invite-reward-claim.entity';
import { RebateFreezeEntity } from './entities/rebate-freeze.entity';
import { CampaignConfigEntity } from './entities/campaign-config.entity';
import { UserEntity } from '../user/entities/user.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { UserLoginLogEntity } from '../user/entities/user-login-log.entity';
import { UserIdentityEntity } from '../user/entities/user-identity.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { NotificationModule } from '../notification/notification.module';
import { RejectReasonModule } from '../common/reject-reason.module';

@Module({
  imports: [
    UserModule,
    NotificationModule,
    RejectReasonModule,
    TypeOrmModule.forFeature([
      RebateRecordEntity,
      RebateConfigEntity,
      InviteRewardClaimEntity,
      RebateFreezeEntity,
      CampaignConfigEntity,
      UserEntity,
      TradeOrderEntity,
      UserLoginLogEntity,
      UserIdentityEntity,
      DepositRecordEntity,
      WithdrawalRecordEntity,
      ExchangeRateEntity,
    ]),
  ],
  controllers: [RebateAdminController, AdminInviteFriendsController, RebateUserController],
  providers: [RebateService],
  exports: [RebateService],
})
export class RebateModule {}
