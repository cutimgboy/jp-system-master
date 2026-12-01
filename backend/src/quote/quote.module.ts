import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QuoteService } from './quote.service';
import { QuoteController, MarketCalendarController } from './quote.controller';
import { MockQuoteService } from './services/mock-quote.service';
import { QuotePartitionService } from './services/quote-partition.service';
import { StockTickEntity } from './entities/stock-tick.entity';
import { StockKlineEntity } from './entities/stock-kline.entity';
import { MarketPushConfigEntity } from './entities/market-push-config.entity';
import { TradingSettingsEntity } from '../cfd/entities/trading-settings.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { MarketHolidayEntity } from '../admin/entities/market-holiday.entity';
import { MarketPushEngineService } from './market-push-engine.service';
import { NotificationModule } from '../notification/notification.module';
import { AlertModule } from '../alert/alert.module';
import { MarketStateModule } from '../market/market-state.module';

@Module({
  imports: [
    ConfigModule,
    NotificationModule,
    AlertModule,
    MarketStateModule,
    TypeOrmModule.forFeature([
      StockTickEntity,
      StockKlineEntity,
      MarketPushConfigEntity,
      TradingSettingsEntity,
      ProductEntity,
      MarketHolidayEntity,
    ]),
  ],
  controllers: [QuoteController, MarketCalendarController],
  providers: [QuoteService, MockQuoteService, MarketPushEngineService, QuotePartitionService],
  exports: [QuoteService, MockQuoteService, MarketPushEngineService, QuotePartitionService],
})
export class QuoteModule {}
