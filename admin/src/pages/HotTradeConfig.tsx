import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Toast } from '../components/Toast';
import { Button, Modal, StatusBadge, fieldClass } from '../components/AdminUI';
import { apiClient, extractData } from '../utils/api';
import { ProductLogo } from '../components/ProductLogo';

type ToastState = { message: string; type: 'success' | 'error' | 'warning' };

interface HotTradeItem {
  id?: number;
  code: string;
  sortOrder: number;
  isEnabled: boolean;
  nameCn: string;
  nameEn: string;
  type: string;
  icon: string;
  isActive: boolean;
  missing: boolean;
}

interface ProductOption {
  code: string;
  nameCn: string;
  nameEn: string;
  type: string;
  isActive: boolean;
}

interface HotTradeData {
  items: HotTradeItem[];
  products: ProductOption[];
}

/**
 * 行情管理-热门交易配置：
 * 维护 APP 搜索页「热门交易榜」的展示品种、顺序与启停（PUT 全量保存）
 */
export function HotTradeConfig() {
  const [items, setItems] = useState<HotTradeItem[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/hot-trades');
      const data = extractData<HotTradeData>(response);
      setItems(data?.items ?? []);
      setProducts(data?.products ?? []);
      setDirty(false);
    } catch {
      setToast({ message: '热门交易配置加载失败，请确认后端服务已启动', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const nextSortOrder = useMemo(
    () => (items.length ? Math.max(...items.map((item) => item.sortOrder)) + 1 : 0),
    [items],
  );

  const handleAdd = (product: ProductOption) => {
    setItems((prev) => [
      ...prev,
      {
        code: product.code,
        sortOrder: nextSortOrder,
        isEnabled: true,
        nameCn: product.nameCn,
        nameEn: product.nameEn,
        type: product.type,
        icon: '',
        isActive: product.isActive,
        missing: false,
      },
    ]);
    setProducts((prev) => prev.filter((row) => row.code !== product.code));
    setAddOpen(false);
    setDirty(true);
  };

  const handleRemove = (code: string) => {
    const target = items.find((item) => item.code === code);
    setItems((prev) => prev.filter((item) => item.code !== code));
    if (target && !target.missing) {
      setProducts((prev) => [
        ...prev,
        { code: target.code, nameCn: target.nameCn, nameEn: target.nameEn, type: target.type, isActive: target.isActive },
      ]);
    }
    setDirty(true);
  };

  const handleToggle = (code: string) => {
    setItems((prev) => prev.map((item) => (item.code === code ? { ...item, isEnabled: !item.isEnabled } : item)));
    setDirty(true);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const response = await apiClient.put('/admin/hot-trades', {
        items: items.map((item, index) => ({ code: item.code, sortOrder: index, isEnabled: item.isEnabled })),
      });
      if ((response as { code?: number })?.code !== 0) {
        setToast({ message: '保存失败，请重试', type: 'error' });
        return;
      }
      setToast({ message: '热门交易榜配置已保存，APP 搜索页即时生效', type: 'success' });
      await fetchData();
    } catch {
      setToast({ message: '保存失败，请重试', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const enabledCount = items.filter((item) => item.isEnabled).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700 md:col-span-4">
          说明：配置 APP 搜索页「热门交易榜」展示的品种与顺序（顺序即列表从上到下）。点击卡片行进入交易页；
          价格与涨跌幅为实时行情，不在本页配置。保存后 APP 端即时生效；未配置或全部停用时，APP 端自动回退为「按涨跌幅排序」的默认榜单。
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">
          共 {items.length} 个品种，启用 {enabledCount} 个
          {dirty && <span className="ml-2 text-amber-600">（有未保存修改）</span>}
        </span>
        <div className="ml-auto flex gap-2">
          <Button onClick={() => void fetchData()}>刷新</Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            添加品种
          </Button>
          <Button variant="primary" onClick={() => void handleSave()} disabled={saving || !dirty}>
            保存配置
          </Button>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex items-center border-b border-slate-100 px-4 py-3 text-xs text-slate-400">
          <span className="w-16 shrink-0">顺序</span>
          <span className="flex-1 min-w-0">品种</span>
          <span className="w-24 shrink-0 text-center">品种状态</span>
          <span className="w-24 shrink-0 text-center">上榜状态</span>
          <span className="w-44 shrink-0 text-right">操作</span>
        </div>
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">加载中...</div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">暂未配置热门品种，请点击「添加品种」</div>
        ) : (
          items.map((item, index) => (
            <div key={item.code} className="flex items-center border-b border-slate-50 px-4 py-3 last:border-none">
              <span className="w-16 shrink-0 font-mono text-sm text-slate-400">{index + 1}</span>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-slate-100">
                  {/* 品种 Logo：读取后台「品种信息管理」配置的 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
                  <ProductLogo code={item.code} name={item.nameCn || item.code} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-950">
                    {item.nameCn || item.code}
                    {item.missing && (
                      <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-xs text-rose-600">品种已删除</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {item.code} · {item.type || '-'}
                  </p>
                </div>
              </div>
              <div className="w-24 shrink-0 text-center">
                <StatusBadge tone={item.missing ? 'red' : item.isActive ? 'green' : 'slate'}>
                  {item.missing ? '不存在' : item.isActive ? '交易中' : '已停用'}
                </StatusBadge>
              </div>
              <div className="w-24 shrink-0 text-center">
                <StatusBadge tone={item.isEnabled ? 'blue' : 'slate'}>{item.isEnabled ? '上榜' : '已隐藏'}</StatusBadge>
              </div>
              <div className="flex w-44 shrink-0 justify-end gap-1.5">
                <Button className="h-8 w-8 px-0" disabled={index === 0} onClick={() => handleMove(index, -1)}>
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button className="h-8 w-8 px-0" disabled={index === items.length - 1} onClick={() => handleMove(index, 1)}>
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button className="h-8 px-2 text-xs" onClick={() => handleToggle(item.code)}>
                  {item.isEnabled ? '隐藏' : '上榜'}
                </Button>
                <Button variant="danger" className="h-8 w-8 px-0" onClick={() => handleRemove(item.code)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {addOpen && (
        <AddProductModal products={products} onClose={() => setAddOpen(false)} onSelect={handleAdd} />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

function AddProductModal({
  products,
  onClose,
  onSelect,
}: {
  products: ProductOption[];
  onClose: () => void;
  onSelect: (product: ProductOption) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const keywordLower = keyword.trim().toLowerCase();
  const filtered = products.filter(
    (product) =>
      !keywordLower ||
      product.code.toLowerCase().includes(keywordLower) ||
      product.nameCn.toLowerCase().includes(keywordLower) ||
      product.nameEn.toLowerCase().includes(keywordLower),
  );

  return (
    <Modal
      title="添加热门品种"
      onClose={onClose}
      widthClass="max-w-lg"
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <div className="space-y-3">
        <input
          className={fieldClass}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索品种代码 / 名称"
        />
        <div className="max-h-[360px] space-y-1 overflow-y-auto">
          {filtered.length === 0 && <div className="py-8 text-center text-sm text-slate-400">没有可添加的品种</div>}
          {filtered.map((product) => (
            <button
              key={product.code}
              onClick={() => onSelect(product)}
              className="flex w-full items-center justify-between rounded-md border border-slate-200 px-3 py-2.5 text-left transition-colors hover:bg-slate-50"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-950">{product.nameCn}</p>
                <p className="truncate text-xs text-slate-400">
                  {product.code} · {product.type}
                </p>
              </div>
              <StatusBadge tone={product.isActive ? 'green' : 'slate'}>{product.isActive ? '交易中' : '已停用'}</StatusBadge>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
