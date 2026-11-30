import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AdminAccountEntity } from './entities/admin-account.entity';
import { AdminRoleEntity } from './entities/admin-role.entity';
import { BUILTIN_ADMIN_ROLES, BUILTIN_SUPER_ADMIN } from './permission.constant';

/**
 * 内置角色与内置超管账号 seed：
 * 应用启动（synchronize 建表完成后）执行；按 key/username 判重，已存在则跳过，不覆盖既有修改
 */
@Injectable()
export class AdminSeedService implements OnApplicationBootstrap {
  constructor(
    @InjectRepository(AdminRoleEntity)
    private readonly roleRepository: Repository<AdminRoleEntity>,
    @InjectRepository(AdminAccountEntity)
    private readonly accountRepository: Repository<AdminAccountEntity>,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.seedRoles();
      await this.seedSuperAdmin();
    } catch {
      // seed 失败不阻断应用启动（如表尚未创建等场景）
    }
  }

  private async seedRoles() {
    for (const role of BUILTIN_ADMIN_ROLES) {
      const exists = await this.roleRepository.findOne({ where: { key: role.key } });
      if (exists) {
        continue;
      }
      await this.roleRepository.insert(
        this.roleRepository.create({ ...role, builtin: 1 }),
      );
    }
  }

  private async seedSuperAdmin() {
    const exists = await this.accountRepository.findOne({
      where: { username: BUILTIN_SUPER_ADMIN.username },
    });
    if (exists) {
      return;
    }
    await this.accountRepository.insert(
      this.accountRepository.create({
        username: BUILTIN_SUPER_ADMIN.username,
        password: await bcrypt.hash(BUILTIN_SUPER_ADMIN.password, 10),
        name: BUILTIN_SUPER_ADMIN.name,
        roleKey: BUILTIN_SUPER_ADMIN.roleKey,
        status: 1,
        remark: BUILTIN_SUPER_ADMIN.remark,
      }),
    );
  }
}
