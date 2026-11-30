import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FeedbackRecordEntity } from './entities/feedback-record.entity';
import { FeedbackReplyEntity } from './entities/feedback-reply.entity';
import { FeedbackService } from './feedback.service';
import { AdminFeedbackController, FeedbackController } from './feedback.controller';
import { AlertModule } from '../alert/alert.module';

/**
 * 意见反馈模块
 * APP：POST /user/feedback、GET /user/feedback/list
 * 管理后台：GET /admin/feedback、PUT /admin/feedback/:id/reply、PUT /admin/feedback/:id/status
 */
@Module({
  imports: [TypeOrmModule.forFeature([FeedbackRecordEntity, FeedbackReplyEntity]), AlertModule],
  controllers: [FeedbackController, AdminFeedbackController],
  providers: [FeedbackService],
  exports: [FeedbackService],
})
export class FeedbackModule {}
