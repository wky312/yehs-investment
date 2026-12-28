// 一次性回補全市場資料（可中斷、重跑會從上次進度繼續）。
// 用法：npx tsx scripts/backfill.ts [data/store.json.gz]
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadStore, saveStore, putBars, type Store } from './lib/store';
import { syncInfo, syncDays, syncDivs, syncRevenue, fetchStock, monthsBetween } from './lib/steps';
import { todayTw, addDays, log } from './lib/util';
import { loadEnv } from './lib/env';

loadEnv();
const PATH = process.argv[2] ?? 'data/store.json.gz';
const STATE = PATH.replace(/\.json\.gz$/, '') + '.backfill.json';
const st: { phase: Record<string, boolean>; lastDay?: string; fm: string[]; revDone?: string[] } =
  existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { phase: {}, fm: [] };
const s: Store = loadStore(PATH);
const save = () => { saveStore(PATH, s); writeFileSync(STATE, JSON.stringify(st)); };
const today = todayTw();

async function phase(name: string, fn: () => Promise<void>) {
  if (st.phase[name]) return log(`略過（已完成）：${name}`);
  log(`== ${name}`);
  await fn();
  st.phase[name] = true;
  save();
}

await phase('股票清單', async () => { await syncInfo(s); });

await phase('匯入 twbreadth 日 K 快取', async () => {
  const f = 'data/twbreadth.json.gz';
  if (!existsSync(f)) return log('找不到 data/twbreadth.json.gz，略過（之後改由 FinMind 補）');
  const all: Record<string, [string, number, number, number, number, number][]> = JSON.parse(gunzipSync(readFileSync(f)).toString());
  let n = 0;
  for (const [id, rows] of Object.entries(all)) {
    if (!s.info[id]) continue;
    putBars(s, id, rows.map(([date, o, h, l, c, v]) => ({ date, o, h, l, c, v })));
    n++;
  }
  log(`匯入 ${n} 檔`);
});

await phase('上市上櫃日成交（官方，補到今天）', async () => {
  // 從快取最後一日的隔天開始
  const last = st.lastDay ?? (s.days.length ? s.days[s.days.length - 1] : '2025-12-31');
  let k = 0;
  await syncDays(s, addDays(last, 1), today, (d) => { st.lastDay = d; if (++k % 20 === 0) save(); });
});

await phase('上市上櫃除權息', async () => { await syncDivs(s, '2019-01-01', today); });

// 月營收（觀測站）與 FinMind 逐檔補打不同主機，同時進行
const revenuePhase = phase('月營收（公開資訊觀測站）', async () => {
  const [y, m] = today.split('-').map(Number);
  const lastYm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const done = new Set(st.revDone ?? []);
  for (const ym of monthsBetween('2014-01', lastYm)) {
    if (done.has(ym)) continue;
    await syncRevenue(s, [ym]);
    (st.revDone ??= []).push(ym);
    if (st.revDone.length % 12 === 0) save();
  }
});

const finmindPhase = phase('FinMind 逐檔補（快取缺漏）', async () => {
  const done = new Set(st.fm);
  const todo = Object.keys(s.info).filter((id) => !done.has(id) && !(s.px[id]?.length > 200));
  log(`待補 ${todo.length} 檔（約 ${Math.ceil((todo.length * 2 * 6.1) / 60)} 分鐘）`);
  let k = 0;
  for (const id of todo) {
    try {
      await fetchStock(s, id, { px: true, div: true });
    } catch (e: any) {
      log(`${id} 失敗：${e.message}`);
      if (/upper limit/i.test(e.message)) { log('FinMind 額度用完，存檔後等 1 小時再重跑'); save(); process.exit(2); }
      continue;
    }
    st.fm.push(id);
    if (++k % 40 === 0) { save(); log(`FinMind ${k}/${todo.length}`); }
  }
});
await Promise.all([revenuePhase, finmindPhase]);

// 觀測站沒有營收的（極少數），最後用 FinMind 補
await phase('FinMind 補缺營收', async () => {
  const miss = Object.keys(s.info).filter((id) => !s.rev[id]);
  log(`缺營收 ${miss.length} 檔`);
  for (const id of miss) {
    try { await fetchStock(s, id, { rev: true }); } catch (e: any) { log(`${id} 營收失敗：${e.message}`); }
  }
});

save();
log(`完成：${Object.keys(s.info).length} 檔、${s.days.length} 個交易日（${s.days[0]}～${s.days[s.days.length - 1]}）`);
