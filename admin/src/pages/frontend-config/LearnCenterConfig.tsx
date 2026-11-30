import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  Pagination,
  StatCard,
  StatusBadge,
  fieldClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage } from '../../utils/api';
import {
  LEARN_I18N_LANGS,
  mockLearnArticles,
  mockLearnCategories,
  type LearnCenterArticle,
  type LearnCenterCategory,
} from '../../mock/learnCenter';

const ARTICLES_API = '/admin/frontend-config/learn/articles';
const CATEGORIES_API = '/admin/frontend-config/learn/categories';

/** 文章 slug / 分类标识格式（与 backend 校验一致：小写字母数字短横线） */
const KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** 语言 pill 已配置判定：该语言 6 个内容字段任一非空 */
const langHasContent = (form: ArticleForm, lang: string) =>
  !!((form.titleI18n[lang] ?? '').trim()
    || (form.descI18n[lang] ?? '').trim()
    || (form.contentI18n[lang] ?? '').trim()
    || (form.seoTitleI18n[lang] ?? '').trim()
    || (form.seoDescriptionI18n[lang] ?? '').trim()
    || (form.seoKeywordsI18n[lang] ?? '').trim());

interface ArticleForm {
  slug: string;
  categoryKey: string;
  readTime: string;
  displayOrder: string;
  enabled: boolean;
  titleI18n: Record<string, string>;
  descI18n: Record<string, string>;
  contentI18n: Record<string, string>;
  seoTitleI18n: Record<string, string>;
  seoDescriptionI18n: Record<string, string>;
  seoKeywordsI18n: Record<string, string>;
}

interface CategoryForm {
  categoryKey: string;
  emoji: string;
  displayOrder: string;
  enabled: boolean;
  nameI18n: Record<string, string>;
}

const emptyI18n = () => Object.fromEntries(LEARN_I18N_LANGS.map((lang) => [lang.key, '']));

const emptyArticleForm = (): ArticleForm => ({
  slug: '',
  categoryKey: '',
  readTime: '5 min',
  displayOrder: '1',
  enabled: true,
  titleI18n: emptyI18n(),
  descI18n: emptyI18n(),
  contentI18n: emptyI18n(),
  seoTitleI18n: emptyI18n(),
  seoDescriptionI18n: emptyI18n(),
  seoKeywordsI18n: emptyI18n(),
});

const emptyCategoryForm = (): CategoryForm => ({
  categoryKey: '',
  emoji: '📄',
  displayOrder: '100',
  enabled: true,
  nameI18n: emptyI18n(),
});

/** 弹窗分区标题 */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-700">
      <span className="h-3 w-0.5 rounded bg-blue-500" />
      {children}
    </h4>
  );
}

/** 从多语言映射取展示文案：优先中文（后台运营语言），回退 en / 首个非空语言 */
const displayText = (i18n: Record<string, string>) =>
  (i18n['zh-Hans'] ?? i18n['en'] ?? Object.values(i18n).find((value) => value?.trim()) ?? '').trim();

/**
 * 前端数据配置-学习中心：
 * 官网 /learn 学习页（列表 + 详情）的内容配置入口，也是该页 SEO 引流的核心运营位。
 * - 文章管理：标题/简介/正文/SEO 标题/SEO 描述/SEO 关键词 18 语种编辑，slug 决定官网 URL（/learn/{slug}）
 * - 分类管理：分类标识/图标/多语言名称，官网分类筛选条按展示顺序渲染
 * - SEO 字段留空时官网自动回退（SEO 标题←标题、SEO 描述←简介、关键词←en），建议优先维护 en 与 zh-Hans
 */
export function LearnCenterConfig() {
  const [tab, setTab] = useState<'articles' | 'categories'>('articles');

  // ===== 文章 =====
  const [articles, setArticles] = useState<LearnCenterArticle[]>([]);
  const [categories, setCategories] = useState<LearnCenterCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [articleTarget, setArticleTarget] = useState<LearnCenterArticle | 'new' | null>(null);
  const [articleForm, setArticleForm] = useState<ArticleForm>(emptyArticleForm());
  const [articleLang, setArticleLang] = useState('en');
  const [articleError, setArticleError] = useState('');
  const [offlineTarget, setOfflineTarget] = useState<LearnCenterArticle | null>(null);
  const [deleteArticleTarget, setDeleteArticleTarget] = useState<LearnCenterArticle | null>(null);

  // ===== 分类 =====
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [categoryKeyword, setCategoryKeyword] = useState('');
  const [categoryTarget, setCategoryTarget] = useState<LearnCenterCategory | 'new' | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(emptyCategoryForm());
  const [categoryLang, setCategoryLang] = useState('en');
  const [categoryError, setCategoryError] = useState('');
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<LearnCenterCategory | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchArticles();
    void fetchCategories();
  }, []);

  /** 文章列表：接口优先，失败回退演示数据 */
  const fetchArticles = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiClient.get(ARTICLES_API);
      const payload = extractData<LearnCenterArticle[]>(response);
      setArticles(Array.isArray(payload) ? payload : mockLearnArticles);
    } catch {
      setArticles(mockLearnArticles);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  /** 分类列表：接口优先，失败回退演示数据 */
  const fetchCategories = async (silent = false) => {
    if (!silent) setCategoryLoading(true);
    try {
      const response = await apiClient.get(CATEGORIES_API);
      const payload = extractData<LearnCenterCategory[]>(response);
      setCategories(Array.isArray(payload) && payload.length ? payload : mockLearnCategories);
    } catch {
      setCategories(mockLearnCategories);
    } finally {
      if (!silent) setCategoryLoading(false);
    }
  };

  const sortedArticles = useMemo(
    () => [...articles].sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id),
    [articles],
  );
  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id),
    [categories],
  );
  const categoryName = (key: string) => {
    const target = categories.find((item) => item.categoryKey === key);
    return target ? `${target.emoji} ${displayText(target.nameI18n) || key}` : key;
  };

  const stats = useMemo(
    () => ({
      total: articles.length,
      online: articles.filter((item) => item.enabled).length,
      offline: articles.filter((item) => !item.enabled).length,
      categories: categories.length,
    }),
    [articles, categories],
  );

  const filteredArticles = useMemo(
    () =>
      sortedArticles.filter((item) => {
        if (categoryFilter !== 'all' && item.categoryKey !== categoryFilter) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return (
          item.slug.toLowerCase().includes(text)
          || displayText(item.titleI18n).toLowerCase().includes(text)
        );
      }),
    [sortedArticles, categoryFilter, keyword],
  );

  const totalPages = Math.max(1, Math.ceil(filteredArticles.length / pageSize));
  const pagedArticles = useMemo(
    () => filteredArticles.slice((page - 1) * pageSize, page * pageSize),
    [filteredArticles, page, pageSize],
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  /** 已配语言数（SEO 完整度按 SEO 标题口径统计） */
  const seoCount = (item: LearnCenterArticle) =>
    Object.values(item.seoTitleI18n ?? {}).filter((value) => value?.trim()).length;

  // ===== 文章弹窗 =====
  const openArticleForm = (target: LearnCenterArticle | 'new') => {
    setArticleError('');
    if (target === 'new') {
      setArticleForm({
        ...emptyArticleForm(),
        displayOrder: String(Math.max(0, ...articles.map((item) => item.displayOrder)) + 1),
        categoryKey: categories[0]?.categoryKey ?? '',
      });
    } else {
      setArticleForm({
        slug: target.slug,
        categoryKey: target.categoryKey,
        readTime: target.readTime,
        displayOrder: String(target.displayOrder),
        enabled: target.enabled,
        titleI18n: { ...emptyI18n(), ...target.titleI18n },
        descI18n: { ...emptyI18n(), ...target.descI18n },
        contentI18n: { ...emptyI18n(), ...target.contentI18n },
        seoTitleI18n: { ...emptyI18n(), ...target.seoTitleI18n },
        seoDescriptionI18n: { ...emptyI18n(), ...target.seoDescriptionI18n },
        seoKeywordsI18n: { ...emptyI18n(), ...target.seoKeywordsI18n },
      });
    }
    setArticleTarget(target);
  };

  /** 清理多语言草稿：仅保留非空语言键 */
  const compactI18n = (source: Record<string, string>) =>
    Object.fromEntries(Object.entries(source).filter(([, value]) => value.trim()).map(([key, value]) => [key, value.trim()]));

  /** 保存文章（新增 POST / 编辑 PUT），成功后刷新列表 */
  const saveArticle = async () => {
    const slug = articleForm.slug.trim();
    if (!KEY_PATTERN.test(slug) || slug.length > 64) {
      setArticleError('文章 slug 需为小写字母/数字/短横线（如 basics-1），决定官网 URL /learn/{slug}');
      return;
    }
    if (!articleForm.categoryKey) {
      setArticleError('请选择所属分类');
      return;
    }
    const titleI18n = compactI18n(articleForm.titleI18n);
    const descI18n = compactI18n(articleForm.descI18n);
    const contentI18n = compactI18n(articleForm.contentI18n);
    if (!Object.keys(titleI18n).length) {
      setArticleError('至少为一个语言填写文章标题');
      return;
    }
    if (!Object.keys(descI18n).length) {
      setArticleError('至少为一个语言填写文章简介');
      return;
    }
    if (!Object.keys(contentI18n).length) {
      setArticleError('至少为一个语言填写文章正文（段落间空一行，官网按双换行分段渲染）');
      return;
    }
    const displayOrder = Number(articleForm.displayOrder);
    if (!Number.isInteger(displayOrder) || displayOrder < 0) {
      setArticleError('展示顺序须为非负整数');
      return;
    }
    const payload = {
      slug,
      categoryKey: articleForm.categoryKey,
      readTime: articleForm.readTime.trim() || '5 min',
      displayOrder,
      enabled: articleForm.enabled,
      titleI18n,
      descI18n,
      contentI18n,
      seoTitleI18n: compactI18n(articleForm.seoTitleI18n),
      seoDescriptionI18n: compactI18n(articleForm.seoDescriptionI18n),
      seoKeywordsI18n: compactI18n(articleForm.seoKeywordsI18n),
    };
    const isEdit = articleTarget !== 'new' && articleTarget !== null;
    try {
      await apiClient.request({
        method: isEdit ? 'put' : 'post',
        url: isEdit ? `${ARTICLES_API}/${(articleTarget as LearnCenterArticle).id}` : ARTICLES_API,
        data: payload,
      });
    } catch (error) {
      setArticleError(extractMessage(error, '保存失败，请重试'));
      return;
    }
    setToast({
      message: `文章「${slug}」已${isEdit ? '更新' : '新增'}${articleForm.enabled ? '，官网学习页将同步展示' : '（当前为下线状态，官网不展示）'}`,
      type: 'success',
    });
    setArticleTarget(null);
    await fetchArticles(true);
  };

  // ===== 分类弹窗 =====
  const openCategoryForm = (target: LearnCenterCategory | 'new') => {
    setCategoryError('');
    if (target === 'new') {
      setCategoryForm({
        ...emptyCategoryForm(),
        displayOrder: String(Math.max(0, ...categories.map((item) => item.displayOrder)) + 10),
      });
    } else {
      setCategoryForm({
        categoryKey: target.categoryKey,
        emoji: target.emoji,
        displayOrder: String(target.displayOrder),
        enabled: target.enabled,
        nameI18n: { ...emptyI18n(), ...target.nameI18n },
      });
    }
    setCategoryTarget(target);
  };

  const saveCategory = async () => {
    const categoryKey = categoryForm.categoryKey.trim();
    if (!KEY_PATTERN.test(categoryKey) || categoryKey.length > 32) {
      setCategoryError('分类标识需为小写字母/数字/短横线（如 basics），官网据此渲染分类筛选');
      return;
    }
    const nameI18n = compactI18n(categoryForm.nameI18n);
    if (!Object.keys(nameI18n).length) {
      setCategoryError('至少为一个语言填写分类名称');
      return;
    }
    const displayOrder = Number(categoryForm.displayOrder);
    if (!Number.isInteger(displayOrder) || displayOrder < 0) {
      setCategoryError('展示顺序须为非负整数');
      return;
    }
    const payload = {
      categoryKey,
      emoji: categoryForm.emoji.trim().slice(0, 16),
      displayOrder,
      enabled: categoryForm.enabled,
      nameI18n,
    };
    const isEdit = categoryTarget !== 'new' && categoryTarget !== null;
    try {
      await apiClient.request({
        method: isEdit ? 'put' : 'post',
        url: isEdit ? `${CATEGORIES_API}/${(categoryTarget as LearnCenterCategory).id}` : CATEGORIES_API,
        data: payload,
      });
    } catch (error) {
      setCategoryError(extractMessage(error, '保存失败，请重试'));
      return;
    }
    setToast({
      message: `分类「${categoryKey}」已${isEdit ? '更新' : '新增'}${categoryForm.enabled ? '，官网分类筛选条将同步展示' : '（当前为下线状态）'}`,
      type: 'success',
    });
    setCategoryTarget(null);
    await Promise.all([fetchCategories(true), fetchArticles(true)]);
  };

  // ===== 排序 / 上下线 / 删除 =====
  const moveArticle = async (item: LearnCenterArticle, direction: -1 | 1) => {
    const index = sortedArticles.findIndex((row) => row.id === item.id);
    const target = sortedArticles[index + direction];
    if (!target) return;
    try {
      await Promise.all([
        apiClient.put(`${ARTICLES_API}/${item.id}`, { displayOrder: target.displayOrder }),
        apiClient.put(`${ARTICLES_API}/${target.id}`, { displayOrder: item.displayOrder }),
      ]);
      await fetchArticles(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '排序更新失败'), type: 'error' });
    }
  };

  const moveCategory = async (item: LearnCenterCategory, direction: -1 | 1) => {
    const index = sortedCategories.findIndex((row) => row.id === item.id);
    const target = sortedCategories[index + direction];
    if (!target) return;
    try {
      await Promise.all([
        apiClient.put(`${CATEGORIES_API}/${item.id}`, { displayOrder: target.displayOrder }),
        apiClient.put(`${CATEGORIES_API}/${target.id}`, { displayOrder: item.displayOrder }),
      ]);
      await fetchCategories(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '排序更新失败'), type: 'error' });
    }
  };

  const toggleArticle = async () => {
    if (!offlineTarget) return;
    try {
      await apiClient.put(`${ARTICLES_API}/${offlineTarget.id}`, { enabled: !offlineTarget.enabled });
      setToast({
        message: offlineTarget.enabled
          ? `「${offlineTarget.slug}」已下线，官网学习页不再展示（URL 将返回 404）`
          : `「${offlineTarget.slug}」已恢复展示`,
        type: 'success',
      });
      await fetchArticles(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '操作失败'), type: 'error' });
    }
    setOfflineTarget(null);
  };

  const removeArticle = async () => {
    if (!deleteArticleTarget) return;
    try {
      await apiClient.delete(`${ARTICLES_API}/${deleteArticleTarget.id}`);
      setToast({ message: `文章「${deleteArticleTarget.slug}」已删除，官网 URL /learn/${deleteArticleTarget.slug} 失效`, type: 'success' });
      await fetchArticles(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '删除失败'), type: 'error' });
    }
    setDeleteArticleTarget(null);
  };

  const removeCategory = async () => {
    if (!deleteCategoryTarget) return;
    try {
      await apiClient.delete(`${CATEGORIES_API}/${deleteCategoryTarget.id}`);
      setToast({ message: `分类「${deleteCategoryTarget.categoryKey}」已删除`, type: 'success' });
      await fetchCategories(true);
    } catch (error) {
      setToast({ message: extractMessage(error, '删除失败'), type: 'error' });
    }
    setDeleteCategoryTarget(null);
  };

  const categoryLabel = (langKey: string) => LEARN_I18N_LANGS.find((lang) => lang.key === langKey)?.label ?? langKey;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="文章总数" value={stats.total.toLocaleString()} tone="blue" />
        <StatCard label="展示中文章" value={stats.online.toLocaleString()} tone="green" />
        <StatCard label="已下线文章" value={stats.offline.toLocaleString()} tone="slate" />
        <StatCard label="内容分类数" value={stats.categories.toLocaleString()} tone="violet" />
      </div>

      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        官网 <span className="font-mono">/learn</span> 学习页为 SEO 引流核心页（搜索引擎收录文章页带来自然流量，文章内引导下载 APP）：
        <span className="font-medium">文章 slug 决定官网 URL</span>（如 <span className="font-mono">/learn/basics-1</span>，上线后不建议再修改，外链/收录会失效）；
        每篇文章支持 <span className="font-medium">18 语种标题/简介/正文 + SEO 标题/描述/关键词</span>，
        SEO 字段留空时自动回退（SEO 标题←标题、SEO 描述←简介、关键词←en）；
        正文按<strong>双换行</strong>分段渲染；下线文章官网即 404，删除不可恢复（建议优先「下线」保留配置）。
      </div>

      {/* Tab 切换：文章管理 / 分类管理 */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('articles')}
          className={`rounded-md border px-3 py-1.5 text-sm transition ${
            tab === 'articles' ? 'border-blue-500 bg-blue-50 font-medium text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
          }`}
        >
          文章管理（{articles.length}）
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`rounded-md border px-3 py-1.5 text-sm transition ${
            tab === 'categories' ? 'border-blue-500 bg-blue-50 font-medium text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
          }`}
        >
          分类管理（{categories.length}）
        </button>
      </div>

      {tab === 'articles' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${fieldClass} w-56`}
              placeholder="搜索 slug / 标题"
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
            />
            <select
              className={`${fieldClass} w-44 bg-white`}
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">全部分类</option>
              {sortedCategories.map((item) => (
                <option key={item.categoryKey} value={item.categoryKey}>
                  {item.emoji} {displayText(item.nameI18n) || item.categoryKey}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-400">筛选出 {filteredArticles.length}/{sortedArticles.length} 篇</span>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="primary" onClick={() => openArticleForm('new')}>
                <Plus className="h-4 w-4" />
                新增文章
              </Button>
              <Button onClick={() => void fetchArticles()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          </div>

          <DataTable
            loading={loading}
            rows={pagedArticles}
            rowKey={(row) => row.id}
            emptyText="暂无学习文章，点击右上角「新增文章」创建"
            columns={[
              { key: 'order', title: '顺序', frozen: 'left', render: (item) => <span className="font-semibold">#{item.displayOrder}</span> },
              {
                key: 'title',
                title: '文章',
                frozen: 'left',
                render: (item) => (
                  <div className="max-w-[260px]">
                    <div className="truncate font-medium text-slate-900">{displayText(item.titleI18n) || item.slug}</div>
                    <div className="font-mono text-xs text-slate-400">/learn/{item.slug}</div>
                  </div>
                ),
              },
              { key: 'category', title: '分类', render: (item) => <StatusBadge tone="blue">{categoryName(item.categoryKey)}</StatusBadge> },
              { key: 'readTime', title: '阅读时长', render: (item) => <span className="font-mono text-xs">{item.readTime}</span> },
              {
                key: 'seo',
                title: 'SEO 完整度',
                render: (item) => {
                  const count = seoCount(item);
                  return (
                    <StatusBadge tone={count >= 18 ? 'green' : count > 0 ? 'yellow' : 'slate'}>
                      {count}/18 语言
                    </StatusBadge>
                  );
                },
              },
              { key: 'status', title: '状态', render: (item) => <StatusBadge tone={item.enabled ? 'green' : 'slate'}>{item.enabled ? '展示中' : '已下线'}</StatusBadge> },
              { key: 'updated', title: '更新时间', render: (item) => <span className="font-mono text-xs text-slate-400">{item.updatedTime || '—'}</span> },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                className: 'w-52',
                render: (item) => (
                  <div className="flex flex-wrap gap-1.5">
                    <Button className="h-7 px-1.5 text-xs" onClick={() => void moveArticle(item, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button className="h-7 px-1.5 text-xs" onClick={() => void moveArticle(item, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button className="h-7 px-1.5 text-xs" onClick={() => openArticleForm(item)}>
                      <Pencil className="h-3.5 w-3.5" />
                      编辑
                    </Button>
                    <Button variant={item.enabled ? 'danger' : 'success'} className="h-7 px-1.5 text-xs" onClick={() => setOfflineTarget(item)}>
                      {item.enabled ? '下线' : '上线'}
                    </Button>
                    <Button variant="danger" className="h-7 px-1.5 text-xs" onClick={() => setDeleteArticleTarget(item)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />

          {filteredArticles.length > pageSize && (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${fieldClass} w-56`}
              placeholder="搜索分类标识 / 名称"
              value={categoryKeyword}
              onChange={(event) => setCategoryKeyword(event.target.value)}
            />
            <span className="text-xs text-slate-400">筛选出 {sortedCategories.filter((item) => !categoryKeyword.trim() || item.categoryKey.includes(categoryKeyword.trim().toLowerCase()) || displayText(item.nameI18n).includes(categoryKeyword.trim())).length}/{sortedCategories.length} 个</span>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="primary" onClick={() => openCategoryForm('new')}>
                <Plus className="h-4 w-4" />
                新增分类
              </Button>
              <Button onClick={() => void fetchCategories()} disabled={categoryLoading}>
                <RefreshCw className={`h-4 w-4 ${categoryLoading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          </div>

          <DataTable
            loading={categoryLoading}
            rows={sortedCategories.filter((item) => !categoryKeyword.trim() || item.categoryKey.includes(categoryKeyword.trim().toLowerCase()) || displayText(item.nameI18n).includes(categoryKeyword.trim()))}
            rowKey={(row) => row.id}
            emptyText="暂无分类，点击右上角「新增分类」创建"
            columns={[
              { key: 'order', title: '顺序', frozen: 'left', render: (item) => <span className="font-semibold">#{item.displayOrder}</span> },
              { key: 'emoji', title: '图标', render: (item) => <span className="text-lg">{item.emoji}</span> },
              {
                key: 'key',
                title: '分类标识',
                frozen: 'left',
                render: (item) => (
                  <div>
                    <div className="font-medium text-slate-900">{displayText(item.nameI18n) || item.categoryKey}</div>
                    <div className="font-mono text-xs text-slate-400">{item.categoryKey}</div>
                  </div>
                ),
              },
              {
                key: 'langs',
                title: '多语言名称',
                render: (item) => (
                  <span className="text-xs text-slate-500">
                    已配 {Object.values(item.nameI18n ?? {}).filter((value) => value?.trim()).length}/{LEARN_I18N_LANGS.length} 语言
                  </span>
                ),
              },
              {
                key: 'articles',
                title: '关联文章',
                render: (item) => <span className="font-mono text-xs">{articles.filter((article) => article.categoryKey === item.categoryKey).length} 篇</span>,
              },
              { key: 'status', title: '状态', render: (item) => <StatusBadge tone={item.enabled ? 'green' : 'slate'}>{item.enabled ? '展示中' : '已下线'}</StatusBadge> },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                className: 'w-52',
                render: (item) => (
                  <div className="flex flex-wrap gap-1.5">
                    <Button className="h-7 px-1.5 text-xs" onClick={() => void moveCategory(item, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button className="h-7 px-1.5 text-xs" onClick={() => void moveCategory(item, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button className="h-7 px-1.5 text-xs" onClick={() => openCategoryForm(item)}>
                      <Pencil className="h-3.5 w-3.5" />
                      编辑
                    </Button>
                    <Button variant={item.enabled ? 'danger' : 'success'} className="h-7 px-1.5 text-xs" onClick={async () => {
                      try {
                        await apiClient.put(`${CATEGORIES_API}/${item.id}`, { enabled: !item.enabled });
                        setToast({ message: item.enabled ? `分类「${item.categoryKey}」已下线` : `分类「${item.categoryKey}」已恢复展示`, type: 'success' });
                        await fetchCategories(true);
                      } catch (error) {
                        setToast({ message: extractMessage(error, '操作失败'), type: 'error' });
                      }
                    }}>
                      {item.enabled ? '下线' : '上线'}
                    </Button>
                    <Button variant="danger" className="h-7 px-1.5 text-xs" onClick={() => setDeleteCategoryTarget(item)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </>
      )}

      {/* 新增/编辑文章弹窗 */}
      {articleTarget && (
        <Modal
          title={articleTarget === 'new' ? '新增学习文章' : `编辑文章：${articleForm.slug || ''}`}
          onClose={() => setArticleTarget(null)}
          widthClass="max-w-3xl"
          footer={
            <>
              <Button onClick={() => setArticleTarget(null)}>取消</Button>
              <Button variant="primary" onClick={() => void saveArticle()}>保存</Button>
            </>
          }
        >
          <div className="space-y-5 text-sm text-slate-600">
            <section className="space-y-3">
              <SectionTitle>基础信息</SectionTitle>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">文章 slug（官网 URL /learn/{'{slug}'}，上线后不建议修改）</label>
                  <input
                    className={`${fieldClass} font-mono ${articleTarget !== 'new' ? 'bg-slate-100' : ''}`}
                    value={articleForm.slug}
                    onChange={(event) => setArticleForm((prev) => ({ ...prev, slug: event.target.value.toLowerCase() }))}
                    placeholder="如 basics-1"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">所属分类</label>
                  <select
                    className={`${fieldClass} bg-white`}
                    value={articleForm.categoryKey}
                    onChange={(event) => setArticleForm((prev) => ({ ...prev, categoryKey: event.target.value }))}
                  >
                    <option value="">请选择分类</option>
                    {sortedCategories.map((item) => (
                      <option key={item.categoryKey} value={item.categoryKey}>
                        {item.emoji} {displayText(item.nameI18n) || item.categoryKey}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">阅读时长</label>
                    <input
                      className={`${fieldClass} font-mono`}
                      value={articleForm.readTime}
                      onChange={(event) => setArticleForm((prev) => ({ ...prev, readTime: event.target.value }))}
                      placeholder="如 5 min"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">展示顺序</label>
                    <input
                      className={fieldClass}
                      value={articleForm.displayOrder}
                      onChange={(event) => setArticleForm((prev) => ({ ...prev, displayOrder: event.target.value }))}
                      placeholder="数字小者靠前"
                    />
                  </div>
                </div>
              </div>
              <label className={`flex w-fit cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                articleForm.enabled ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'
              }`}>
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={articleForm.enabled}
                  onChange={(event) => setArticleForm((prev) => ({ ...prev, enabled: event.target.checked }))}
                />
                <span className="text-xs">
                  <span className="block font-medium text-slate-700">上线展示</span>
                  <span className="text-slate-400">关闭后官网学习页不展示该文章（URL 返回 404）</span>
                </span>
              </label>
            </section>

            <section className="space-y-3">
              <SectionTitle>多语言内容（标题 / 简介 / 正文 / SEO，共 18 语种）</SectionTitle>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {LEARN_I18N_LANGS.map((lang) => {
                    const hasContent = langHasContent(articleForm, lang.key);
                    return (
                      <button
                        key={lang.key}
                        type="button"
                        title={lang.key}
                        onClick={() => setArticleLang(lang.key)}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${
                          articleLang === lang.key
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : hasContent
                              ? 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                              : 'border-dashed border-slate-300 bg-white text-slate-400 hover:border-slate-400'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">标题（{categoryLabel(articleLang)}，网页 H1 与列表卡片标题）</label>
                    <input
                      className={fieldClass}
                      value={articleForm.titleI18n[articleLang] ?? ''}
                      onChange={(event) => setArticleForm((prev) => ({ ...prev, titleI18n: { ...prev.titleI18n, [articleLang]: event.target.value } }))}
                      placeholder="如 Binary Options Beginner's Guide"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">简介（{categoryLabel(articleLang)}，列表卡片描述与详情页导语，SEO 描述缺省回退至此）</label>
                    <textarea
                      className={`${fieldClass} h-16 resize-none`}
                      value={articleForm.descI18n[articleLang] ?? ''}
                      onChange={(event) => setArticleForm((prev) => ({ ...prev, descI18n: { ...prev.descI18n, [articleLang]: event.target.value } }))}
                      placeholder="一两句话概括文章内容，控制在 160 字符内利于搜索摘要展示"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">正文（{categoryLabel(articleLang)}，段落间空一行；正文越长越利于 SEO 收录）</label>
                    <textarea
                      className={`${fieldClass} h-48 resize-y font-mono text-xs`}
                      value={articleForm.contentI18n[articleLang] ?? ''}
                      onChange={(event) => setArticleForm((prev) => ({ ...prev, contentI18n: { ...prev.contentI18n, [articleLang]: event.target.value } }))}
                      placeholder={'第一段：概述与结论前置\n\n第二段：展开要点\n\n……'}
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <SectionTitle>SEO 引流配置（当前语言：{categoryLabel(articleLang)}；留空自动回退）</SectionTitle>
              <div>
                <label className="mb-1 block text-xs text-slate-500">SEO 标题（搜索引擎结果页标题，建议 ≤ 60 字符、含核心关键词，留空回退文章标题）</label>
                <input
                  className={fieldClass}
                  value={articleForm.seoTitleI18n[articleLang] ?? ''}
                  onChange={(event) => setArticleForm((prev) => ({ ...prev, seoTitleI18n: { ...prev.seoTitleI18n, [articleLang]: event.target.value } }))}
                  placeholder="如 Binary Options Beginner's Guide | JPM Trading"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">SEO 描述（搜索结果页摘要，建议 ≤ 160 字符、包含行动号召，留空回退文章简介）</label>
                <textarea
                  className={`${fieldClass} h-16 resize-none`}
                  value={articleForm.seoDescriptionI18n[articleLang] ?? ''}
                  onChange={(event) => setArticleForm((prev) => ({ ...prev, seoDescriptionI18n: { ...prev.seoDescriptionI18n, [articleLang]: event.target.value } }))}
                  placeholder="如 Learn binary options basics and start trading on JPM Trading — free demo account included."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">SEO 关键词（英文逗号分隔，3-8 个核心词，未配置语言回退 en）</label>
                <input
                  className={fieldClass}
                  value={articleForm.seoKeywordsI18n[articleLang] ?? ''}
                  onChange={(event) => setArticleForm((prev) => ({ ...prev, seoKeywordsI18n: { ...prev.seoKeywordsI18n, [articleLang]: event.target.value } }))}
                  placeholder="binary options basics, beginner guide, JPM Trading"
                />
              </div>
              <p className="text-xs text-slate-400">说明：SEO 标题/描述会输出到网页 &lt;title&gt;、&lt;meta name="description"&gt; 与社交分享（OG）标签；关键词输出到 &lt;meta name="keywords"&gt;。建议上线前用官网页面源码（Ctrl+U）核对 TDK 是否按预期渲染。</p>
            </section>

            {articleError && <p className="text-xs text-rose-600">{articleError}</p>}
          </div>
        </Modal>
      )}

      {/* 新增/编辑分类弹窗 */}
      {categoryTarget && (
        <Modal
          title={categoryTarget === 'new' ? '新增学习分类' : `编辑分类：${categoryForm.categoryKey || ''}`}
          onClose={() => setCategoryTarget(null)}
          widthClass="max-w-2xl"
          footer={
            <>
              <Button onClick={() => setCategoryTarget(null)}>取消</Button>
              <Button variant="primary" onClick={() => void saveCategory()}>保存</Button>
            </>
          }
        >
          <div className="space-y-5 text-sm text-slate-600">
            <section className="space-y-3">
              <SectionTitle>基础信息</SectionTitle>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">分类标识（官网筛选 key，修改会同步迁移关联文章）</label>
                  <input
                    className={`${fieldClass} font-mono`}
                    value={categoryForm.categoryKey}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, categoryKey: event.target.value.toLowerCase() }))}
                    placeholder="如 basics"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">图标 emoji（官网筛选条与卡片展示）</label>
                  <input
                    className={`${fieldClass} text-center`}
                    value={categoryForm.emoji}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, emoji: event.target.value }))}
                    placeholder="如 📊"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">展示顺序</label>
                  <input
                    className={fieldClass}
                    value={categoryForm.displayOrder}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, displayOrder: event.target.value }))}
                    placeholder="数字小者靠前"
                  />
                </div>
              </div>
              <label className={`flex w-fit cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                categoryForm.enabled ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'
              }`}>
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={categoryForm.enabled}
                  onChange={(event) => setCategoryForm((prev) => ({ ...prev, enabled: event.target.checked }))}
                />
                <span className="text-xs">
                  <span className="block font-medium text-slate-700">启用分类</span>
                  <span className="text-slate-400">关闭后官网分类筛选条不再展示（关联文章仍可展示在「全部」下）</span>
                </span>
              </label>
            </section>

            <section className="space-y-3">
              <SectionTitle>多语言分类名称（官网按用户语言展示，共 18 语种）</SectionTitle>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {LEARN_I18N_LANGS.map((lang) => {
                    const hasContent = !!(categoryForm.nameI18n[lang.key] ?? '').trim();
                    return (
                      <button
                        key={lang.key}
                        type="button"
                        title={lang.key}
                        onClick={() => setCategoryLang(lang.key)}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${
                          categoryLang === lang.key
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : hasContent
                              ? 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                              : 'border-dashed border-slate-300 bg-white text-slate-400 hover:border-slate-400'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3">
                  <label className="mb-1 block text-xs text-slate-500">分类名称（{categoryLabel(categoryLang)}）</label>
                  <input
                    className={fieldClass}
                    value={categoryForm.nameI18n[categoryLang] ?? ''}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, nameI18n: { ...prev.nameI18n, [categoryLang]: event.target.value } }))}
                    placeholder={categoryLang === 'en' ? '如 Basics' : '如 入门基础'}
                  />
                </div>
              </div>
            </section>

            {categoryError && <p className="text-xs text-rose-600">{categoryError}</p>}
          </div>
        </Modal>
      )}

      {offlineTarget && (
        <ConfirmDialog
          title={offlineTarget.enabled ? '下线该文章' : '上线该文章'}
          message={
            offlineTarget.enabled
              ? `确认下线「${offlineTarget.slug}」？官网 /learn/${offlineTarget.slug} 将立即 404（搜索引擎收录会逐步失效，重新上线后恢复）。`
              : `确认上线「${offlineTarget.slug}」？官网学习页列表与详情页将同步展示。`
          }
          confirmText="确认"
          danger={offlineTarget.enabled}
          onCancel={() => setOfflineTarget(null)}
          onConfirm={() => void toggleArticle()}
        />
      )}

      {deleteArticleTarget && (
        <ConfirmDialog
          title="删除学习文章"
          message={`确认删除文章「${deleteArticleTarget.slug}」？删除后配置不可恢复，官网 URL /learn/${deleteArticleTarget.slug} 永久失效（建议优先「下线」保留配置）。`}
          confirmText="删除"
          danger
          onCancel={() => setDeleteArticleTarget(null)}
          onConfirm={() => void removeArticle()}
        />
      )}

      {deleteCategoryTarget && (
        <ConfirmDialog
          title="删除学习分类"
          message={`确认删除分类「${deleteCategoryTarget.categoryKey}」？分类下仍有关联文章时将删除失败；删除成功后官网筛选条不再展示该分类。`}
          confirmText="删除"
          danger
          onCancel={() => setDeleteCategoryTarget(null)}
          onConfirm={() => void removeCategory()}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
