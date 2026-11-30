import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServiceMessageEntity } from './entities/service-message.entity';
import { ServiceChatConversationEntity } from './entities/service-chat-conversation.entity';
import { ServiceQuickReplyEntity } from './entities/service-quick-reply.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { UserIdentityEntity } from '../user/entities/user-identity.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { FundFlowEntity } from '../user/entities/fund-flow.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';
import { CustomerServiceChatService } from './customer-service.service';
import { ServiceChatController, AdminServiceChatController } from './customer-service.controller';
import { AlertModule } from '../alert/alert.module';

/**
 * 专属客服聊天模块
 * APP：GET api/service/chat/info | GET api/service/chat/messages | POST api/service/chat/send
 * 管理后台：GET api/admin/service/chat/conversations | messages | user，POST reply | read，
 *           PUT conversation/:userId/status，GET/POST/PUT/DELETE quick-replies
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ServiceMessageEntity,
      ServiceChatConversationEntity,
      ServiceQuickReplyEntity,
      UserEntity,
      UserAccountEntity,
      UserAccountOpenEntity,
      UserIdentityEntity,
      TradeOrderEntity,
      FundFlowEntity,
      DepositRecordEntity,
      WithdrawalRecordEntity,
      CountryConfigEntity,
    ]),
    AlertModule,
  ],
  controllers: [ServiceChatController, AdminServiceChatController],
  providers: [CustomerServiceChatService],
  exports: [CustomerServiceChatService],
})
export class CustomerServiceModule {}
