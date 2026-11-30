import { Injectable } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';

/** 用户 ID 序列 Redis 键 */
const USER_ID_SEQ_KEY = 'seq:user:id';
/** 起始种子：千万级用户量预留 + 8 位数真实账号观感（默认 10000000，可用 env USER_ID_SEED 覆盖） */
const USER_ID_SEED = Number(process.env.USER_ID_SEED) || 10_000_000;

/**
 * 用户 ID 生成器：
 * - 不依赖 MySQL 自增（避免从 1 起步暴露真实用户量级）
 * - Redis INCR 分配：并发安全、单调递增、无碰撞；int 上限 21 亿，千万级用户余量充足
 * - 序列低于种子时（空键或历史遗留小值）一次性 INCRBY 跳档到种子之上，仅向上调整不回退
 * - Redis 不可用时抛错（注册链路本就依赖 Redis 验证码/会话，属硬依赖）
 */
@Injectable()
export class UserIdGeneratorService {
  /** 分配下一个用户 ID */
  async nextUserId(): Promise<number> {
    const client = this.redis.getClient();
    let id = await client.incr(USER_ID_SEQ_KEY);
    if (id < USER_ID_SEED) {
      id = await client.incrby(USER_ID_SEQ_KEY, USER_ID_SEED - id);
    }
    return id;
  }

  constructor(private readonly redis: RedisService) {}
}
