import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CountryConfigEntity } from './entities/country-config.entity';
import { CountryConfigService } from './services/country-config.service';
import { CountryConfigController, AdminCountryConfigController } from './country-config.controller';

@Module({
  imports: [TypeOrmModule.forFeature([CountryConfigEntity])],
  controllers: [CountryConfigController, AdminCountryConfigController],
  providers: [CountryConfigService],
  exports: [CountryConfigService],
})
export class CountryConfigModule {}
