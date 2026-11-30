import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LearnCategoryEntity } from './entities/learn-category.entity';
import { LearnArticleEntity } from './entities/learn-article.entity';
import { LEARN_SEED_CATEGORIES } from './seed/learn-categories';
import { LEARN_SEED_ARTICLES } from './seed/articles';

/**
 * 学习中心种子数据服务：首次启动（learn_categories/learn_articles 表为空）时
 * 将官网 /learn 学习页的初始内容（18 个分类文章 × 18 locale 全量文案）回填数据库。
 * 仅表空时执行，重复重启幂等；回填后学习内容以数据库为准（后台学习中心可改），
 * 官网读取走公开接口，i18n 静态文案仅作为接口不可用时的兜底。
 */
@Injectable()
export class LearnSeedService implements OnModuleInit {
  private readonly logger = new Logger(LearnSeedService.name);

  constructor(
    @InjectRepository(LearnCategoryEntity)
    private readonly categoryRepository: Repository<LearnCategoryEntity>,
    @InjectRepository(LearnArticleEntity)
    private readonly articleRepository: Repository<LearnArticleEntity>,
  ) {}

  async onModuleInit() {
    try {
      await this.seedIfEmpty();
    } catch (error) {
      // 种子回填失败不阻断启动（表结构已由迁移创建，后台可手动补数据）
      this.logger.error('学习中心种子数据回填失败', error);
    }
  }

  private async seedIfEmpty() {
    const [categoryCount, articleCount] = await Promise.all([
      this.categoryRepository.count(),
      this.articleRepository.count(),
    ]);
    if (categoryCount > 0 || articleCount > 0) {
      this.logger.log(`学习中心已有数据（分类 ${categoryCount} 条 / 文章 ${articleCount} 篇），跳过种子回填`);
      return;
    }

    const now = new Date();
    const categories = this.categoryRepository.create(
      LEARN_SEED_CATEGORIES.map((seed) => ({
        categoryKey: seed.categoryKey,
        emoji: seed.emoji,
        nameI18n: seed.nameI18n,
        displayOrder: seed.displayOrder,
        enabled: 1,
      })),
    );
    await this.categoryRepository.save(categories);

    const articles = this.articleRepository.create(
      LEARN_SEED_ARTICLES.map((seed, index) => ({
        slug: seed.slug,
        categoryKey: seed.categoryKey,
        readTime: seed.readTime,
        titleI18n: seed.titleI18n,
        descI18n: seed.descI18n,
        contentI18n: seed.contentI18n,
        seoTitleI18n: seed.seoTitleI18n,
        seoDescriptionI18n: seed.seoDescriptionI18n,
        seoKeywordsI18n: seed.seoKeywordsI18n,
        displayOrder: index + 1,
        enabled: 1,
        publishedAt: now,
      })),
    );
    await this.articleRepository.save(articles);

    this.logger.log(`学习中心种子回填完成：分类 ${categories.length} 条，文章 ${articles.length} 篇（18 locale 全量）`);
  }
}
