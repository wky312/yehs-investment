// FinMind 代理：token 只留在伺服器端；白名單 dataset；回傳精簡欄位；CDN 快取。
// GET /api/finmind?kind=info|revenue|price|dividend&id=2330&start=YYYY-MM-DD

const BASE = 'https://api.finmindtrade.com/api/v4/data';

const KINDS: Record<string, { dataset: string; maxAge: number; needId: boolean }> = {
  info: { dataset: 'TaiwanStockInfo', maxAge: 86400, needId: false },
  revenue: { dataset: 'TaiwanStockMonthRevenue', maxAge: 6 * 3600, needId: true },
  price: { dataset: 'TaiwanStockPrice', maxAge: 3600, needId: true },
  dividend: { dataset: 'TaiwanStockDividendResult', maxAge: 6 * 3600, needId: true },
};

const json = (body: unknown, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge ? `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 4}` : 'no-store',
    },
  });

type Row = Record<string, any>;

function shape(kind: string, rows: Row[]) {
  switch (kind) {
    case 'info': {
      const seen = new Map<string, { id: string; name: string; market: string; industry: string }>();
      for (const r of rows) {
        if (!/^[1-9][0-9A-Z]{3,5}$/.test(r.stock_id)) continue; // 排除 0 開頭 ETF/指數
        if (!seen.has(r.stock_id))
          seen.set(r.stock_id, { id: r.stock_id, name: r.stock_name, market: r.type, industry: r.industry_category });
      }
      return [...seen.values()];
    }
    case 'revenue':
      // date 是公告月；實際營收月份用 revenue_year / revenue_month
      return rows.map((r) => [`${r.revenue_year}-${String(r.revenue_month).padStart(2, '0')}`, r.revenue]);
    case 'price':
      return rows.filter((r) => r.close > 0).map((r) => [r.date, r.open, r.max, r.min, r.close, r.Trading_Volume]);
    case 'dividend':
      return rows.map((r) => [r.date, r.before_price, r.after_price]);
  }
  return rows;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind') ?? '';
  const cfg = KINDS[kind];
  if (!cfg) return json({ error: '不支援的資料類型' }, 400);
  const id = (url.searchParams.get('id') ?? '').trim().toUpperCase();
  if (cfg.needId && !/^[0-9A-Z]{4,6}$/.test(id)) return json({ error: '股票代號格式錯誤' }, 400);
  const start = url.searchParams.get('start') ?? '2000-01-01';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return json({ error: '日期格式錯誤' }, 400);

  const q = new URLSearchParams({ dataset: cfg.dataset });
  if (cfg.needId) { q.set('data_id', id); q.set('start_date', start); }
  const token = process.env.FINMIND_TOKEN;
  try {
    const r = await fetch(`${BASE}?${q}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const body = await r.json();
    if (body.status !== 200) return json({ error: `FinMind：${body.msg ?? '查詢失敗'}` }, 502);
    return json({ data: shape(kind, body.data ?? []) }, 200, cfg.maxAge);
  } catch (e) {
    return json({ error: '資料來源連線失敗，請稍後再試' }, 502);
  }
}
