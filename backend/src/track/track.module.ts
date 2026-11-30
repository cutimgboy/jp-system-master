import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventTrackDiEntity } from './entities/event-track.entity';
import { UserLifecycleEntity } from './entities/user-lifecycle.entity';
import { ChurnAlertEntity } from './entities/churn-alert.entity';
import { TrackService } from './track.service';
import { ChurnService } from './churn.service';
import { TrackController } from './track.controller';

@Module({
  imports: [TypeOrmModule.forFeature([EventTrackDiEntity, UserLifecycleEntity, ChurnAlertEntity])],
  controllers: [TrackController],
  providers: [TrackService, ChurnService],
  exports: [TrackService, ChurnService],
})
export class TrackModule {}
