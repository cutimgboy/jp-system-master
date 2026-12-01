import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { TickStateEntity } from './state/tick-state.entity';
import { TickStateLogEntity } from './state/tick-state-log.entity';
import { TickStateService } from './state/tick-state.service';
import { SettlementPriceService } from './state/settlement-price.service';

/**
 * 行情权威状态模块（S0）
 * 只依赖数据库，不建立任何上游连接，可被 API 进程与采集进程同时引用。
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([TickStateEntity, TickStateLogEntity])],
  providers: [TickStateService, SettlementPriceService],
  exports: [TickStateService, SettlementPriceService],
})
export class MarketStateModule {}
