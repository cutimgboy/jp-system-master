import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExchangeRateController, AdminExchangeRateController } from './exchange-rate.controller';
import { ExchangeRateService } from './exchange-rate.service';
import { ExchangeRateAlertService } from './exchange-rate-alert.service';
import { ExchangeRateEntity } from './entities/exchange-rate.entity';
import { ExchangeRateLogEntity } from './entities/exchange-rate-log.entity';
import { UserModule } from '../user/user.module';
import { AlertModule } from '../alert/alert.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ExchangeRateEntity, ExchangeRateLogEntity]),
    UserModule,
    AlertModule,
  ],
  controllers: [ExchangeRateController, AdminExchangeRateController],
  providers: [ExchangeRateService, ExchangeRateAlertService],
  exports: [ExchangeRateService],
})
export class ExchangeRateModule {}
