import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileUp, Pencil, Plus, RefreshCw } from 'lucide-react';
import {
  Button,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  fieldClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { InfoField } from '../user-management/shared';
import {
  boardKeyText,
  dayLabelOf,
  weekDatesOf,
  weekLabelOfDate,
  weekStatusText,
  weekStatusTone,
  type BoardKey,
  type DailySnapshot,
  type LeaderboardEntry,
  type WeekLeaderboard,
} from '../../mock/leaderboards';

const fmtUsd = (value: number) =>
  `$${(Number.isFinite(value) ? value : 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtInt = (value: number) => (Number.isFinite(value) ? value : 0).toLocaleString();

const p2 = (n: number) => String(n).padStart(2, '0');

const BOARDS: BoardKey[] = ['winrate', 'profit', 'amount'];

/* ---------- 导入解析 ---------- */

const TEMPLATE_HEADER = ['所属周(选填)', '数据日期', '排名', '用户UID', '展示昵称', '国籍', '本周笔数', '胜率(%)', '本周盈利(USD)', '本周交易额(USD)', '前端匿名(是/否)'];

/** 表头别名 → 字段（匹配时统一小写去空格） */
const HEADER_ALIASES: Array<{ field: keyof ParsedRow; aliases: string[] }> = [
  { field: 'week', aliases: ['所属周(选填)', '所属周', 'week'] },
  { field: 'date', aliases: ['数据日期', '日期', 'date'] },
  { field: 'rank', aliases: ['排名', '名次', 'rank'] },
  { field: 'userId', aliases: ['用户uid', 'uid', '用户id', 'userid'] },
  { field: 'nickname', aliases: ['展示昵称', '昵称', 'nickname'] },
  { field: 'nationality', aliases: ['国籍', '地区', 'nationality'] },
  { field: 'trades', aliases: ['本周笔数', '笔数', 'trades'] },
  { field: 'winRate', aliases: ['胜率(%)', '胜率', 'winrate'] },
  { field: 'profitUsd', aliases: ['本周盈利(usd)', '盈利(usd)', '盈利usd', '本周盈利', 'profitusd', 'profit'] },
  { field: 'amountUsd', aliases: ['本周交易额(usd)', '交易额(usd)', '交易额usd', '本周交易额', '交易额', 'amountusd', 'amount'] },
  { field: 'maskName', aliases: ['前端匿名(是/否)', '匿名', 'maskname', '前端匿名'] },
];

interface ParsedRow {
  week: string;
  date: string;
  rank: number;
  userId: number;
  nickname: string;
  nationality: string;
  trades: number;
  winRate: number;
  profitUsd: number;
  amountUsd: number;
  maskName: boolean;
}

interface ImportGroup {
  week: string;
  board: BoardKey;
  date: string;
  dayLabel: string;
  entries: LeaderboardEntry[];
}

interface ImportState {
  fileName: string;
  groups: ImportGroup[];
  totalEntries: number;
  errors: string[];
  /** 导入将自动创建的周（当前不存在） */
  newWeeks: string[];
}

const normHeader = (cell: unknown) =>
  String(cell ?? '').toLowerCase().replace(/\s+/g, '');

const toNum = (cell: unknown): number => {
  const text = String(cell ?? '').replace(/[$,%\s,]/g, '');
  return Number(text);
};

const toBool = (cell: unknown): boolean => {
  const text = normHeader(cell);
  return !(text === '否' || text === 'false' || text === '0');
};

const toIsoDate = (cell: unknown): string => {
  const text = String(cell ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  // 兼容 Excel 日期序列号与 2026/11/02 格式
  const slash = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (slash) return `${slash[1]}-${p2(Number(slash[2]))}-${p2(Number(slash[3]))}`;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial > 20000 && serial < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30));
      d.setUTCDate(d.getUTCDate() + Math.trunc(serial));
      return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
    }
  }
  return '';
};

/**
 * 解析榜单表格文件：自动识别表头行与列名，逐行校验；
 * 「数据日期」必填，所属周由日期反推（支持一次导入多周多天）。
 */
function parseLeaderboardFile(rows: unknown[][]): { rows: ParsedRow[]; errors: string[] } {
  const errors: string[] = [];
  let headerRow = -1;
  for (let i = 0; i < Math.min(3, rows.length); i++) {
    const cells = rows[i].map(normHeader);
    if (cells.some((cell) => cell.includes('昵称')) && cells.some((cell) => cell.includes('排名'))) {
      headerRow = i;
      break;
    }
  }
  const columnMap = new Map<keyof ParsedRow, number>();
  if (headerRow >= 0) {
    const cells = rows[headerRow].map(normHeader);
    HEADER_ALIASES.forEach(({ field, aliases }) => {
      const idx = cells.findIndex((cell) => aliases.includes(cell));
      if (idx >= 0) columnMap.set(field, idx);
    });
    // 所属周列可选；其余 10 列必须齐全
    const required = HEADER_ALIASES.filter(({ field }) => field !== 'week');
    if (required.some(({ field }) => !columnMap.has(field))) {
      errors.push('表头列不完整，请使用「下载导入模板」提供的标准模板（需含数据日期列）');
      return { rows: [], errors };
    }
  } else {
    HEADER_ALIASES.forEach(({ field }, idx) => columnMap.set(field, idx));
  }
  const dataRows = rows.slice(headerRow + 1).filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  const parsed: ParsedRow[] = [];
  dataRows.forEach((row, idx) => {
    const lineNo = headerRow + 2 + idx;
    const get = (field: keyof ParsedRow) => {
      const col = columnMap.get(field);
      return col === undefined ? '' : row[col];
    };
    let lineHasError = false;
    const fail = (message: string) => {
      errors.push(`第 ${lineNo} 行：${message}`);
      lineHasError = true;
    };
    const date = toIsoDate(get('date'));
    if (!date) fail('数据日期必填且需为日期格式（如 2026-11-02）');
    const rank = Math.trunc(toNum(get('rank')));
    const userId = Math.trunc(toNum(get('userId')));
    const trades = Math.trunc(toNum(get('trades')));
    const winRate = toNum(get('winRate'));
    const profitUsd = toNum(get('profitUsd'));
    const amountUsd = toNum(get('amountUsd'));
    const nickname = String(get('nickname') ?? '').trim();
    const nationality = String(get('nationality') ?? '').trim();
    if (!Number.isFinite(rank) || rank < 1) fail('排名需为不小于 1 的整数');
    if (!Number.isFinite(userId) || userId <= 0) fail('用户UID 需为正整数');
    if (!nickname) fail('展示昵称必填');
    if (!nationality) fail('国籍必填');
    if (!Number.isFinite(trades) || trades < 0) fail('本周笔数需为不小于 0 的整数');
    if (!Number.isFinite(winRate) || winRate < 0 || winRate > 100) fail('胜率需为 0-100 之间的数字');
    if (!Number.isFinite(profitUsd) || profitUsd < 0) fail('本周盈利(USD) 需为不小于 0 的数字');
    if (!Number.isFinite(amountUsd) || amountUsd < 0) fail('本周交易额(USD) 需为不小于 0 的数字');
    if (lineHasError) return;
    parsed.push({
      week: weekLabelOfDate(date),
      date,
      rank,
      userId,
      nickname,
      nationality,
      trades,
      winRate,
      profitUsd,
      amountUsd,
      maskName: toBool(get('maskName')),
    });
  });
  if (parsed.length === 0 && errors.length === 0) errors.push('未解析到有效数据行');
  return { rows: parsed, errors };
}

/** 将解析行按（周 × 日期）分组并做周范围校验 */
function groupBySnapshot(
  parsedRows: ParsedRow[],
  weeks: WeekLeaderboard[],
  board: BoardKey,
): { groups: ImportGroup[]; errors: string[]; newWeeks: string[] } {
  const errors: string[] = [];
  const map = new Map<string, LeaderboardEntry[]>();
  const seenRank = new Set<string>();
  const newWeeks = new Set<string>();
  parsedRows.forEach((row) => {
    const key = `${row.week}|${row.date}`;
    const rankKey = `${key}|${row.rank}`;
    if (seenRank.has(rankKey)) errors.push(`${row.week} ${row.date}：排名 ${row.rank} 重复`);
    else seenRank.add(rankKey);
    // 日期需落在该周（周一至周日）范围内
    const target = weeks.find((item) => item.week === row.week);
    if (target) {
      const dates = weekDatesOf(target.startDate);
      if (!dates.includes(row.date)) {
        errors.push(`${row.date}：不在 ${row.week}（${target.rangeText}）范围内，请检查数据日期`);
        return;
      }
    } else {
      newWeeks.add(row.week);
    }
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push({
      rank: row.rank,
      userId: row.userId,
      nickname: row.nickname,
      nationality: row.nationality,
      trades: row.trades,
      winRate: row.winRate,
      profitUsd: row.profitUsd,
      amountUsd: row.amountUsd,
      maskName: row.maskName,
    });
  });
  const groups = [...map.entries()]
    .map(([key, entries]) => {
      const [week, date] = key.split('|');
      return { week, date, dayLabel: dayLabelOf(date), entries: entries.sort((a, b) => a.rank - b.rank), board };
    })
    .sort((a, b) => (a.week === b.week ? (a.date < b.date ? -1 : 1) : a.week < b.week ? -1 : 1));
  return { groups, errors, newWeeks: [...newWeeks] };
}

/* ---------- 页面 ---------- */

export function LeaderboardConfig() {
  const [weeks, setWeeks] = useState<WeekLeaderboard[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeWeek, setActiveWeek] = useState('');
  const [board, setBoard] = useState<BoardKey>('profit');
  const [activeDate, setActiveDate] = useState('');
  const [keyword, setKeyword] = useState('');
  const [nationalityFilter, setNationalityFilter] = useState('all');
  const [editState, setEditState] = useState<{ mode: 'edit' | 'add'; rank: number } | null>(null);
  const [editForm, setEditForm] = useState({ nickname: '', maskName: true, nationality: '', trades: '', winRate: '', profitUsd: '', amountUsd: '' });
  const [editError, setEditError] = useState('');
  const [importState, setImportState] = useState<ImportState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [participantsInput, setParticipantsInput] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchWeeks();
  }, []);

  const fetchWeeks = async () => {
    setLoading(true);
    try {
      // 接口：GET /api/admin/frontend-config/leaderboards（按周分组返回每日快照）
      const response = await apiClient.get('/api/admin/frontend-config/leaderboards');
      const payload = extractData<WeekLeaderboard[]>(response);
      // 接口失败或列表为空 → 展示空列表，不回退 mock
      setWeeks(Array.isArray(payload) ? payload : []);
    } catch {
      setWeeks([]);
    } finally {
      setLoading(false);
    }
  };

  const active = useMemo(
    () => weeks.find((item) => item.week === activeWeek) ?? weeks.find((item) => item.status === 'active') ?? weeks[0],
    [weeks, activeWeek],
  );

  useEffect(() => {
    if (active) setParticipantsInput(String(active.participants));
  }, [active?.week, active?.participants]);

  /** 该周 7 个日期；默认选中「最新一份已配置快照」的日期，否则周一 */
  const weekDates = useMemo(() => (active ? weekDatesOf(active.startDate) : []), [active]);

  useEffect(() => {
    if (!active) return;
    const configured = active.boards[board].daily.map((item) => item.date);
    setActiveDate(configured.length ? configured[configured.length - 1] : weekDates[0]);
    // 切换周时保留榜单 Tab，重置筛选
    setNationalityFilter('all');
    setKeyword('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.week]);

  const snapshot: DailySnapshot | undefined = useMemo(
    () => active?.boards[board].daily.find((item) => item.date === activeDate),
    [active, board, activeDate],
  );

  const nationalities = useMemo(
    () => Array.from(new Set((snapshot?.entries ?? []).map((entry) => entry.nationality))),
    [snapshot],
  );

  const filteredEntries = useMemo(() => {
    const entries = snapshot?.entries ?? [];
    return entries.filter((entry) => {
      if (nationalityFilter !== 'all' && entry.nationality !== nationalityFilter) return false;
      if (!keyword.trim()) return true;
      const text = keyword.trim().toLowerCase();
      return entry.nickname.toLowerCase().includes(text) || String(entry.userId).includes(text);
    });
  }, [snapshot, keyword, nationalityFilter]);

  /** 已结束周仅查看 */
  const editable = active?.status !== 'ended';

  const openEdit = (entry: LeaderboardEntry) => {
    setEditForm({
      nickname: entry.nickname,
      maskName: entry.maskName,
      nationality: entry.nationality,
      trades: String(entry.trades),
      winRate: String(entry.winRate),
      profitUsd: String(entry.profitUsd),
      amountUsd: String(entry.amountUsd),
    });
    setEditState({ mode: 'edit', rank: entry.rank });
    setEditError('');
  };

  const openAdd = () => {
    const nextRank = (snapshot?.entries.length ?? 0) + 1;
    setEditForm({ nickname: '', maskName: true, nationality: '', trades: '', winRate: '', profitUsd: '', amountUsd: '' });
    setEditState({ mode: 'add', rank: nextRank });
    setEditError('');
  };

  const submitEdit = async () => {
    if (!editState || !active || !activeDate) return;
    const trades = Math.trunc(Number(editForm.trades));
    const winRate = Number(editForm.winRate);
    const profitUsd = Number(editForm.profitUsd);
    const amountUsd = Number(editForm.amountUsd);
    if (!editForm.nickname.trim()) return setEditError('展示昵称必填');
    if (!editForm.nationality.trim()) return setEditError('国籍必填');
    if (!Number.isFinite(trades) || trades < 0) return setEditError('本周笔数需为不小于 0 的整数');
    if (!Number.isFinite(winRate) || winRate < 0 || winRate > 100) return setEditError('胜率需为 0-100 之间的数字');
    if (!Number.isFinite(profitUsd) || profitUsd < 0) return setEditError('本周盈利(USD) 需为不小于 0 的数字');
    if (!Number.isFinite(amountUsd) || amountUsd < 0) return setEditError('本周交易额(USD) 需为不小于 0 的数字');
    const patch = {
      nickname: editForm.nickname.trim(),
      maskName: editForm.maskName,
      nationality: editForm.nationality.trim(),
      trades,
      winRate,
      profitUsd,
      amountUsd,
    };
    // 单条编辑/新增复用「导入日终快照」接口：整份覆盖 (week, board, date) 快照
    const baseEntries = snapshot?.entries ?? [];
    const merged: LeaderboardEntry[] =
      editState.mode === 'edit'
        ? baseEntries.map((entry) => (entry.rank === editState.rank ? { ...entry, ...patch } : entry))
        : [...baseEntries, { rank: editState.rank, userId: Math.max(0, ...baseEntries.map((item) => item.userId)) + 1, ...patch }];
    // 仅提交后端白名单字段（全局 ValidationPipe 开启 forbidNonWhitelisted）
    const entries = merged.map((entry) => ({
      rank: entry.rank,
      userId: entry.userId,
      nickname: entry.nickname,
      nationality: entry.nationality,
      trades: entry.trades,
      winRate: entry.winRate,
      profitUsd: entry.profitUsd,
      amountUsd: entry.amountUsd,
      maskName: entry.maskName,
    }));
    try {
      // 接口：POST /api/admin/frontend-config/leaderboards/import-daily（week 为 ISO 周标签，(week,board,date) 幂等覆盖）
      const response = await apiClient.post('/api/admin/frontend-config/leaderboards/import-daily', {
        week: weekLabelOfDate(activeDate),
        board,
        date: activeDate,
        entries,
      });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response, '保存失败，请重试'));
      setEditState(null);
      await fetchWeeks();
      setToast({
        message:
          editState.mode === 'edit'
            ? `${active.week} ${dayLabelOf(activeDate)}（${activeDate}）第 ${editState.rank} 名已更新`
            : `已写入 ${active.week} ${dayLabelOf(activeDate)} 快照（${editState.rank} 名）`,
        type: 'success',
      });
    } catch (error) {
      setToast({ message: extractMessage(error, '保存失败，请重试'), type: 'error' });
    }
  };

  /** 下载导入模板（CSV，Excel 直接打开）：含数据日期列，支持一次整理多周多天 */
  const downloadTemplate = () => {
    const example = ['2026-W45', '2026-11-02', 1, 1004, 'P***D', '越南', 232, 74.2, 2410.5, 52300, '是'];
    const csv =
      '\uFEFF' +
      [TEMPLATE_HEADER, example]
        .map((row) => row.map((cell) => `"${String(cell)}"`).join(','))
        .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '本周交易榜导入模板_按日.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file || !active) return;
    try {
      const buffer = await file.arrayBuffer();
      // CSV 需先按 UTF-8 文本解码（SheetJS 二进制读取会把无 BOM 的中文表头按 Latin-1 解出乱码）；
      // Excel 二进制格式按 ArrayBuffer 传入
      const isCsv = /\.csv$/i.test(file.name);
      // 按需加载 xlsx（约 400KB），避免打进主包
      const XLSX = await import('xlsx');
      const workbook = isCsv
        ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''), { type: 'string' })
        : XLSX.read(new Uint8Array(buffer), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
      const { rows: parsedRows, errors } = parseLeaderboardFile(rows);
      const { groups, errors: groupErrors, newWeeks } = groupBySnapshot(parsedRows, weeks, board);
      setImportState({
        fileName: file.name,
        groups,
        totalEntries: parsedRows.length,
        errors: [...errors, ...groupErrors],
        newWeeks,
      });
    } catch {
      setToast({ message: '文件解析失败，请确认为 .xlsx / .xls / .csv 表格文件', type: 'error' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submitImport = async () => {
    if (!importState || !active || importState.errors.length > 0) return;
    const groups = importState.groups.map((group) => ({
      week: group.week,
      board: group.board,
      date: group.date,
      entries: group.entries,
    }));
    try {
      // 目标接口：POST /api/admin/frontend-config/leaderboards/import-daily（backend 已实现，逐组导入、(week,board,date) 幂等覆盖）
      for (const group of groups) {
        const response = await apiClient.post('/api/admin/frontend-config/leaderboards/import-daily', group);
        if (!isSuccessResponse(response)) throw new Error('导入接口返回失败');
      }
      setImportState(null);
      setToast({
        message: `已导入 ${groups.length} 个日终快照 / ${importState.totalEntries} 条数据；前端将按当前时间逐日拉取`,
        type: 'success',
      });
      void fetchWeeks();
    } catch {
      // 导入失败保留预览弹窗，便于修正后重试；不回退本地演示导入
      setToast({ message: '导入失败，请稍后重试', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  /** 新增未来周：调用后端基于现有最大周次顺延一周，成功后刷新列表并定位新周 */
  const addFutureWeek = async () => {
    try {
      // 接口：POST /api/admin/frontend-config/leaderboards/weeks（重复创建返回明确错误信息）
      const response = await apiClient.post('/api/admin/frontend-config/leaderboards/weeks');
      const created = extractData<{ week: string; startDate: string; rangeText: string }>(response);
      if (!created?.week) throw new Error('接口返回为空');
      await fetchWeeks();
      setActiveWeek(created.week);
      setToast({ message: `已新增配置周 ${created.week}（${created.rangeText}），可批量导入每日数据`, type: 'success' });
    } catch (error) {
      setToast({ message: extractMessage(error, '新增失败，请重试'), type: 'error' });
    }
  };

  /** 周状态横幅文案 */
  const weekBanner = active && (
    active.status === 'ended' ? (
      <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
        {active.week}（{active.rangeText}）已结束，数据定格，仅供查看与回溯；如需修正请基于导出台账重新核算。
      </div>
    ) : active.status === 'active' ? (
      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        前端 APP 每日凌晨拉取最新日终快照：下方按周一至周日逐日配置，每日快照为周一至当日累计口径、随周内递增；
        未配置的日期前端自动沿用最近一份已配置快照，无需每日手动更新。
      </div>
    ) : (
      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700">
        {active.week}（{active.rangeText}）为预配置：可一次性导入全周每日数据，前端将于 {active.startDate} 00:00（周一）起每日凌晨自动切换到对应日终快照。
      </div>
    )
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard
          label="进行中周期"
          value={<span className="text-base">{weeks.find((item) => item.status === 'active') ? `${weeks.find((item) => item.status === 'active')!.week}（${weeks.find((item) => item.status === 'active')!.rangeText}）` : '-'}</span>}
          tone="green"
        />
        <StatCard label="配置周数" value={weeks.length.toLocaleString()} tone="blue" />
        <StatCard
          label="本周参与人数"
          value={<span className="text-base">{active ? fmtInt(active.participants) : '-'}</span>}
          tone="violet"
        />
        <StatCard
          label="最近快照更新"
          value={<span className="text-base">{snapshot?.updatedAt ?? '-'}</span>}
          tone="cyan"
        />
      </div>

      {/* 周切换：已结束 / 进行中 / 未生效（未来周预配置） */}
      <div className="flex flex-wrap items-center gap-2">
        {weeks.map((item) => {
          const activeItem = item.week === active?.week;
          return (
            <button
              key={item.week}
              type="button"
              onClick={() => setActiveWeek(item.week)}
              className={`rounded-md border px-3 py-2 text-left transition ${
                activeItem ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className={`text-sm ${activeItem ? 'font-semibold text-blue-700' : 'text-slate-700'}`}>
                {item.week}（{item.rangeText}）
              </div>
              <div className="mt-1"><StatusBadge tone={weekStatusTone[item.status]}>{weekStatusText[item.status]}</StatusBadge></div>
            </button>
          );
        })}
        <Button className="h-9" onClick={() => void addFutureWeek()}>
          <Plus className="h-4 w-4" />
          新增未来周
        </Button>
      </div>

      {weekBanner}

      {active && (
        <>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="divide-y divide-slate-100">
              <InfoField label="数据周期" value={`${active.week}（${active.rangeText}）· 前端按日拉取日终快照`} />
              <div className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <div className="text-xs text-slate-400">参与人数（前端「人数」展示字段）</div>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      className={`${fieldClass} h-8 w-40`}
                      value={participantsInput}
                      disabled
                    />
                    <span className="text-xs text-slate-400">暂不支持在线操作（后端接口未开放，仅可查看）</span>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-400">
                  当前选中快照更新：{snapshot ? `${snapshot.date} ${snapshot.updatedAt}（${snapshot.updater}）` : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* 三榜单切换（与前端 APP 一致：胜率 / 盈利 / 金额） */}
          <div className="flex flex-wrap gap-2">
            {BOARDS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setBoard(key);
                  setNationalityFilter('all');
                }}
                className={`rounded-md border px-3 py-2 text-sm transition ${
                  key === board
                    ? 'border-blue-500 bg-blue-50 font-medium text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {boardKeyText[key]}
              </button>
            ))}
          </div>

          {/* 日终快照切换：周一至周日，已配置/未配置 */}
          <div className="flex flex-wrap gap-2">
            {weekDates.map((date) => {
              const hasData = active.boards[board].daily.some((item) => item.date === date);
              const activeItem = date === activeDate;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => {
                    setActiveDate(date);
                    setNationalityFilter('all');
                    setKeyword('');
                  }}
                  className={`rounded-md border px-2.5 py-1.5 text-left transition ${
                    activeItem ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className={`text-xs ${activeItem ? 'font-semibold text-blue-700' : 'text-slate-700'}`}>
                    {dayLabelOf(date)} {date.slice(5)}
                  </div>
                  <div className="mt-1">
                    <span className={`inline-block h-1.5 w-1.5 rounded-full ${hasData ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    <span className={`ml-1 text-[10px] ${hasData ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {hasData ? '已配置' : '未配置'}
                    </span>
                  </div>
                </button>
              );
            })}
            <div className="flex items-center px-1 text-[10px] text-slate-400">
              绿点 = 已配置日终快照；前端按当前日期展示 ≤ 当日的最新一份
            </div>
          </div>

          {/* 筛选条 + 导入/模板/新增（独立筛选条排版，与其他列表页一致） */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={`${fieldClass} w-56`}
              placeholder="搜索昵称 / UID"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <select
              className={`${fieldClass} w-40 bg-white`}
              value={nationalityFilter}
              onChange={(event) => setNationalityFilter(event.target.value)}
            >
              <option value="all">全部国籍</option>
              {nationalities.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <span className="text-xs text-slate-400">
              筛选出 {filteredEntries.length}/{snapshot?.entries.length ?? 0} 条
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Button onClick={downloadTemplate}>
                <Download className="h-4 w-4" />
                下载导入模板
              </Button>
              <Button variant="primary" onClick={() => fileRef.current?.click()} disabled={!editable}>
                <FileUp className="h-4 w-4" />
                导入榜单数据（按日）
              </Button>
              <Button onClick={openAdd} disabled={!editable}>
                <Plus className="h-4 w-4" />
                添加一条
              </Button>
              <Button onClick={() => void fetchWeeks()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(event) => void onPickFile(event.target.files?.[0])}
          />

          <DataTable
            loading={loading}
            rows={filteredEntries}
            rowKey={(row) => row.rank}
            emptyText={
              snapshot
                ? `暂无数据：可下载模板整理后「导入榜单数据（按日）」，或「添加一条」手动录入 ${activeDate} 快照`
                : '该日暂无日终快照：前端将沿用最近一份已配置快照；可导入或手动录入该日数据'
            }
            columns={[
              { key: 'rank', title: '排名', frozen: 'left', render: (row) => <span className="font-semibold">#{row.rank}</span> },
              {
                key: 'user',
                title: '用户',
                frozen: 'left',
                render: (row) => (
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-slate-950">{row.nickname}</span>
                      {row.maskName && <StatusBadge tone="slate">匿名</StatusBadge>}
                    </div>
                    <div className="text-xs text-slate-500">UID {row.userId}</div>
                  </div>
                ),
              },
              { key: 'nationality', title: '国籍', render: (row) => row.nationality },
              { key: 'trades', title: '本周笔数', render: (row) => fmtInt(row.trades) },
              { key: 'winRate', title: '胜率', render: (row) => <span className="text-slate-800">{row.winRate.toFixed(1)}%</span> },
              { key: 'profit', title: '本周盈利（USD）', render: (row) => <span className="font-medium text-emerald-700">{fmtUsd(row.profitUsd)}</span> },
              { key: 'amount', title: '本周交易额（USD）', render: (row) => fmtUsd(row.amountUsd) },
              {
                key: 'mask',
                title: '前端展示',
                render: (row) => (
                  <StatusBadge tone={row.maskName ? 'blue' : 'slate'}>{row.maskName ? '匿名昵称' : '完整昵称'}</StatusBadge>
                ),
              },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (row) => (
                  <Button className="h-8 px-2 text-xs" onClick={() => openEdit(row)} disabled={!editable}>
                    <Pencil className="h-3.5 w-3.5" />
                    编辑
                  </Button>
                ),
              },
            ]}
          />

          <p className="text-xs text-slate-500">
            口径提醒：榜单为周维度（周一为起点）+ 日终快照（前端 APP 每日凌晨拉取「≤ 当日的最新一份」，未配置日期沿用最近一份）；
            每日快照为周一至当日累计值、随周内递增；胜率需凑满 20 笔交易且平局计入分母；交易额度统一 USD 展示；
            榜单数据由运营批量导入/修正，奖池发放走线下流程。
          </p>
        </>
      )}

      {/* 编辑 / 新增单条（针对当前选中的日终快照） */}
      {editState && active && activeDate && (
        <Modal
          title={`${boardKeyText[board]} · ${dayLabelOf(activeDate)} ${activeDate} · ${editState.mode === 'edit' ? `编辑第 ${editState.rank} 名` : `新增第 ${editState.rank} 名`}`}
          onClose={() => setEditState(null)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setEditState(null)}>取消</Button>
              <Button variant="primary" onClick={submitEdit}>保存</Button>
            </>
          }
        >
          <div className="grid gap-3 text-sm text-slate-600">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-500">展示昵称（支持匿名格式）</label>
                <input className={fieldClass} value={editForm.nickname} onChange={(event) => setEditForm({ ...editForm, nickname: event.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">国籍</label>
                <input className={fieldClass} value={editForm.nationality} onChange={(event) => setEditForm({ ...editForm, nationality: event.target.value })} placeholder="如：越南" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">本周笔数（周一至今累计）</label>
                <input className={fieldClass} value={editForm.trades} onChange={(event) => setEditForm({ ...editForm, trades: event.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">胜率（%）</label>
                <input className={fieldClass} value={editForm.winRate} onChange={(event) => setEditForm({ ...editForm, winRate: event.target.value })} placeholder="0 - 100" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">本周盈利（USD）</label>
                <input className={fieldClass} value={editForm.profitUsd} onChange={(event) => setEditForm({ ...editForm, profitUsd: event.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">本周交易额（USD）</label>
                <input className={fieldClass} value={editForm.amountUsd} onChange={(event) => setEditForm({ ...editForm, amountUsd: event.target.value })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={editForm.maskName}
                onChange={(event) => setEditForm({ ...editForm, maskName: event.target.checked })}
                className="h-4 w-4"
              />
              前端匿名展示昵称（隐藏中间字符）
            </label>
            {editError && <p className="text-xs text-rose-600">{editError}</p>}
          </div>
        </Modal>
      )}

      {/* 导入预览与确认：按周 × 日期分组 */}
      {importState && active && (
        <Modal
          title={`导入榜单数据（按日） · ${boardKeyText[board]}`}
          onClose={() => setImportState(null)}
          widthClass="max-w-3xl"
          footer={
            <>
              <Button onClick={() => setImportState(null)}>取消</Button>
              <Button
                variant="primary"
                onClick={submitImport}
                disabled={importState.errors.length > 0 || importState.groups.length === 0}
              >
                确认导入（{importState.groups.length} 个日终快照 / {importState.totalEntries} 条）
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div className="flex items-center justify-between">
              <div>文件：<span className="font-medium text-slate-800">{importState.fileName}</span></div>
              <div className="text-xs text-slate-400">
                {importState.groups.length} 个快照 · {importState.totalEntries} 条数据 · {importState.errors.length} 条错误
              </div>
            </div>
            {importState.newWeeks.length > 0 && (
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                以下周尚未配置，导入时将自动创建（状态：未生效）：{importState.newWeeks.join('、')}
              </div>
            )}
            {importState.errors.length > 0 && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-600">
                {importState.errors.slice(0, 6).map((error) => <p key={error}>{error}</p>)}
                {importState.errors.length > 6 && <p>…共 {importState.errors.length} 条错误，请修正后重新上传</p>}
              </div>
            )}
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border border-slate-200 p-2">
              {importState.groups.map((group) => (
                <div key={`${group.week}|${group.date}`} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{group.week} · {group.dayLabel} {group.date}</span>
                  <span className="text-slate-400">{group.entries.length} 条（#1 {group.entries[0]?.nickname ?? '-'}）</span>
                </div>
              ))}
              {importState.groups.length === 0 && <div className="text-xs text-slate-400">未解析到有效快照数据</div>}
            </div>
            <p className="text-xs text-slate-400">
              导入将按「周 × 数据日期」写入日终快照并覆盖对应日期的原数据，随后同步到前端展示（前端按当前时间逐日拉取）。
            </p>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
