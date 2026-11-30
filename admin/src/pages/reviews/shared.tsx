import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ensureUserDirectory, getUserDirectoryMap } from '../../utils/userDirectory';
import { API_BASE_URL } from '../../utils/api';

export const reviewInputCls = 'h-9 rounded-md border border-slate-300 px-3 text-sm outline-none transition focus:border-blue-500';
export const reviewSelectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

/** 上传文件为相对路径（/uploads/...）时拼接后端地址（与 ProfileTab.resolveFileUrl 同逻辑） */
export const resolveFileUrl = (url?: string | null): string => {
  if (!url) return '';
  if (/^(https?:|data:)/.test(url)) return url;
  return `${API_BASE_URL}${url}`;
};

/** 审核列表通用筛选值：时间范围（提交时间）+ 国籍（AUD-017 口径） */
export interface ReviewListFilter {
  startTime: string;
  endTime: string;
  country: string;
}

export const emptyReviewListFilter: ReviewListFilter = { startTime: '', endTime: '', country: '' };

/** 审核列表通用筛选栏：起止日期 + 国籍下拉（选项来自用户目录 distinct nationality） */
export function ReviewListFilterBar({
  value,
  onChange,
  extra,
}: {
  value: ReviewListFilter;
  onChange: (filter: ReviewListFilter) => void;
  extra?: ReactNode;
}) {
  const [nationalities, setNationalities] = useState<string[]>([]);

  useEffect(() => {
    void ensureUserDirectory().then(() => {
      const set = new Set<string>();
      for (const user of getUserDirectoryMap().values()) {
        const nation = user.profile.nationality?.trim();
        if (nation) set.add(nation);
      }
      setNationalities([...set].sort());
    });
  }, []);

  const dirty = value.startTime || value.endTime || value.country;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-500">时间</span>
        <input
          type="date"
          className="h-9 rounded-md border border-slate-300 px-2 text-sm outline-none transition focus:border-blue-500"
          value={value.startTime}
          onChange={(event) => onChange({ ...value, startTime: event.target.value })}
        />
        <span className="text-xs text-slate-400">至</span>
        <input
          type="date"
          className="h-9 rounded-md border border-slate-300 px-2 text-sm outline-none transition focus:border-blue-500"
          value={value.endTime}
          onChange={(event) => onChange({ ...value, endTime: event.target.value })}
        />
      </div>
      <select
        className={reviewSelectCls}
        value={value.country}
        onChange={(event) => onChange({ ...value, country: event.target.value })}
      >
        <option value="">全部国籍</option>
        {nationalities.map((item) => (
          <option key={item} value={item}>{item}</option>
        ))}
      </select>
      {dirty && (
        <button
          type="button"
          className="text-xs text-slate-500 hover:text-slate-700 hover:underline"
          onClick={() => onChange({ ...emptyReviewListFilter })}
        >
          重置筛选
        </button>
      )}
      {extra}
    </div>
  );
}

/** 用户阶段（按最高阶段展示：已注册 → 已入金 → 已真实交易） */
export type UserStage = 'registered' | 'deposited' | 'traded';

export const userStageText: Record<UserStage, string> = {
  registered: '已注册',
  deposited: '已入金',
  traded: '已真实交易',
};

export const userStageTone: Record<UserStage, 'slate' | 'blue' | 'green'> = {
  registered: 'slate',
  deposited: 'blue',
  traded: 'green',
};

/** 用户阶段判定：有真实交易时间 → 已真实交易；否则有入金时间 → 已入金；否则已注册（用户目录未命中按已注册兜底） */
export const userStageOf = (userId: number): UserStage => {
  void ensureUserDirectory();
  const user = getUserDirectoryMap().get(userId);
  if (!user) return 'registered';
  if (user.lastRealTradeTime) return 'traded';
  if (user.lastDepositTime) return 'deposited';
  return 'registered';
};

/** 用户国籍（来自用户目录档案，未命中或为空显示占位符） */
export const userNationalityOf = (userId: number) => {
  void ensureUserDirectory();
  return getUserDirectoryMap().get(userId)?.profile.nationality || '—';
};

/** 材料图片卡片：直接渲染证件/证明照片，点击放大查看；加载失败（缺失/损坏/URL 失效）回退占位提示，不影响审核操作 */
export function MaterialCard({
  label,
  file,
  url,
  onZoom,
}: {
  label: string;
  file: string;
  url?: string;
  onZoom: (image: { url: string; label: string }) => void;
}) {
  const [loadError, setLoadError] = useState(false);
  // url 变化（切换记录/刷新）时重置错误态重试加载
  useEffect(() => {
    setLoadError(false);
  }, [url]);
  const src = resolveFileUrl(url);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <span className="font-mono text-[11px] text-slate-400">{file || '未上传'}</span>
      </div>
      {src && !loadError ? (
        <img
          src={src}
          alt={label}
          className="h-52 w-full cursor-zoom-in bg-white object-cover transition hover:opacity-90"
          onClick={() => onZoom({ url: src, label })}
          onError={() => setLoadError(true)}
        />
      ) : (
        <div className="flex h-52 flex-col items-center justify-center gap-1 bg-slate-50 text-xs text-slate-400">
          {src && loadError ? <span className="text-amber-600">图片加载失败（文件缺失或损坏），仅文件：{file}</span> : <span>暂无图片，仅文件：{file}</span>}
          <span className="text-[11px] text-slate-400">可继续执行审核操作</span>
        </div>
      )}
    </div>
  );
}

/** 材料图片放大查看（点击遮罩或右上角 × 关闭） */
export function MaterialLightbox({ image, onClose }: { image: { url: string; label: string } | null; onClose: () => void }) {
  if (!image) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-6" onClick={onClose}>
      <div className="mb-3 flex w-full max-w-4xl items-center justify-between" onClick={(event) => event.stopPropagation()}>
        <span className="text-sm font-medium text-white">{image.label}</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white"
          aria-label="关闭"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <img
        src={image.url}
        alt={image.label}
        className="max-h-[82vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      />
      <p className="mt-3 text-xs text-white/60">点击空白处或右上角 × 关闭</p>
    </div>
  );
}
