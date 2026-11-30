import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DepositController } from './deposit.controller';
import { DepositService } from './services/deposit.service';
import { DepositRecordEntity } from './entities/deposit-record.entity';
import { UserAccountEntity } from '../user/entities/user-account.entity';
import { UserModule } from '../user/user.module';
import { BankCardModule } from '../bank-card/bank-card.module';
import { NotificationModule } from '../notification/notification.module';
import { TrackModule } from '../track/track.module';
import { RejectReasonModule } from '../common/reject-reason.module';
import { PaymentChannelModule } from '../payment-channel/payment-channel.module';

@Module({
  imports: [TypeOrmModule.forFeature([DepositRecordEntity, UserAccountEntity]), UserModule, BankCardModule, NotificationModule, TrackModule, RejectReasonModule, PaymentChannelModule],
  controllers: [DepositController],
  providers: [DepositService],
  exports: [DepositService],
})
export class DepositModule {}
