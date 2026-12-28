// 由庫存計算選股快照 data/screen.json
// 用法：npx tsx scripts/build-snapshot.ts [data/store.json.gz] [data/screen.json]
import { writeFileSync } from 'node:fs';
import { loadStore, barsOf } from './lib/store';
import { screenRow, type ScreenRow } from '../src/calc/screenRow';
import { log } from './lib/util';

const s = loadStore(process.argv[2] ?? 'data/store.json.gz');
const OUT = process.argv[3] ?? 'data/screen.json';
const t0 = Date.now();
const rows: ScreenRow[] = [];
for (const [id, inf] of Object.entries(s.info)) {
  try {
    rows.push(screenRow({
      id, name: inf.n, market: inf.m, industry: inf.i,
      revenue: Object.entries(s.rev[id] ?? {}).map(([ym, rev]) => ({ ym, rev })),
      bars: barsOf(s, id),
      divs: (s.div[id] ?? []).map(([date, before, after]) => ({ date, before, after })),
    }));
  } catch (e: any) {
    log(`${id} 計算失敗：${e.message}`);
  }
}
rows.sort((a, b) => (a.id < b.id ? -1 : 1));
// 欄位名只寫一次，資料用陣列，檔案小一半
const cols = Object.keys(rows[0]) as (keyof ScreenRow)[];
const count = (k: 'date' | 'ym') => {
  const c = new Map<string, number>();
  for (const r of rows) if (r[k]) c.set(r[k]!, (c.get(r[k]!) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
const out = {
  v: 1, built: new Date().toISOString(),
  asOf: s.days[s.days.length - 1], revAsOf: count('ym'),
  cols, rows: rows.map((r) => cols.map((k) => r[k])),
};
writeFileSync(OUT, JSON.stringify(out));
log(`快照 ${rows.length} 檔，資料日 ${out.asOf}、營收月 ${out.revAsOf}，耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
