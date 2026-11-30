import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankCardEntity } from '../entities/bank-card.entity';

/** 演示用 BIN 路由表：真实生产环境由收单网关 / BIN 服务查询获得（发卡行与 BIN 国家） */
const BIN_DIRECTORY: Record<string, { bank: string; country: string }> = {
  '414708': { bank: 'Vietcombank', country: 'VN' },
  '405365': { bank: 'Techcombank', country: 'VN' },
  '422963': { bank: 'MB Bank', country: 'VN' },
  '436502': { bank: 'BIDV', country: 'VN' },
  '458720': { bank: 'VietinBank', country: 'VN' },
  '411111': { bank: 'Bangkok Bank', country: 'TH' },
  '453591': { bank: 'SCB', country: 'TH' },
  '471290': { bank: 'BDO Unibank', country: 'PH' },
};

@Injectable()
export class BankCardService {
  constructor(
    @InjectRepository(BankCardEntity)
    private readonly bankCardRepository: Repository<BankCardEntity>,
  ) {}

  /**
   * 获取用户的所有银行卡（用户端：仅正常状态）
   */
  async findByUserId(userId: number): Promise<BankCardEntity[]> {
    return await this.bankCardRepository.find({
      where: { userId, status: 1 },
      order: { createTime: 'DESC' },
    });
  }

  /**
   * 管理端：获取用户全部卡片（含停用，便于风控回溯）
   */
  async findAllForAdmin(userId: number): Promise<BankCardEntity[]> {
    return await this.bankCardRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
    });
  }

  /**
   * 根据ID获取银行卡
   */
  async findById(id: number): Promise<BankCardEntity | null> {
    return await this.bankCardRepository.findOne({ where: { id } });
  }

  /**
   * 用户端按 id 取本人正常状态卡片（出入金提交时服务端解析真实卡号，前端仅传 bankCardId）
   */
  async findActiveByUserAndId(id: number, userId: number): Promise<BankCardEntity | null> {
    return await this.bankCardRepository.findOne({ where: { id, userId, status: 1 } });
  }

  /**
   * 创建银行卡（Visa 信用卡）
   * - 卡组织/卡类型固定：VISA / credit
   * - 尾号、BIN 由卡号派生；发卡行与 BIN 国家通过 BIN 路由表解析
   * - 有效期随卡传入；CVV 属敏感信息，任何环节不落库
   */
  async create(data: {
    userId: number;
    bankName: string;
    accountName: string;
    accountNumber: string;
    swiftCode?: string;
    expiry?: string;
  }): Promise<BankCardEntity> {
    const digits = (data.accountNumber || '').replace(/\D/g, '');
    const cardTail = digits.slice(-4) || null;
    const cardBin = digits.slice(0, 6) || null;
    const binInfo = cardBin ? BIN_DIRECTORY[cardBin] ?? null : null;
    const bankCard = this.bankCardRepository.create({
      userId: data.userId,
      bankName: data.bankName,
      accountName: data.accountName,
      accountNumber: digits || data.accountNumber,
      swiftCode: data.swiftCode || null,
      cardBrand: 'VISA',
      cardType: 'credit',
      cardTail,
      cardBin,
      cardBinCountry: binInfo?.country ?? null,
      cardIssuingBank: binInfo?.bank ?? null,
      expiry: data.expiry || null,
      verifyStatus: 1,
      status: 1,
    });
    return await this.bankCardRepository.save(bankCard);
  }

  /**
   * 更新银行卡
   */
  async update(id: number, data: Partial<BankCardEntity>): Promise<BankCardEntity | null> {
    await this.bankCardRepository.update(id, data);
    return await this.findById(id);
  }

  /**
   * 管理端：停用/启用卡片（停用后用户出入金不可再选择该卡）
   */
  async setStatus(id: number, status: 0 | 1): Promise<BankCardEntity | null> {
    await this.bankCardRepository.update(id, { status });
    return await this.findById(id);
  }

  /**
   * 删除银行卡（软删除）
   */
  async delete(id: number): Promise<boolean> {
    const result = await this.bankCardRepository.update(id, { status: 0 });
    return (result.affected ?? 0) > 0;
  }
}
