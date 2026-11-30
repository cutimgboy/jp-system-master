import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommunityController, AdminCommunityController, AdminFrontendConfigLeaderboardController } from './community.controller';
import { AdminDepositFeedConfigController, PublicDepositFeedController } from './deposit-feed.controller';
import { LeaderboardService } from './services/leaderboard.service';
import { CommunitySettingsService } from './services/community-settings.service';
import { WeeklyLeaderboardService } from './services/weekly-leaderboard.service';
import { LeaderboardEntity } from './entities/leaderboard.entity';
import { CommunitySettingsEntity } from './entities/community-settings.entity';
import { WeeklyLeaderboardSnapshotEntity } from './entities/weekly-leaderboard-snapshot.entity';
import { DepositFeedConfigEntity } from './entities/deposit-feed-config.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([LeaderboardEntity, CommunitySettingsEntity, WeeklyLeaderboardSnapshotEntity, DepositFeedConfigEntity]),
  ],
  controllers: [CommunityController, AdminCommunityController, AdminFrontendConfigLeaderboardController, AdminDepositFeedConfigController, PublicDepositFeedController],
  providers: [LeaderboardService, CommunitySettingsService, WeeklyLeaderboardService],
  exports: [LeaderboardService, CommunitySettingsService, WeeklyLeaderboardService],
})
export class CommunityModule {}
