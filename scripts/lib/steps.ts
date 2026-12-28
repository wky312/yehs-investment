// 回補與每日更新共用的步驟
import { twseDay, twseDivs } from '../sources/twse';
import { tpexDay, tpexDivs } from '../sources/tpex';
import { monthRevenue } from '../sources/mops';
import * as fm from '../sources/finmind';
import { putBar, putBars, putDivs, putRev, KEEP_FROM, REV_FROM, type Store } from './store';
import { addDays, log } from './util';

export async function syncInfo(s: Store) {
  const rows = await fm.info();
  if (rows.length < 1500) throw new Error(`股票清單異常：只有 ${rows.length} 檔`);
  const before = new Set(Object.keys(s.info));
  s.info = Object.fromEntries(rows.map((r) => [r.id, { n: r.name, m: r.market, i: r.industry }]));
  const added = rows.filter((r) => !before.has(r.id)).map((r) => r.id);
  log(`股票清單 ${rows.length} 檔，新增 ${before.size ? added.length : 0} 檔`);
  return added;
}

/** 逐日抓上市＋上櫃日成交（兩個主機並行）；回傳實際寫入的交易日 */
export async function syncDays(s: Store, from: string, to: string, onDay?: (d: string) => void) {
  const done: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = new Date(d + 'T00:00:00Z').getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const [a, b] = await Promise.all([twseDay(d), tpexDay(d)]);
    if (!a && !b) continue; // 休市
    for (const [m, map] of [['twse', a], ['tpex', b]] as const) {
      if (!map) continue;
      for (const [id, bar] of map) if (s.info[id]?.m === m) putBar(s, id, d, bar);
    }
    done.push(d);
    log(`日成交 ${d}：上市 ${a?.size ?? 0}、上櫃 ${b?.size ?? 0}`);
    onDay?.(d);
  }
  return done;
}

/** 期間內上市＋上櫃除權息；長區間自動按年切 */
export async function syncDivs(s: Store, from: string, to: string) {
  let n = 0;
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    const a = y === Number(from.slice(0, 4)) ? from : `${y}-01-01`;
    const b = y === Number(to.slice(0, 4)) ? to : `${y}-12-31`;
    const [x, z] = await Promise.all([twseDivs(a, b), tpexDivs(a, b)]);
    for (const map of [x, z]) for (const [id, recs] of map) if (s.info[id]) { putDivs(s, id, recs); n += recs.length; }
  }
  log(`除權息 ${from}～${to}：${n} 筆`);
}

/** 月營收：指定月份清單 × 三個市場 */
export async function syncRevenue(s: Store, yms: string[]) {
  for (const ym of yms) {
    if (ym < REV_FROM) continue;
    const [y, m] = ym.split('-').map(Number);
    let n = 0;
    for (const mk of ['twse', 'tpex'] as const) {
      const map = await monthRevenue(mk, y, m);
      for (const [id, v] of map) if (s.info[id]) { putRev(s, id, ym, v); n++; }
    }
    log(`月營收 ${ym}：${n} 檔`);
  }
}

/** FinMind 逐檔補：日 K、除權息、（可選）營收 */
export async function fetchStock(s: Store, id: string, what: { px?: boolean; div?: boolean; rev?: boolean }) {
  if (what.px) putBars(s, id, (await fm.price(id, KEEP_FROM)).map((b) => ({ ...b })));
  if (what.div) putDivs(s, id, await fm.dividend(id, KEEP_FROM));
  if (what.rev) for (const [ym, v] of await fm.revenue(id, `${REV_FROM}-01`)) putRev(s, id, ym, v);
}

export function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
