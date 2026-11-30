import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentChannelController } from './payment-channel.controller';
import { AdminPaymentChannelController } from './admin-payment-channel.controller';
import { PaymentChannelService } from './payment-channel.service';
import { PaymentChannelEntity } from './entities/payment-channel.entity';
import { PaymentChannelLogEntity } from './entities/payment-channel-log.entity';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([PaymentChannelEntity, PaymentChannelLogEntity]),
    UserModule,
  ],
  controllers: [PaymentChannelController, AdminPaymentChannelController],
  providers: [PaymentChannelService],
  exports: [PaymentChannelService],
})
export class PaymentChannelModule {}
