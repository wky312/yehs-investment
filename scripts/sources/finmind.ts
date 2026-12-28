// FinMind（免費版 600 次／小時；不能一次抓全市場，只能逐檔）
import { getJson } from '../lib/http';
import type { DivRec } from '../lib/store';

const BASE = 'https://api.finmindtrade.com/api/v4/data';
const auth = (): Record<string, string> => (process.env.FINMIND_TOKEN ? { Authorization: `Bearer ${process.env.FINMIND_TOKEN}` } : {});

async function q(dataset: string, params: Record<string, string>) {
  const d = await getJson(`${BASE}?${new URLSearchParams({ dataset, ...params })}`, auth());
  if (d.status !== 200) throw new Error(`FinMind ${dataset}：${d.msg}`);
  return d.data as any[];
}

export interface InfoRow { id: string; name: string; market: 'twse' | 'tpex'; industry: string }
/** 目前掛牌中的上市、上櫃普通股（取每檔最新一筆，排除存託憑證；興櫃不納入選股） */
export async function info(): Promise<InfoRow[]> {
  const rows = await q('TaiwanStockInfo', {});
  const maxDate = rows.reduce((m, r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date > m ? r.date : m), ''); // 指數列的 date 是 'None'
  const best = new Map<string, any>();
  for (const r of rows) {
    if (!/^[1-9]\d{3}$/.test(r.stock_id)) continue;
    const b = best.get(r.stock_id);
    if (!b || r.date > b.date) best.set(r.stock_id, r);
  }
  return [...best.values()]
    .filter((r) => r.date === maxDate && r.industry_category !== '存託憑證' && ['twse', 'tpex'].includes(r.type))
    .map((r) => ({ id: r.stock_id, name: r.stock_name, market: r.type, industry: r.industry_category }));
}

export async function price(id: string, start: string) {
  const rows = await q('TaiwanStockPrice', { data_id: id, start_date: start });
  return rows.filter((r) => r.close > 0).map((r) => ({ date: r.date as string, o: r.open, h: r.max, l: r.min, c: r.close, v: Math.round(r.Trading_Volume / 1000) }));
}
export async function dividend(id: string, start: string): Promise<DivRec[]> {
  const rows = await q('TaiwanStockDividendResult', { data_id: id, start_date: start });
  return rows.filter((r) => r.before_price > 0 && r.after_price > 0).map((r) => [r.date, r.before_price, r.after_price]);
}
export async function revenue(id: string, start: string): Promise<[string, number][]> {
  const rows = await q('TaiwanStockMonthRevenue', { data_id: id, start_date: start });
  return rows.map((r) => [`${r.revenue_year}-${String(r.revenue_month).padStart(2, '0')}`, r.revenue]);
}
