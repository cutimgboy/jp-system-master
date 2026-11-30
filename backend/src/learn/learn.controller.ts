import { Controller, Get, Post, Put, Delete, Param, Body, BadRequestException, NotFoundException, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { LearnCategoryEntity } from './entities/learn-category.entity';
import { LearnArticleEntity } from './entities/learn-article.entity';

/** 学习内容支持的官网 locale（与官网 src/i18n/routing.ts 18 键一致；admin 语言 pill 编辑器同源） */
const WEBSITE_LOCALES = ['en', 'zh-Hans', 'zh-Hant', 'vi', 'th', 'id', 'ms', 'fil', 'ko', 'es', 'ar', 'pt', 'tr', 'ru', 'hi', 'ja', 'bn', 'ur'];

function formatDateTime(value?: Date | string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 解析非负整数（展示顺序），非法时回退默认值 */
function parseOrder(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 ? num : fallback;
}

/**
 * 解析多语言 JSON 列（官网 locale 键→文案）：
 * - 仅接受 WEBSITE_LOCALES 内的键与字符串值（trim 后去空）
 * - 逐语言长度截断，防止超长脏数据入库
 */
function parseI18n(value: unknown, maxLen: number): Record<string, string> {
  const result: Record<string, string> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      if (!WEBSITE_LOCALES.includes(key)) continue;
      if (typeof raw !== 'string' || !raw.trim()) continue;
      result[key] = raw.trim().slice(0, maxLen);
    }
  }
  return result;
}

/** 英文文案必填校验（CFG-029）：解析后的 i18n 必须包含非空 en，缺失时拒绝保存 */
function requireEn(value: Record<string, string>, label: string): void {
  if (!value['en'] || !value['en'].trim()) {
    throw new BadRequestException(`${label}必须填写英文（en）内容`);
  }
}

/** 分类/标识 slug 格式（小写字母数字与短横线） */
const KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 后台管理端：前端数据配置-学习中心-分类配置
 * 对应 admin/src/pages/frontend-config/LearnCenterConfig.tsx（分类区块）：
 * - GET    /admin/frontend-config/learn/categories           列表（按 displayOrder 升序）
 * - POST   /admin/frontend-config/learn/categories           新增分类
 * - PUT    /admin/frontend-config/learn/categories/:id       更新（全量编辑 / 排序 / 上下线）
 * - DELETE /admin/frontend-config/learn/categories/:id       删除分类（有关联文章时禁止）
 * - PUT    /admin/frontend-config/learn/categories/sort-order 批量排序
 */
@Controller('admin/frontend-config/learn/categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminLearnCategoryController {
  constructor(
    @InjectRepository(LearnCategoryEntity)
    private readonly categoryRepository: Repository<LearnCategoryEntity>,
    @InjectRepository(LearnArticleEntity)
    private readonly articleRepository: Repository<LearnArticleEntity>,
  ) {}

  @Get()
  async list() {
    const rows = await this.categoryRepository.find({ order: { displayOrder: 'ASC', id: 'ASC' } });
    return { code: 0, msg: '请求成功', data: rows.map((row) => this.mapDto(row)) };
  }

  /** 新增分类；body: { categoryKey, emoji?, nameI18n?, displayOrder?, enabled? } */
  @Post()
  async create(@Body() body: Record<string, unknown>) {
    const categoryKey = typeof body['categoryKey'] === 'string' ? body['categoryKey'].trim() : '';
    if (!KEY_PATTERN.test(categoryKey) || categoryKey.length > 32) {
      throw new BadRequestException('分类标识需为小写字母/数字/短横线（如 basics、risk-management）');
    }
    const exists = await this.categoryRepository.findOne({ where: { categoryKey } });
    if (exists) {
      throw new BadRequestException(`分类标识「${categoryKey}」已存在`);
    }
    const nameI18n = parseI18n(body['nameI18n'], 64);
    requireEn(nameI18n, '分类名称');
    const entity = this.categoryRepository.create({
      categoryKey,
      emoji: typeof body['emoji'] === 'string' ? body['emoji'].trim().slice(0, 16) : '',
      nameI18n,
      displayOrder: parseOrder(body['displayOrder'], 0),
      enabled: body['enabled'] === false ? 0 : 1,
    });
    const saved = await this.categoryRepository.save(entity);
    return { code: 0, msg: '新增成功', data: this.mapDto(saved) };
  }

  /** 批量排序；body: { items: [{ id, displayOrder }] }（声明在 :id 之前，避免被通配路由捕获） */
  @Put('sort-order')
  async sortOrder(@Body() body: Record<string, unknown>) {
    const items = Array.isArray(body['items']) ? (body['items'] as Array<Record<string, unknown>>) : [];
    const ids = items.map((item) => Number(item?.id)).filter((num) => Number.isInteger(num) && num > 0);
    if (!ids.length) {
      throw new BadRequestException('排序数据不合法');
    }
    const rows = await this.categoryRepository.find({ where: { id: In(ids) } });
    for (const row of rows) {
      const target = items.find((item) => Number(item?.id) === row.id);
      const order = parseOrder(target?.displayOrder, row.displayOrder);
      if (order !== row.displayOrder) {
        row.displayOrder = order;
        await this.categoryRepository.save(row);
      }
    }
    return { code: 0, msg: '排序已更新', data: null };
  }

  /** 更新分类（编辑 / 排序 / 上下线共用，仅更新传入字段） */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.categoryRepository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('分类不存在');
    }
    if (body['categoryKey'] !== undefined) {
      const categoryKey = typeof body['categoryKey'] === 'string' ? body['categoryKey'].trim() : '';
      if (!KEY_PATTERN.test(categoryKey) || categoryKey.length > 32) {
        throw new BadRequestException('分类标识需为小写字母/数字/短横线');
      }
      if (categoryKey !== entity.categoryKey) {
        const exists = await this.categoryRepository.findOne({ where: { categoryKey } });
        if (exists) {
          throw new BadRequestException(`分类标识「${categoryKey}」已存在`);
        }
        // 分类标识变更需同步关联文章（文章按 categoryKey 关联），先取旧 key 再更新
        const oldKey = entity.categoryKey;
        entity.categoryKey = categoryKey;
        await this.articleRepository.update({ categoryKey: oldKey }, { categoryKey });
      }
    }
    if (body['emoji'] !== undefined) entity.emoji = typeof body['emoji'] === 'string' ? body['emoji'].trim().slice(0, 16) : '';
    if (body['nameI18n'] !== undefined) {
      const nameI18n = parseI18n(body['nameI18n'], 64);
      requireEn(nameI18n, '分类名称');
      entity.nameI18n = nameI18n;
    }
    if (body['displayOrder'] !== undefined) {
      if (!Number.isInteger(Number(body['displayOrder'])) || Number(body['displayOrder']) < 0) {
        throw new BadRequestException('展示顺序须为非负整数');
      }
      entity.displayOrder = Number(body['displayOrder']);
    }
    if (body['enabled'] !== undefined) {
      if (typeof body['enabled'] !== 'boolean') {
        throw new BadRequestException('上下线状态须为布尔值');
      }
      entity.enabled = body['enabled'] ? 1 : 0;
    }
    const saved = await this.categoryRepository.save(entity);
    return { code: 0, msg: '保存成功', data: this.mapDto(saved) };
  }

  /** 删除分类（存在关联文章时禁止，需先迁移/删除文章） */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.categoryRepository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('分类不存在');
    }
    const articleCount = await this.articleRepository.count({ where: { categoryKey: entity.categoryKey } });
    if (articleCount > 0) {
      throw new BadRequestException(`该分类下仍有 ${articleCount} 篇文章，请先迁移或删除文章`);
    }
    await this.categoryRepository.remove(entity);
    return { code: 0, msg: '删除成功', data: null };
  }

  /** 实体 → admin DTO（多语言原样返回，不做回退合并，编辑器需看到真实配置状态） */
  private mapDto(row: LearnCategoryEntity) {
    return {
      id: row.id,
      categoryKey: row.categoryKey,
      emoji: row.emoji,
      nameI18n: row.nameI18n ?? {},
      displayOrder: row.displayOrder,
      enabled: row.enabled === 1,
      createdTime: formatDateTime(row.createdAt),
    };
  }
}

/**
 * 后台管理端：前端数据配置-学习中心-文章配置
 * 对应 admin/src/pages/frontend-config/LearnCenterConfig.tsx（文章区块）：
 * - GET    /admin/frontend-config/learn/articles           列表（按 displayOrder 升序）
 * - POST   /admin/frontend-config/learn/articles           新增文章
 * - PUT    /admin/frontend-config/learn/articles/:id       更新（全量编辑 / 排序 / 上下线）
 * - DELETE /admin/frontend-config/learn/articles/:id       删除文章
 * - PUT    /admin/frontend-config/learn/articles/sort-order 批量排序
 */
@Controller('admin/frontend-config/learn/articles')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminLearnArticleController {
  constructor(
    @InjectRepository(LearnArticleEntity)
    private readonly articleRepository: Repository<LearnArticleEntity>,
    @InjectRepository(LearnCategoryEntity)
    private readonly categoryRepository: Repository<LearnCategoryEntity>,
  ) {}

  @Get()
  async list() {
    const rows = await this.articleRepository.find({ order: { displayOrder: 'ASC', id: 'ASC' } });
    return { code: 0, msg: '请求成功', data: rows.map((row) => this.mapDto(row)) };
  }

  /** 新增文章；body: { slug, categoryKey, readTime?, titleI18n?, descI18n?, contentI18n?, seoTitleI18n?, seoDescriptionI18n?, seoKeywordsI18n?, displayOrder?, enabled? } */
  @Post()
  async create(@Body() body: Record<string, unknown>) {
    const entity = this.articleRepository.create(await this.buildPayload(body, null));
    const saved = await this.articleRepository.save(entity);
    return { code: 0, msg: '新增成功', data: this.mapDto(saved) };
  }

  /** 批量排序；body: { items: [{ id, displayOrder }] }（声明在 :id 之前，避免被通配路由捕获） */
  @Put('sort-order')
  async sortOrder(@Body() body: Record<string, unknown>) {
    const items = Array.isArray(body['items']) ? (body['items'] as Array<Record<string, unknown>>) : [];
    const ids = items.map((item) => Number(item?.id)).filter((num) => Number.isInteger(num) && num > 0);
    if (!ids.length) {
      throw new BadRequestException('排序数据不合法');
    }
    const rows = await this.articleRepository.find({ where: { id: In(ids) } });
    for (const row of rows) {
      const target = items.find((item) => Number(item?.id) === row.id);
      const order = parseOrder(target?.displayOrder, row.displayOrder);
      if (order !== row.displayOrder) {
        row.displayOrder = order;
        await this.articleRepository.save(row);
      }
    }
    return { code: 0, msg: '排序已更新', data: null };
  }

  /** 更新文章（编辑 / 排序 / 上下线共用，仅更新传入字段） */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.articleRepository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('文章不存在');
    }
    const payload = await this.buildPayload(body, entity);
    Object.assign(entity, payload);
    if (body['enabled'] !== undefined) {
      if (typeof body['enabled'] !== 'boolean') {
        throw new BadRequestException('上下线状态须为布尔值');
      }
      entity.enabled = body['enabled'] ? 1 : 0;
    }
    if (body['displayOrder'] !== undefined) {
      if (!Number.isInteger(Number(body['displayOrder'])) || Number(body['displayOrder']) < 0) {
        throw new BadRequestException('展示顺序须为非负整数');
      }
      entity.displayOrder = Number(body['displayOrder']);
    }
    const saved = await this.articleRepository.save(entity);
    return { code: 0, msg: '保存成功', data: this.mapDto(saved) };
  }

  /** 删除文章 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.articleRepository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('文章不存在');
    }
    await this.articleRepository.remove(entity);
    return { code: 0, msg: '删除成功', data: null };
  }

  /**
   * 请求体 → 实体字段（create 全量 / update 局部）：
   * - slug 唯一、格式校验；categoryKey 必须存在于分类表；多语言字段逐语言校验截断
   */
  private async buildPayload(body: Record<string, unknown>, entity: LearnArticleEntity | null) {
    const payload: Partial<LearnArticleEntity> = {};
    if (entity === null || body['slug'] !== undefined) {
      const slug = typeof body['slug'] === 'string' ? body['slug'].trim() : '';
      if (!KEY_PATTERN.test(slug) || slug.length > 64) {
        throw new BadRequestException('文章 slug 需为小写字母/数字/短横线（如 basics-1、risk-management）');
      }
      const exists = await this.articleRepository.findOne({ where: { slug } });
      if (exists && exists.id !== entity?.id) {
        throw new BadRequestException(`文章 slug「${slug}」已存在（决定官网 URL /learn/${slug}，需全局唯一）`);
      }
      payload.slug = slug;
    }
    if (entity === null || body['categoryKey'] !== undefined) {
      const categoryKey = typeof body['categoryKey'] === 'string' ? body['categoryKey'].trim() : '';
      const category = await this.categoryRepository.findOne({ where: { categoryKey } });
      if (!category) {
        throw new BadRequestException(`所属分类「${categoryKey}」不存在，请先在分类配置中创建`);
      }
      payload.categoryKey = categoryKey;
    }
    if (body['readTime'] !== undefined) {
      payload.readTime = typeof body['readTime'] === 'string' && body['readTime'].trim() ? body['readTime'].trim().slice(0, 16) : '5 min';
    }
    if (body['titleI18n'] !== undefined) {
      const titleI18n = parseI18n(body['titleI18n'], 200);
      requireEn(titleI18n, '文章标题');
      payload.titleI18n = titleI18n;
    }
    if (body['descI18n'] !== undefined) payload.descI18n = parseI18n(body['descI18n'], 500);
    if (body['contentI18n'] !== undefined) payload.contentI18n = parseI18n(body['contentI18n'], 50000);
    if (body['seoTitleI18n'] !== undefined) payload.seoTitleI18n = parseI18n(body['seoTitleI18n'], 200);
    if (body['seoDescriptionI18n'] !== undefined) payload.seoDescriptionI18n = parseI18n(body['seoDescriptionI18n'], 500);
    if (body['seoKeywordsI18n'] !== undefined) payload.seoKeywordsI18n = parseI18n(body['seoKeywordsI18n'], 500);
    if (entity === null) {
      payload.displayOrder = parseOrder(body['displayOrder'], 0);
      payload.enabled = body['enabled'] === false ? 0 : 1;
      payload.publishedAt = new Date();
    }
    return payload;
  }

  /** 实体 → admin DTO（多语言原样返回 + 各字段已配语言数，便于后台核对完整度） */
  private mapDto(row: LearnArticleEntity) {
    return {
      id: row.id,
      slug: row.slug,
      categoryKey: row.categoryKey,
      readTime: row.readTime,
      titleI18n: row.titleI18n ?? {},
      descI18n: row.descI18n ?? {},
      contentI18n: row.contentI18n ?? {},
      seoTitleI18n: row.seoTitleI18n ?? {},
      seoDescriptionI18n: row.seoDescriptionI18n ?? {},
      seoKeywordsI18n: row.seoKeywordsI18n ?? {},
      displayOrder: row.displayOrder,
      enabled: row.enabled === 1,
      publishedTime: formatDateTime(row.publishedAt),
      createdTime: formatDateTime(row.createdAt),
      updatedTime: formatDateTime(row.updatedAt),
    };
  }
}

/**
 * 官网端公开只读接口：学习中心数据（官网 /learn 列表页与详情页）
 * - GET /api/frontend-config/learn/categories      启用中的分类（筛选条）
 * - GET /api/frontend-config/learn/articles        启用中的文章列表（含正文与 SEO 字段）
 * - GET /api/frontend-config/learn/articles/:slug  按 slug 取单篇（详情页）
 * 无需登录；SEO 字段做回退合并（seoTitle 缺语言→正文标题、seoDescription 缺语言→简介、keywords 缺语言→en），
 * 官网直接按 locale 取键渲染，无需二次兜底。
 */
@Controller('api/frontend-config/learn')
export class PublicLearnController {
  constructor(
    @InjectRepository(LearnCategoryEntity)
    private readonly categoryRepository: Repository<LearnCategoryEntity>,
    @InjectRepository(LearnArticleEntity)
    private readonly articleRepository: Repository<LearnArticleEntity>,
  ) {}

  @Get('categories')
  async listCategories() {
    const rows = await this.categoryRepository.find({
      where: { enabled: 1 },
      order: { displayOrder: 'ASC', id: 'ASC' },
    });
    return {
      code: 0,
      msg: '请求成功',
      data: rows.map((row) => ({
        id: row.id,
        categoryKey: row.categoryKey,
        emoji: row.emoji,
        nameI18n: row.nameI18n ?? {},
        displayOrder: row.displayOrder,
      })),
    };
  }

  @Get('articles')
  async listArticles() {
    const rows = await this.articleRepository.find({
      where: { enabled: 1 },
      order: { displayOrder: 'ASC', id: 'ASC' },
    });
    return { code: 0, msg: '请求成功', data: rows.map((row) => this.mapPublicDto(row)) };
  }

  @Get('articles/:slug')
  async getArticle(@Param('slug') slug: string) {
    const row = await this.articleRepository.findOne({ where: { slug, enabled: 1 } });
    if (!row) {
      throw new NotFoundException('文章不存在或已下线');
    }
    return { code: 0, msg: '请求成功', data: this.mapPublicDto(row) };
  }

  /** 实体 → 官网 DTO：SEO 字段按语言回退合并（seoTitle←title、seoDescription←desc、seoKeywords←en） */
  private mapPublicDto(row: LearnArticleEntity) {
    const titleI18n = row.titleI18n ?? {};
    const descI18n = row.descI18n ?? {};
    const seoTitle = { ...titleI18n };
    for (const [key, value] of Object.entries(row.seoTitleI18n ?? {})) {
      if (value.trim()) seoTitle[key] = value;
    }
    const seoDescription = { ...descI18n };
    for (const [key, value] of Object.entries(row.seoDescriptionI18n ?? {})) {
      if (value.trim()) seoDescription[key] = value;
    }
    const seoKeywords = { ...(row.seoKeywordsI18n ?? {}) };
    for (const locale of WEBSITE_LOCALES) {
      if (!seoKeywords[locale]?.trim()) seoKeywords[locale] = seoKeywords['en'] ?? '';
    }
    return {
      id: row.id,
      slug: row.slug,
      categoryKey: row.categoryKey,
      readTime: row.readTime,
      titleI18n,
      descI18n,
      contentI18n: row.contentI18n ?? {},
      seoTitleI18n: seoTitle,
      seoDescriptionI18n: seoDescription,
      seoKeywordsI18n: seoKeywords,
      displayOrder: row.displayOrder,
      publishedTime: formatDateTime(row.publishedAt),
    };
  }
}
