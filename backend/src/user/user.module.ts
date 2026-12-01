import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RewardModule } from '../reward/reward.module';
import { CountryConfigModule } from '../country-config/country-config.module';
import { NotificationModule } from '../notification/notification.module';
import { TrackModule } from '../track/track.module';
import { RejectReasonModule } from '../common/reject-reason.module';
import { AlertModule } from '../alert/alert.module';
import { MarketStateModule } from '../market/market-state.module';

import { UserEntity } from './entities/user.entity';
import { UserAccountEntity } from './entities/user-account.entity';
import { TradeOrderEntity } from './entities/trade-order.entity';
import { UserIdentityEntity } from './entities/user-identity.entity';
import { UserAccountOpenEntity } from './entities/user-account-open.entity';
import { BonusFlowRecordEntity } from './entities/bonus-flow-record.entity';
import { UserOperationLogEntity } from './entities/user-operation-log.entity';
import { UserLoginLogEntity } from './entities/user-login-log.entity';
import { SmsRecordEntity } from './entities/sms-record.entity';
import { EmailRecordEntity } from './entities/email-record.entity';
import { FundFlowEntity } from './entities/fund-flow.entity';
import { AdminApprovalEntity } from './entities/admin-approval.entity';
import { AdminAccountEntity } from '../admin/entities/admin-account.entity';
import { AdminRoleEntity } from '../admin/entities/admin-role.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { UserService } from './services/user.service';
import { UserIdGeneratorService } from './services/user-id-generator.service';
import { AuthService } from './services/auth.service';
import { SmsService } from './services/sms.service';
import { EmailService } from './services/email.service';
import { AccountService } from './services/account.service';
import { BonusService } from './services/bonus.service';
import { TradeOrderService } from './services/trade-order.service';
import { UserIdentityService } from './services/user-identity.service';
import { AccountOpenService } from './services/account-open.service';
import { ApprovalService } from './services/approval.service';
import { ApprovalAlertService } from './services/approval-alert.service';
import { AuthController } from './auth.controller';
import { UserController } from './user.controller';
import { AccountController } from './controllers/account.controller';
import { TradeOrderController } from './controllers/trade-order.controller';
import { AdminUserIdentityController, UserIdentityController } from './controllers/user-identity.controller';
import { AccountOpenController, AdminAccountOpenController, AdminAuditLogController } from './controllers/account-open.controller';
import { AdminApprovalController } from './controllers/admin-approval.controller';
import { MessageRecordAdminController } from './controllers/message-record-admin.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { FacebookStrategy } from './strategies/facebook.strategy';
import { getJwtSecret } from '../config/security';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserEntity,
      UserAccountEntity,
      TradeOrderEntity,
      UserIdentityEntity,
      UserAccountOpenEntity,
      BonusFlowRecordEntity,
      UserOperationLogEntity,
      UserLoginLogEntity,
      SmsRecordEntity,
      EmailRecordEntity,
      FundFlowEntity,
      AdminApprovalEntity,
      ProductEntity,
      DepositRecordEntity,
      AdminAccountEntity,
      AdminRoleEntity,
    ]),
    RewardModule,
    CountryConfigModule,
    NotificationModule,
    TrackModule,
    RejectReasonModule,
    AlertModule,
    MarketStateModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        secret: getJwtSecret(configService),
        signOptions: {
          expiresIn: configService.get('JWT_EXPIRES_IN') || '7d',
        },
      }),
    }),
  ],
  controllers: [
    AuthController,
    UserController,
    AccountController,
    TradeOrderController,
    UserIdentityController,
    AdminUserIdentityController,
    AccountOpenController,
    AdminAccountOpenController,
    AdminApprovalController,
    AdminAuditLogController,
    MessageRecordAdminController,
  ],
  providers: [
    UserService,
    UserIdGeneratorService,
    AuthService,
    SmsService,
    EmailService,
    AccountService,
    BonusService,
    TradeOrderService,
    UserIdentityService,
    AccountOpenService,
    ApprovalService,
    ApprovalAlertService,
    JwtStrategy,
    GoogleStrategy,
    FacebookStrategy,
  ],
  exports: [UserService, AuthService, AccountService, BonusService, TradeOrderService, UserIdentityService, AccountOpenService, ApprovalService],
})
export class UserModule {}
