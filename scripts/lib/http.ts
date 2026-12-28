// 對公開行情端點的節流抓取：每個主機各自排隊、間隔固定秒數，失敗重試。
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const queues = new Map<string, Promise<unknown>>();
const GAP: Record<string, number> = {
  'www.twse.com.tw': 2200,
  'www.tpex.org.tw': 1500,
  'mopsov.twse.com.tw': 2500, // 連續太快會被暫時擋 15 分鐘
  'api.finmindtrade.com': 6100, // 免費版 600 次／小時
};
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function raw(url: string, headers: Record<string, string>, tries = 4): Promise<Response> {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(60000) });
      if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`);
      // 本體也在重試範圍內讀完（逾時常發生在下載本體時）
      const body = await r.arrayBuffer();
      return new Response(body, { status: r.status, headers: r.headers });
    } catch (e: any) {
      if (k >= tries) throw new Error(`${url} 失敗：${e.message}`);
      await sleep(5000 * k);
    }
  }
}

/** 同一主機的請求依序送出、彼此間隔 GAP 毫秒 */
export function get(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const host = new URL(url).host;
  const prev = queues.get(host) ?? Promise.resolve();
  const p = prev.then(async () => {
    try { return await raw(url, headers); } finally { await sleep(GAP[host] ?? 1000); }
  });
  queues.set(host, p.catch(() => undefined));
  return p;
}
export const getJson = async (url: string, headers: Record<string, string> = {}) => (await get(url, headers)).json();
