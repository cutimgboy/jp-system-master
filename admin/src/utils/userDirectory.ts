import { useEffect, useState } from 'react';
import { apiClient, extractData, isSuccessResponse } from './api';
import type { MockUser } from '../mock/userManagement';

/**
 * 用户目录：GET /admin/users 懒加载缓存（模块级 Promise，多处页面复用只请求一次）。
 * 按 UID 提供昵称 / 国籍等展示字段；接口失败保持空目录，调用方按「UID xxx」兜底展示，绝不回退 mock。
 */
const directory = new Map<number, MockUser>();
let pending: Promise<void> | null = null;

/** 懒加载用户列表（大 limit 一页拉满；后端 limit 上限 100，超出部分由 UID 兜底展示） */
export function ensureUserDirectory(): Promise<void> {
  if (!pending) {
    pending = (async () => {
      try {
        const response = await apiClient.get('/admin/users', { params: { page: 1, limit: 500 } });
        if (!isSuccessResponse(response)) return;
        const payload = extractData<{ records?: MockUser[] }>(response);
        const records = Array.isArray(payload?.records)
          ? payload.records
          : Array.isArray(payload)
            ? payload
            : [];
        records.forEach((user) => directory.set(user.id, user));
      } catch {
        // 接口失败：保持空目录，展示 UID 兜底（不回退本地演示数据）
      }
    })();
  }
  return pending;
}

/** 直接读取目录 Map（模块级同步函数使用，如 userStageOf / userNationalityOf） */
export function getUserDirectoryMap(): Map<number, MockUser> {
  return directory;
}

/** 组件侧订阅：挂载时触发懒加载，加载完成后返回已填充的目录（Map 引用变化驱动依赖它的 useMemo 重算） */
export function useUserDirectory(): Map<number, MockUser> {
  const [map, setMap] = useState<Map<number, MockUser>>(() => new Map());
  useEffect(() => {
    let mounted = true;
    void ensureUserDirectory().then(() => {
      if (mounted) setMap(getUserDirectoryMap());
    });
    return () => {
      mounted = false;
    };
  }, []);
  return map;
}
