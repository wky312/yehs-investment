// 資料源冒煙測試：npx tsx scripts/smoke.ts
import { twseDay, twseDivs } from './sources/twse';
import { tpexDay, tpexDivs } from './sources/tpex';
import { monthRevenue } from './sources/mops';
const a = await twseDay('2026-12-24'); console.log('twse', a?.size, a?.get('2330'));
console.log('twse 休市日', await twseDay('2026-12-25'));
const b = await tpexDay('2026-12-24'); console.log('tpex', b?.size, b?.get('6488'));
console.log('tpex 休市日', (await tpexDay('2026-12-25'))?.size ?? null);
const d1 = await twseDivs('2026-06-01', '2026-06-30'); console.log('上市除權息', d1.size, d1.get('2330'));
const d2 = await tpexDivs('2026-06-01', '2026-06-30'); console.log('上櫃除權息', d2.size, [...d2][0]);
for (const mk of ['twse', 'tpex'] as const) { const r = await monthRevenue(mk, 2026, 11); console.log('月營收', mk, r.size, r.get('2330') ?? r.get('6488')); }
const r14 = await monthRevenue('twse', 2014, 1); console.log('月營收 2014-01', r14.size, r14.get('2330'));
