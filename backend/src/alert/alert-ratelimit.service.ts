import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

/**
 * 渠道限流服务：Redis INCR + EXPIRE 60 的分钟级令牌计数
 * key：alert:rl:{channel}:{targetKey}；计数超过 limitPerMin 返回 false（Worker 延迟 15s 重排）
 */
@Injectable()
export class AlertRateLimitService {
  constructor(private readonly redis: RedisService) {}

  private get client() {
    return this.redis.getClient();
  }

  /** 尝试占用一个发送令牌；返回 false 表示本分钟已超限 */
  async tryAcquire(channel: string, targetKey: string, limitPerMin: number): Promise<boolean> {
    const key = `alert:rl:${channel}:${targetKey}`;
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, 60);
    }
    return count <= limitPerMin;
  }
}
