// 與 David 站輸出交叉比對（需網路與 FINMIND_TOKEN；CROSS_DIR 指向存下的 JSON）
import { it } from 'vitest';
import fs from 'node:fs';
import { adjustBars, coppock, parabolicSar, biasRegression, regressionChannel, Bar } from '../src/calc/technicals';
const dir = process.env.CROSS_DIR;
const T = process.env.FINMIND_TOKEN;
it.skipIf(!dir || !T)('cross-check 2330', async () => {
  const get = async (ds: string, start: string) => (await (await fetch(`https://api.finmindtrade.com/api/v4/data?dataset=${ds}&data_id=2330&start_date=${start}&end_date=2026-12-26`, { headers: { Authorization: `Bearer ${T}` } })).json()).data;
  const px = await get('TaiwanStockPrice', '2005-01-01');
  const dv = await get('TaiwanStockDividendResult', '2005-01-01');
  const raw: Bar[] = px.filter((r: any) => r.close > 0).map((r: any) => ({ date: r.date, open: r.open, high: r.max, low: r.min, close: r.close }));
  const bars = adjustBars(raw, dv.map((d: any) => ({ date: d.date, before: d.before_price, after: d.after_price })));
  const J = (f: string) => JSON.parse(fs.readFileSync(`${dir}/${f}.json`, 'utf8'));
  const cop = coppock(bars.filter(b => b.date >= '2006-12-01'));
  const dc = J('d_cop');
  console.log('coppock ours', cop.coppock.slice(-3).map(v => v?.toFixed(2)), 'david', dc.coppock.slice(-3));
  const sar = parabolicSar(bars.filter(b => b.date >= '2025-12-26'));
  const ds = J('d_sar');
  console.log('sar ours', sar.lastTrend, sar.lastSar.toFixed(2), sar.lastAf, 'david', ds.stats);
  const agree = ds.trend.filter((t: number, i: number) => t === sar.trend[sar.trend.length - ds.trend.length + i]).length;
  console.log('sar trend agreement', agree, '/', ds.trend.length);
  const bi = biasRegression(bars, 260, '2021-01-22')!;
  const db = J('d_bias');
  console.log('bias ours', bi.lastBias.toFixed(2), bi.lastMid.toFixed(2), bi.sd.toFixed(2), 'first', bi.dates[0], 'david', db.stats);
  for (const [f, mode] of [['d_ch', 'diff'], ['d_chl', 'log']] as const) {
    const ch = regressionChannel(bars, '2022-10-03', mode)!;
    const d = J(f);
    console.log('channel', mode, 'ours n', ch.dates.length, 'first price', ch.price[0].toFixed(4), 'mid last', ch.mid.at(-1)!.toFixed(4), 'sd', ch.sd.toFixed(4), '| david n', d.dates.length, d.price[0], d.mid.at(-1), d.stats);
  }
}, 60000);
