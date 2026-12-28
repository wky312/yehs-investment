// 證交所：上市全市場日成交、除權息計算結果
import { getJson } from '../lib/http';
import { num, toIso, ymd, isCommon } from '../lib/util';
import type { DayBar, DivRec } from '../lib/store';

/** 某日上市普通股 OHLCV；非交易日回傳 null */
export async function twseDay(date: string): Promise<Map<string, DayBar> | null> {
  const d = await getJson(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${ymd(date)}&type=ALLBUT0999&response=json`);
  if (d.stat !== 'OK') return null;
  const t = (d.tables ?? []).find((x: any) => x.fields?.includes('證券代號') && x.fields?.includes('最高價'));
  if (!t) return null;
  const f = (k: string) => t.fields.indexOf(k);
  const [iId, iV, iO, iH, iL, iC] = ['證券代號', '成交股數', '開盤價', '最高價', '最低價', '收盤價'].map(f);
  const out = new Map<string, DayBar>();
  for (const r of t.data) {
    const id = String(r[iId]).trim();
    if (!isCommon(id)) continue;
    const c = num(r[iC]);
    if (c == null) continue; // 當日無成交
    out.set(id, { o: num(r[iO]) ?? c, h: num(r[iH]) ?? c, l: num(r[iL]) ?? c, c, v: Math.round((num(r[iV]) ?? 0) / 1000) });
  }
  return out;
}

/** 期間內上市除權息（含權、息） */
export async function twseDivs(start: string, end: string): Promise<Map<string, DivRec[]>> {
  const d = await getJson(`https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=${ymd(start)}&endDate=${ymd(end)}&response=json`);
  const out = new Map<string, DivRec[]>();
  if (d.stat !== 'OK') return out;
  const f = (k: string) => d.fields.indexOf(k);
  const [iD, iId, iB, iA] = ['資料日期', '股票代號', '除權息前收盤價', '除權息參考價'].map(f);
  for (const r of d.data) {
    const id = String(r[iId]).trim();
    const b = num(r[iB]), a = num(r[iA]);
    if (!isCommon(id) || b == null || a == null || !(b > 0) || !(a > 0)) continue;
    if (!out.has(id)) out.set(id, []);
    out.get(id)!.push([toIso(r[iD]), b, a]);
  }
  return out;
}
