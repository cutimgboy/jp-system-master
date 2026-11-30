import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WithdrawalController } from './withdrawal.controller';
import { AdminWithdrawalController } from './admin-withdrawal.controller';
import { WithdrawalService } from './withdrawal.service';
import { WithdrawalRecordEntity } from './entities/withdrawal-record.entity';
import { SystemConfigEntity } from './entities/system-config.entity';
import { UserAccountEntity } from '../user/entities/user-account.entity';
import { UserModule } from '../user/user.module';
import { PaymentChannelModule } from '../payment-channel/payment-channel.module';
import { BankCardModule } from '../bank-card/bank-card.module';
import { NotificationModule } from '../notification/notification.module';
import { TrackModule } from '../track/track.module';
import { RejectReasonModule } from '../common/reject-reason.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([WithdrawalRecordEntity, UserAccountEntity, SystemConfigEntity]),
    UserModule,
    PaymentChannelModule,
    BankCardModule,
    NotificationModule,
    TrackModule,
    RejectReasonModule,
  ],
  controllers: [WithdrawalController, AdminWithdrawalController],
  providers: [WithdrawalService],
  exports: [WithdrawalService],
})
export class WithdrawalModule {}
