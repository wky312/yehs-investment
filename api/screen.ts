// 選股快照：每晚由 GitHub Actions 算好上傳到 Release，這裡轉送並快取。
// GET /api/screen
const SRC = 'https://github.com/wky312/yehs-investment/releases/download/data-store/screen.json';

export async function GET(): Promise<Response> {
  try {
    const r = await fetch(SRC, { redirect: 'follow' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return new Response(await r.text(), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        // 每晚更新一次：CDN 快取 30 分鐘，過期後先回舊資料再背景更新
        'cache-control': 'public, s-maxage=1800, stale-while-revalidate=86400',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: '選股資料暫時無法取得，請稍後再試' }), {
      status: 502, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}
