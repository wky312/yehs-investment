// 月營收分析：1:1 重現「營收分析.xlsx」的欄位與摘要表邏輯。
// 單位一律沿用輸入（頁面傳入「億元」）。

export interface MonthRev {
  ym: string; // 'YYYY-MM'
  rev: number | null;
}

export interface RevRow {
  ym: string;
  year: number;
  month: number;
  rev: number | null;
  mom: number | null; // %
  yoy: number | null; // %
  cumYoy: number | null; // 今年累計 vs 去年同期累計 %
  doubleUp: boolean; // MOM>0 且 YOY>0
  newHigh: boolean; // >= 視窗內歷史最高
  ma3: number | null;
  ma12: number | null;
  tl: number | null; // 趨勢線
  p2: number | null;
  p1: number | null;
  m1: number | null;
  m2: number | null;
}

export interface RevenueAnalysis {
  rows: RevRow[]; // 只含顯示視窗（start 之後）
  slope: number;
  intercept: number;
  sd: number;
  years: number[]; // 季節性矩陣用：最新年在前，最多 5 年
  seasonal: Record<number, (number | null)[]>; // year -> 12 個月營收
  annualGrowth: Record<number, number | null>; // year -> 全年合計/前年全年 -1（%），需兩年皆滿 12 個月
  curYear: number;
  cumThisYear: (number | null)[]; // 12 個月，今年累增 %
  cumLastYear: (number | null)[]; // 12 個月，去年累增 %
  cagr: { label: string; years: number; start: number | null; end: number | null; startYm: string; endYm: string; rate: number | null }[];
  latest: RevRow | null;
  doubleUpStreak: number;
  channelZ: number | null; // 最新月營收位於趨勢線幾個 SD
}

const ymParse = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return { y, m };
};
const ymIndex = (ym: string) => {
  const { y, m } = ymParse(ym);
  return y * 12 + (m - 1);
};
const ymFromIndex = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;

/** 把資料補成連續月份（缺月為 null） */
export function toContinuous(data: MonthRev[]): MonthRev[] {
  if (!data.length) return [];
  const map = new Map(data.map((d) => [d.ym, d.rev]));
  const idx = data.map((d) => ymIndex(d.ym));
  const lo = Math.min(...idx);
  const hi = Math.max(...idx);
  const out: MonthRev[] = [];
  for (let i = lo; i <= hi; i++) {
    const ym = ymFromIndex(i);
    out.push({ ym, rev: map.get(ym) ?? null });
  }
  return out;
}

const pct = (a: number | null, b: number | null) =>
  a == null || b == null || b === 0 ? null : ((a - b) / b) * 100;

function avg(arr: (number | null)[]): number | null {
  if (arr.some((v) => v == null)) return null;
  return (arr as number[]).reduce((s, v) => s + v, 0) / arr.length;
}

/** Excel XIRR 兩筆現金流的解析解：(end/start)^(365/天數) - 1 */
export function xirr2(start: number, end: number, startYm: string, endYm: string): number | null {
  if (!(start > 0) || !(end > 0)) return null;
  const d0 = Date.UTC(ymParse(startYm).y, ymParse(startYm).m - 1, 1);
  const d1 = Date.UTC(ymParse(endYm).y, ymParse(endYm).m - 1, 1);
  const days = (d1 - d0) / 86400000;
  if (days <= 0) return null;
  return Math.pow(end / start, 365 / days) - 1;
}

/**
 * @param all 所有可取得的月營收（可含 start 之前的月份，用來算 YOY/12M 均）
 * @param startYm 顯示與回歸視窗的起始月
 */
export function analyzeRevenue(all: MonthRev[], startYm: string): RevenueAnalysis {
  const full = toContinuous(all);
  const fIdx = new Map(full.map((d, i) => [d.ym, i]));
  const at = (i: number) => (i >= 0 && i < full.length ? full[i].rev : null);
  const startI = Math.max(0, full.findIndex((d) => ymIndex(d.ym) >= ymIndex(startYm)));

  // 1) 基本欄位
  const rows: RevRow[] = [];
  let runMax = -Infinity;
  for (let i = startI; i < full.length; i++) {
    const { ym, rev } = full[i];
    const { y, m } = ymParse(ym);
    const mom = pct(rev, at(i - 1));
    const yoy = pct(rev, at(i - 12));
    // 累計：今年 1..m 月 vs 去年 1..m 月
    const thisYTD: (number | null)[] = [];
    const lastYTD: (number | null)[] = [];
    for (let k = 1; k <= m; k++) {
      const a = fIdx.get(`${y}-${String(k).padStart(2, '0')}`);
      const b = fIdx.get(`${y - 1}-${String(k).padStart(2, '0')}`);
      thisYTD.push(a == null ? null : full[a].rev);
      lastYTD.push(b == null ? null : full[b].rev);
    }
    const sA = thisYTD.every((v) => v != null) ? (thisYTD as number[]).reduce((s, v) => s + v, 0) : null;
    const sB = lastYTD.every((v) => v != null) ? (lastYTD as number[]).reduce((s, v) => s + v, 0) : null;
    if (rev != null) runMax = Math.max(runMax, rev);
    rows.push({
      ym, year: y, month: m, rev, mom, yoy,
      cumYoy: pct(sA, sB),
      doubleUp: mom != null && yoy != null && mom > 0 && yoy > 0,
      newHigh: rev != null && rev >= runMax,
      ma3: i >= 2 ? avg([at(i - 2), at(i - 1), at(i)]) : null,
      ma12: i >= 11 ? avg(Array.from({ length: 12 }, (_, k) => at(i - 11 + k))) : null,
      tl: null, p2: null, p1: null, m1: null, m2: null,
    });
  }

  // 2) 趨勢通道：ItemNo 1..n 線性回歸（SLOPE/INTERCEPT），殘差 STDEVP
  const pts = rows.map((r, k) => [k + 1, r.rev] as const).filter((p) => p[1] != null) as [number, number][];
  let slope = 0, intercept = 0, sd = 0;
  if (pts.length >= 2) {
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n;
    const my = pts.reduce((s, p) => s + p[1], 0) / n;
    const sxy = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
    const sxx = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    slope = sxy / sxx;
    intercept = my - slope * mx;
    sd = Math.sqrt(pts.reduce((s, p) => s + (p[1] - (slope * p[0] + intercept)) ** 2, 0) / n);
    rows.forEach((r, k) => {
      const tl = slope * (k + 1) + intercept;
      r.tl = tl; r.p2 = tl + 2 * sd; r.p1 = tl + sd; r.m1 = tl - sd; r.m2 = tl - 2 * sd;
    });
  }

  // 3) 季節性矩陣（近 5 年）與累增
  const revOf = (y: number, m: number) => {
    const i = fIdx.get(`${y}-${String(m).padStart(2, '0')}`);
    return i == null ? null : full[i].rev;
  };
  const lastRow = [...rows].reverse().find((r) => r.rev != null) ?? null;
  const curYear = lastRow ? lastRow.year : new Date().getFullYear();
  const firstYear = rows.length ? rows[0].year : curYear;
  const years: number[] = [];
  for (let y = curYear; y >= Math.max(firstYear, curYear - 4); y--) years.push(y);
  const seasonal: Record<number, (number | null)[]> = {};
  for (const y of years) seasonal[y] = Array.from({ length: 12 }, (_, k) => revOf(y, k + 1));

  const annualGrowth: Record<number, number | null> = {};
  const yearSum = (y: number) => {
    const v = Array.from({ length: 12 }, (_, k) => revOf(y, k + 1));
    return v.every((x) => x != null) ? (v as number[]).reduce((s, x) => s + x, 0) : null;
  };
  for (const y of years) {
    const a = yearSum(y), b = yearSum(y - 1);
    annualGrowth[y] = a != null && b != null && b !== 0 ? (a / b - 1) * 100 : null;
  }

  const cumOf = (y: number) =>
    Array.from({ length: 12 }, (_, k) => rows.find((r) => r.year === y && r.month === k + 1)?.cumYoy ?? null);
  const cumThisYear = cumOf(curYear);
  const cumLastYear = cumOf(curYear - 1);

  // 4) CAGR：以最近一個「有 12M 均」的 12 月為終點，起點往回 N 年的 12 月
  const decRows = rows.filter((r) => r.month === 12 && r.ma12 != null);
  const endRow = decRows.length ? decRows[decRows.length - 1] : null;
  const cagr = [10, 5, 3].map((n) => {
    const label = `近 ${n} 年`;
    if (!endRow) return { label, years: n, start: null, end: null, startYm: '', endYm: '', rate: null };
    const startYm2 = `${endRow.year - n}-12`;
    const sr = rows.find((r) => r.ym === startYm2);
    const start = sr?.ma12 ?? null;
    return {
      label, years: n, start, end: endRow.ma12, startYm: startYm2, endYm: endRow.ym,
      rate: start != null && endRow.ma12 != null ? xirr2(start, endRow.ma12, startYm2, endRow.ym) : null,
    };
  });

  // 5) 摘要用
  let doubleUpStreak = 0;
  for (let k = rows.length - 1; k >= 0 && rows[k].doubleUp; k--) doubleUpStreak++;
  const channelZ = lastRow && lastRow.tl != null && sd > 0 ? (lastRow.rev! - lastRow.tl) / sd : null;

  return { rows, slope, intercept, sd, years, seasonal, annualGrowth, curYear, cumThisYear, cumLastYear, cagr, latest: lastRow, doubleUpStreak, channelZ };
}

// ---------- 營收趨勢通道：線性 / 對數 可切換 ----------
export type ChannelMode = 'linear' | 'log';
export interface RevChannel {
  mode: ChannelMode;
  tl: (number | null)[]; p2: (number | null)[]; p1: (number | null)[]; m1: (number | null)[]; m2: (number | null)[];
  sd: number; // 線性：元；對數：ln 單位
  z: number | null; // 最新月位於幾個 SD
  r2: number | null; // 擬合度（以原始營收計算，兩種模式可比較）
  oosMape: number | null; // 樣本外誤差：用「最近 12 個月以前」的資料擬合，預測最近 12 個月的平均絕對誤差 %
  monthlyGrowth: number | null; // 對數模式：趨勢隱含的月成長率；線性模式：每月增加金額
}

function fit(pts: [number, number][], mode: ChannelMode) {
  const P = mode === 'log' ? pts.filter((p) => p[1] > 0).map(([x, y]) => [x, Math.log(y)] as [number, number]) : pts;
  const n = P.length;
  if (n < 3) return null;
  const mx = P.reduce((s, p) => s + p[0], 0) / n;
  const my = P.reduce((s, p) => s + p[1], 0) / n;
  const sxy = P.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
  const sxx = P.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const sd = Math.sqrt(P.reduce((s, p) => s + (p[1] - (slope * p[0] + intercept)) ** 2, 0) / n);
  const at = (x: number, k = 0) => {
    const v = slope * x + intercept + k * sd;
    return mode === 'log' ? Math.exp(v) : v;
  };
  return { slope, intercept, sd, at };
}

export function revenueChannel(rows: RevRow[], mode: ChannelMode): RevChannel {
  const pts = rows.map((r, k) => [k + 1, r.rev] as const).filter((p) => p[1] != null) as [number, number][];
  const empty: RevChannel = { mode, tl: [], p2: [], p1: [], m1: [], m2: [], sd: 0, z: null, r2: null, oosMape: null, monthlyGrowth: null };
  const f = fit(pts, mode);
  if (!f) return empty;
  const xs = rows.map((_, k) => k + 1);
  const last = [...pts].reverse()[0];
  const lv = mode === 'log' ? Math.log(last[1]) : last[1];
  const z = f.sd > 0 && (mode === 'linear' || last[1] > 0) ? (lv - (f.slope * last[0] + f.intercept)) / f.sd : null;
  // R²：原始營收對趨勢線
  const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const ssTot = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
  const ssRes = pts.reduce((s, p) => s + (p[1] - f.at(p[0])) ** 2, 0);
  // 樣本外：前段擬合，預測最後 12 個月
  let oosMape: number | null = null;
  if (pts.length >= 48) {
    const train = pts.slice(0, -12), test = pts.slice(-12);
    const g = fit(train, mode);
    if (g) oosMape = (test.reduce((s, p) => s + Math.abs(g.at(p[0]) / p[1] - 1), 0) / test.length) * 100;
  }
  return {
    mode, sd: f.sd, z,
    tl: xs.map((x) => f.at(x)), p2: xs.map((x) => f.at(x, 2)), p1: xs.map((x) => f.at(x, 1)),
    m1: xs.map((x) => f.at(x, -1)), m2: xs.map((x) => f.at(x, -2)),
    r2: ssTot > 0 ? 1 - ssRes / ssTot : null,
    oosMape,
    monthlyGrowth: mode === 'log' ? (Math.exp(f.slope) - 1) * 100 : f.slope,
  };
}
