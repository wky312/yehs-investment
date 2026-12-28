// 櫃買中心：上櫃全市場日成交、除權息
import { getJson } from '../lib/http';
import { num, toIso, slash, isCommon } from '../lib/util';
import type { DayBar, DivRec } from '../lib/store';

/** 某日上櫃普通股 OHLCV；非交易日回傳 null（⚠️ 日期必須斜線格式） */
export async function tpexDay(date: string): Promise<Map<string, DayBar> | null> {
  const d = await getJson(`https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${slash(date)}&response=json`);
  const t = d.tables?.[0];
  if (!t?.data?.length) return null;
  if (d.date && toIso(String(d.date)) !== date) return null; // 查無該日時會回最新一日
  const f = (k: string) => t.fields.indexOf(k);
  const [iId, iC, iO, iH, iL, iV] = ['代號', '收盤', '開盤', '最高', '最低', '成交股數'].map(f);
  const out = new Map<string, DayBar>();
  for (const r of t.data) {
    const id = String(r[iId]).trim();
    if (!isCommon(id)) continue;
    const c = num(r[iC]);
    if (c == null || c <= 0) continue;
    out.set(id, { o: num(r[iO]) ?? c, h: num(r[iH]) ?? c, l: num(r[iL]) ?? c, c, v: Math.round((num(r[iV]) ?? 0) / 1000) });
  }
  return out;
}

export async function tpexDivs(start: string, end: string): Promise<Map<string, DivRec[]>> {
  const d = await getJson(`https://www.tpex.org.tw/www/zh-tw/bulletin/exDailyQ?startDate=${slash(start)}&endDate=${slash(end)}&response=json`);
  const out = new Map<string, DivRec[]>();
  const t = d.tables?.[0];
  if (!t?.data) return out;
  const f = (k: string) => t.fields.indexOf(k);
  const [iD, iId, iB, iA] = ['除權息日期', '代號', '除權息前收盤價', '除權息參考價'].map(f);
  for (const r of t.data) {
    const id = String(r[iId]).trim();
    const b = num(r[iB]), a = num(r[iA]);
    if (!isCommon(id) || b == null || a == null || !(b > 0) || !(a > 0)) continue;
    if (!out.has(id)) out.set(id, []);
    out.get(id)!.push([toIso(r[iD]), b, a]);
  }
  return out;
}
