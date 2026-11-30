import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../user/decorators/current-user.decorator';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { CustomerServiceChatService } from './customer-service.service';

/**
 * APP 用户端：专属客服聊天
 * GET  api/service/chat/info      客服信息（名称/头像/招呼语/问题引导，按用户开户国家配置）
 * GET  api/service/chat/messages  聊天记录（?afterId= 增量拉取，前端 5s 轮询）
 * POST api/service/chat/send      发送消息（text/image）
 */
@ApiTags('专属客服')
@ApiBearerAuth()
@Controller('api/service/chat')
@UseGuards(JwtAuthGuard)
export class ServiceChatController {
  constructor(private readonly service: CustomerServiceChatService) {}

  @Get('info')
  async info(@CurrentUser() user, @Query('lang') lang?: string) {
    // lang = 用户当前 APP 语言：招呼语按语言选取（中文/英文，未配置英文时内置英文兜底）
    const data = await this.service.getAgentInfo(user.id, lang);
    return { data, code: 0, msg: '获取成功' };
  }

  @Get('messages')
  async messages(@CurrentUser() user, @Query('afterId') afterId?: string) {
    const data = await this.service.getMessages(user.id, Number(afterId) || 0);
    // 用户拉取聊天记录即视为已读，清除 APP 入口红点
    if (data.some((msg) => msg.sender === 'agent')) {
      await this.service.markReadByUser(user.id);
    }
    return { data, code: 0, msg: '获取成功' };
  }

  @Get('unread')
  async unread(@CurrentUser() user) {
    const unread = await this.service.getUnreadCount(user.id);
    return { data: { unread }, code: 0, msg: '获取成功' };
  }

  @Post('send')
  async send(
    @CurrentUser() user,
    @Body() body: { msgType?: 'text' | 'image'; content?: string; imageUrl?: string },
  ) {
    const msgType = body?.msgType === 'image' ? 'image' : 'text';
    const created = await this.service.sendUserMessage(user.id, msgType, body?.content || '', body?.imageUrl);
    return { data: created, code: 0, msg: '发送成功' };
  }
}

/**
 * 管理后台：客服工作台聊天（后台管理系统客服聊天页数据接口）
 * GET   api/admin/service/chat/conversations                会话列表（分页 page/pageSize，keyword 搜手机号/昵称/用户ID，status 筛选，sortByUnread 排序；返回 { list, total, page, pageSize }）
 * GET   api/admin/service/chat/messages                    指定用户聊天记录（?userId=&afterId= 增量）
 * GET   api/admin/service/chat/user                        用户简要信息（资产/国家/订单/流水/实名等侧栏展示）
 * POST  api/admin/service/chat/reply                       客服回复（text/image）
 * POST  api/admin/service/chat/read                        标记会话已读
 * PUT   api/admin/service/chat/conversation/:userId/status 设置会话状态（active/resolved）
 * GET   api/admin/service/chat/quick-replies               快捷回复短语列表
 * POST  api/admin/service/chat/quick-replies               新建快捷回复短语
 * PUT   api/admin/service/chat/quick-replies/:id           更新快捷回复短语
 * DELETE api/admin/service/chat/quick-replies/:id          删除快捷回复短语（物理删除）
 */
@ApiTags('客服工作台')
@ApiBearerAuth()
@Controller('api/admin/service/chat')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminServiceChatController {
  constructor(private readonly service: CustomerServiceChatService) {}

  @Get('conversations')
  async conversations(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('status') status?: string,
    @Query('sortByUnread') sortByUnread?: string,
  ) {
    const data = await this.service.listConversations({
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 30,
      keyword,
      status,
      sortByUnread: sortByUnread === '1' || sortByUnread === 'true',
    });
    return { data, code: 0, msg: '获取成功' };
  }

  @Get('messages')
  async messages(@Query('userId') userId: string, @Query('afterId') afterId?: string) {
    const data = await this.service.getMessagesForAdmin(Number(userId) || 0, Number(afterId) || 0);
    return { data, code: 0, msg: '获取成功' };
  }

  @Get('user')
  async userBrief(@Query('userId') userId: string) {
    const data = await this.service.getUserBrief(Number(userId) || 0);
    return { data, code: 0, msg: '获取成功' };
  }

  @Post('reply')
  async reply(
    @Body() body: { userId?: number; msgType?: 'text' | 'image'; content?: string; imageUrl?: string },
  ) {
    const msgType = body?.msgType === 'image' ? 'image' : 'text';
    const created = await this.service.sendAgentMessage(Number(body?.userId) || 0, msgType, body?.content || '', body?.imageUrl);
    return { data: created, code: 0, msg: '回复成功' };
  }

  @Post('read')
  async read(@Body() body: { userId?: number }) {
    await this.service.markReadByAgent(Number(body?.userId) || 0);
    return { data: null, code: 0, msg: '已标记已读' };
  }

  @Put('conversation/:userId/status')
  async setConversationStatus(
    @Param('userId') userId: string,
    @Body() body: { status?: string },
  ) {
    const status = body?.status === 'resolved' ? 'resolved' : body?.status === 'active' ? 'active' : null;
    if (!status) {
      throw new BadRequestException('status 取值无效，仅支持 active/resolved');
    }
    await this.service.setConversationStatus(Number(userId) || 0, status);
    return { data: null, code: 0, msg: '设置成功' };
  }

  @Get('quick-replies')
  async quickReplies() {
    const data = await this.service.listQuickReplies();
    return { data, code: 0, msg: '获取成功' };
  }

  @Post('quick-replies')
  async createQuickReply(@Body() body: { title?: string; content?: string }) {
    const data = await this.service.createQuickReply(body?.title || '', body?.content || '');
    return { data, code: 0, msg: '创建成功' };
  }

  @Put('quick-replies/:id')
  async updateQuickReply(
    @Param('id') id: string,
    @Body() body: { title?: string; content?: string; enabled?: number },
  ) {
    await this.service.updateQuickReply(Number(id) || 0, body || {});
    return { data: null, code: 0, msg: '更新成功' };
  }

  @Delete('quick-replies/:id')
  async deleteQuickReply(@Param('id') id: string) {
    await this.service.deleteQuickReply(Number(id) || 0);
    return { data: null, code: 0, msg: '删除成功' };
  }
}
