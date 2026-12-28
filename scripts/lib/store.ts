// 全市場原始資料庫存：一個 gzip JSON。
// 每日 K 以「交易日索引」存放，所有股票共用一份 days 日期表。
import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface DayBar { o: number; h: number; l: number; c: number; v: number } // v：張
export type DivRec = [string, number, number]; // 除權息日, 除權息前收盤, 參考價
export type Market = 'twse' | 'tpex' | 'emerging'; // 選股只收上市、上櫃；保留 emerging 以相容舊庫存

export interface Store {
  v: 1;
  updated: string;
  days: string[]; // 已收錄的交易日（遞增）
  info: Record<string, { n: string; m: Market; i: string }>;
  /** [days 索引, 開, 高, 低, 收, 張] */
  px: Record<string, [number, number, number, number, number, number][]>;
  div: Record<string, DivRec[]>;
  rev: Record<string, Record<string, number>>; // ym → 元
}

export const KEEP_FROM = '2019-01-01'; // 日 K 保留起點（乖離率需 260 日均線＋5 年回歸）
export const REV_FROM = '2014-01';

export const emptyStore = (): Store => ({ v: 1, updated: '', days: [], info: {}, px: {}, div: {}, rev: {} });

export function loadStore(path: string): Store {
  if (!existsSync(path)) return emptyStore();
  return JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
}

export function saveStore(path: string, s: Store) {
  s.updated = new Date().toISOString();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, gzipSync(Buffer.from(JSON.stringify(s)), { level: 6 }));
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** 確保日期在 days 表中，回傳索引（日期須依序加入；插入舊日期時會重排索引） */
export function dayIndex(s: Store, date: string): number {
  const n = s.days.length;
  if (!n || date > s.days[n - 1]) { s.days.push(date); return n; }
  const i = s.days.indexOf(date);
  if (i >= 0) return i;
  // 補插較早日期：重建索引
  const all = [...s.days, date].sort();
  const remap = new Map(s.days.map((d, k) => [k, all.indexOf(d)]));
  for (const id in s.px) for (const b of s.px[id]) b[0] = remap.get(b[0])!;
  s.days = all;
  return all.indexOf(date);
}

/** 寫入一檔某日 K（同日覆蓋） */
export function putBar(s: Store, id: string, date: string, b: DayBar) {
  const k = dayIndex(s, date);
  const arr = (s.px[id] ??= []);
  const row: [number, number, number, number, number, number] = [k, r2(b.o), r2(b.h), r2(b.l), r2(b.c), b.v];
  const last = arr[arr.length - 1];
  if (!last || last[0] < k) arr.push(row);
  else {
    const j = arr.findIndex((x) => x[0] >= k);
    if (arr[j][0] === k) arr[j] = row; else arr.splice(j, 0, row);
  }
}

/** 批次寫入一檔的多日 K（用於回補，比逐筆 putBar 快） */
export function putBars(s: Store, id: string, bars: ({ date: string } & DayBar)[]) {
  const sorted = bars.filter((b) => b.date >= KEEP_FROM).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const b of sorted) dayIndex(s, b.date);
  const pos = new Map(s.days.map((d, k) => [d, k]));
  const map = new Map((s.px[id] ?? []).map((r) => [r[0], r]));
  for (const b of sorted) map.set(pos.get(b.date)!, [pos.get(b.date)!, r2(b.o), r2(b.h), r2(b.l), r2(b.c), b.v]);
  s.px[id] = [...map.values()].sort((a, b) => a[0] - b[0]);
}

export function putDivs(s: Store, id: string, recs: DivRec[]) {
  const m = new Map((s.div[id] ?? []).map((d) => [d[0], d]));
  for (const d of recs) if (d[0] >= KEEP_FROM) m.set(d[0], d);
  s.div[id] = [...m.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

export function putRev(s: Store, id: string, ym: string, v: number) {
  if (ym < REV_FROM) return;
  (s.rev[id] ??= {})[ym] = v;
}

/** 移除已下市（不在 info 名單中）的股票 */
export function prune(s: Store) {
  for (const k of ['px', 'div', 'rev'] as const) for (const id in s[k]) if (!s.info[id]) delete s[k][id];
}

/** 給計算用：還原成 Bar 陣列 */
export function barsOf(s: Store, id: string) {
  return (s.px[id] ?? []).map(([k, o, h, l, c, v]) => ({ date: s.days[k], open: o, high: h, low: l, close: c, volume: v * 1000 }));
}
