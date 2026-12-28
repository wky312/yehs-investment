// 每個交易日晚上的增量更新（GitHub Actions 執行；本機也可跑）。
// 用法：npx tsx scripts/daily.ts [data/store.json.gz]
import { loadStore, saveStore, prune } from './lib/store';
import { syncInfo, syncDays, syncDivs, syncRevenue, fetchStock, monthsBetween } from './lib/steps';
import { todayTw, addDays, log } from './lib/util';
import { loadEnv } from './lib/env';

loadEnv();
const PATH = process.argv[2] ?? 'data/store.json.gz';
const s = loadStore(PATH);
if (!s.days.length) { console.error('庫存是空的：請先跑 scripts/backfill.ts'); process.exit(1); }
const today = todayTw();
const last = s.days[s.days.length - 1];
log(`庫存最後交易日 ${last}，今天 ${today}`);

// 1. 股票清單；新掛牌的逐檔補歷史（每次最多 40 檔，FinMind 額度有限）
const added = await syncInfo(s);
for (const id of added.slice(0, 40)) {
  try { await fetchStock(s, id, { px: true, div: true, rev: true }); log(`新股 ${id} 已補`); }
  catch (e: any) { log(`新股 ${id} 失敗：${e.message}`); }
}

// 2. 上市上櫃日成交：重抓最近 7 天到今天（同日覆蓋）。
//    不能只從庫存最後一日接著抓：新股回補的資料可能已先寫入較新的日期。
const newDays = await syncDays(s, addDays(last, -7), today);

// 3. 除權息：往前多抓幾天以防公告延遲
await syncDivs(s, addDays(last, -7), today);
// 4. 月營收：重抓最近兩個月（每月 10 日前陸續公布，也會有更正）
const [y, m] = today.split('-').map(Number);
const back = (k: number) => { const t = y * 12 + m - 1 - k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
await syncRevenue(s, monthsBetween(back(2), back(1)));

// 5. 收尾：移除下市（含已不在上市櫃名單者）
prune(s);
delete (s as any).cur; // 舊版興櫃輪詢游標
saveStore(PATH, s);
log(`完成：更新交易日 ${newDays.length ? newDays.join(', ') : '無'}；共 ${Object.keys(s.info).length} 檔`);
