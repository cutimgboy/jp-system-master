import { useEffect, useState } from 'react';
import { API_BASE_URL, apiClient, extractData } from '../utils/api';

// 模块级缓存：品种 code → 后台配置的品种 Logo（行情管理-品种信息管理维护，
// GET /admin/market/instruments 下发 logo 字段，/uploads/... 相对地址），整个会话只拉一次
let logoByCode: Map<string, string> | null = null;
let loading: Promise<Map<string, string>> | null = null;

const loadLogoMap = (): Promise<Map<string, string>> => {
  if (logoByCode) return Promise.resolve(logoByCode);
  if (!loading) {
    loading = apiClient
      .get('/admin/market/instruments')
      .then((response) => {
        const payload = extractData<any[]>(response);
        const list = Array.isArray(payload) ? payload : [];
        logoByCode = new Map(
          list
            .map((item) => ({ code: String(item?.code ?? item?.symbol ?? ''), logo: String(item?.logo ?? '') }))
            .filter(({ code, logo }) => code && logo)
            .map(({ code, logo }) => [code, logo]),
        );
        return logoByCode;
      })
      .catch(() => {
        logoByCode = new Map();
        return logoByCode;
      });
  }
  return loading;
};

interface ProductLogoProps {
  /** 品种代码（AAPL/BTCUSD...） */
  code: string;
  /** 展示名称（首字母兜底用，缺省用 code） */
  name?: string;
  /** 图片类名，默认撑满父容器（父容器需自行控制尺寸/圆角/overflow-hidden） */
  imgClassName?: string;
  /** 首字母兜底类名（字号按容器大小调整） */
  letterClassName?: string;
}

/**
 * 品种 Logo 统一组件：读取后台「品种信息管理」配置的 Logo（uploads 图片），
 * 未配置/加载中/加载失败时显示首字母占位（紫色渐变底）。
 * 静态 /logo/{code}.svg 资源已下线，不再使用。
 */
export function ProductLogo({ code, name, imgClassName, letterClassName }: ProductLogoProps) {
  // null=映射加载中，''=后台未配置
  const [dbLogo, setDbLogo] = useState<string | null>(null);
  const [dbFailed, setDbFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    setDbFailed(false);
    loadLogoMap().then((map) => {
      if (mounted) setDbLogo(map.get(code) ?? '');
    });
    return () => {
      mounted = false;
    };
  }, [code]);

  if (dbLogo && !dbFailed) {
    return (
      <img
        src={`${API_BASE_URL}${dbLogo}`}
        alt={name || code}
        className={imgClassName ?? 'h-full w-full object-cover'}
        onError={() => setDbFailed(true)}
      />
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-[#8c6bff] to-[#6c48f5]">
      <span className={`font-bold text-white ${letterClassName ?? 'text-[12px]'}`}>
        {(name || code).charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
