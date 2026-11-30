import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { UserIdentityEntity } from '../entities/user-identity.entity';
import { AdminListQuery, buildAdminListWhere } from '../../common/admin-list-query';

@Injectable()
export class UserIdentityService {
  constructor(
    @InjectRepository(UserIdentityEntity)
    private readonly identityRepository: Repository<UserIdentityEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async create(data: {
    userId: number;
    name: string;
    idNumber: string;
    idFrontImage: string;
    idBackImage: string;
    selfieImage: string;
  }) {
    const identity = this.identityRepository.create({
      ...data,
      status: 0,
    });
    return this.identityRepository.save(identity);
  }

  async findByUserId(userId: number) {
    return this.identityRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
    });
  }

  async findAll(
    status?: number,
    page: number = 1,
    limit: number = 20,
    query?: AdminListQuery,
  ): Promise<{
    records: UserIdentityEntity[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const base: Record<string, number> = {};

    if (status !== undefined && !Number.isNaN(Number(status))) {
      base.status = Number(status);
    }

    // 时间范围 + 国籍筛选（AUD-017 口径）：国籍无匹配用户直接空集
    const where = await buildAdminListWhere(this.dataSource, query, base);
    if (where === null) {
      return { records: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
    }

    const [records, total] = await this.identityRepository.findAndCount({
      where,
      relations: ['user'],
      order: { createTime: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    return {
      records,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }
}
