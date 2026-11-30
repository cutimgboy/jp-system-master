import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminLearnCategoryController, AdminLearnArticleController, PublicLearnController } from './learn.controller';
import { LearnSeedService } from './learn-seed.service';
import { LearnCategoryEntity } from './entities/learn-category.entity';
import { LearnArticleEntity } from './entities/learn-article.entity';

/**
 * 学习中心模块：官网 /learn 学习页内容配置
 * - 后台 CRUD：/admin/frontend-config/learn/categories、/admin/frontend-config/learn/articles（前端数据配置-学习中心）
 * - 官网公开只读：/api/frontend-config/learn/categories、/api/frontend-config/learn/articles(/:slug)
 * - 首次启动种子回填：官网 i18n 18 篇文章 × 18 locale 全量迁入（仅表空时执行）
 */
@Module({
  imports: [TypeOrmModule.forFeature([LearnCategoryEntity, LearnArticleEntity])],
  controllers: [AdminLearnCategoryController, AdminLearnArticleController, PublicLearnController],
  providers: [LearnSeedService],
})
export class LearnModule {}
