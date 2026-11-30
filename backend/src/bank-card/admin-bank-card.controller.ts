import { Body, Controller, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt } from 'class-validator';
import { BankCardService } from './services/bank-card.service';
import { BankCardEntity } from './entities/bank-card.entity';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';

class SetCardStatusDto {
  @IsInt()
  @IsIn([0, 1], { message: '状态仅支持 0-停用 / 1-正常' })
  status: number;
}

/**
 * 管理端-用户出入金银行信息（Visa 信用卡）
 * 契约：GET /admin/users/:userId/bank-cards | PUT /admin/bank-cards/:id/status
 */
@ApiTags('管理端-用户Visa信用卡')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin')
export class AdminBankCardController {
  constructor(private readonly bankCardService: BankCardService) {}

  /** 卡号对外脱敏：仅保留尾号（PCI-DSS 惯例，管理端不展示完整卡号） */
  private maskCardNumber(tail: string | null): string {
    return tail ? `**** **** **** ${tail}` : '**** **** **** ****';
  }

  private serialize(card: BankCardEntity) {
    return {
      id: card.id,
      userId: card.userId,
      cardBrand: card.cardBrand,
      cardType: card.cardType,
      cardTail: card.cardTail,
      cardBin: card.cardBin,
      cardBinCountry: card.cardBinCountry,
      cardIssuingBank: card.cardIssuingBank,
      accountName: card.accountName,
      accountNumber: this.maskCardNumber(card.cardTail),
      expiry: card.expiry,
      verifyStatus: card.verifyStatus,
      status: card.status,
      createTime: card.createTime,
      updateTime: card.updateTime,
    };
  }

  /** 用户绑定的 Visa 信用卡列表（含停用卡，便于风控回溯） */
  @Get('users/:userId/bank-cards')
  @ApiOperation({ summary: '获取用户绑定的Visa信用卡列表' })
  async getUserBankCards(@Param('userId') userId: number) {
    try {
      const cards = await this.bankCardService.findAllForAdmin(Number(userId));
      return {
        data: cards.map((card) => this.serialize(card)),
        code: 0,
        msg: '获取成功',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: '获取失败',
      };
    }
  }

  /** 停用/启用卡片：停用后用户出入金不可再选择该卡（OCT 原卡退回也会受阻） */
  @Put('bank-cards/:id/status')
  @ApiOperation({ summary: '停用/启用用户的Visa信用卡' })
  async setCardStatus(@Param('id') id: number, @Body() data: SetCardStatusDto) {
    try {
      const card = await this.bankCardService.findById(Number(id));
      if (!card) {
        return {
          data: null,
          code: 1,
          msg: '卡片不存在',
        };
      }
      const updated = await this.bankCardService.setStatus(Number(id), data.status as 0 | 1);
      return {
        data: updated ? this.serialize(updated) : null,
        code: 0,
        msg: data.status === 1 ? '卡片已启用' : '卡片已停用',
      };
    } catch (error) {
      return {
        data: null,
        code: 1,
        msg: error?.message || '操作失败',
      };
    }
  }
}
