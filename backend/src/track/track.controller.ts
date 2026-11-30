import { Body, Controller, ForbiddenException, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { TrackService, TrackEventInput } from './track.service';

/**
 * 行为埋点上报控制器（公开接口，不挂 JWT）：
 * - POST /track/batch：APP 端统一 SDK 批量上报（登录前后事件均可能上报，user_id 由前端携带）；
 * - POST /track/server：服务端事件 HTTP 通道（备用），须携带内部密钥头 x-track-secret；
 *   后端状态机节点通常直接调用 TrackService.trackServer，不走 HTTP。
 */
@Controller('track')
export class TrackController {
  constructor(
    private readonly trackService: TrackService,
    private readonly configService: ConfigService,
  ) {}

  @Post('batch')
  async batch(@Body() body: { events?: TrackEventInput[] }) {
    const result = await this.trackService.trackBatch(Array.isArray(body?.events) ? body.events : []);
    return { code: 0, msg: 'ok', data: result };
  }

  @Post('server')
  async server(@Req() request: Request, @Body() body: { event?: string; user_id?: number; props?: Record<string, unknown> }) {
    const secret = this.configService.get<string>('TRACK_SECRET') || 'jpm-track-internal';
    if (String(request.headers['x-track-secret'] ?? '') !== secret) {
      throw new ForbiddenException('invalid track secret');
    }
    if (!body?.event || typeof body.event !== 'string') {
      return { code: 0, msg: 'ok', data: { accepted: 0 } };
    }
    const userId = Number(body.user_id);
    if (Number.isFinite(userId) && userId > 0) {
      await this.trackService.trackServer(body.event, userId, body.props ?? {});
    }
    return { code: 0, msg: 'ok', data: { accepted: 1 } };
  }
}
