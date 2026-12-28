// 公開資訊觀測站：全市場月營收彙總表（單位千元 → 轉成元）
import { get } from '../lib/http';
import { num } from '../lib/util';

const MK = { twse: 'sii', tpex: 'otc', emerging: 'rotc' } as const;
const dec = new TextDecoder('big5');

/** 回傳 id → 當月營收（元）；該月尚未有資料回傳空 Map */
export async function monthRevenue(market: keyof typeof MK, year: number, month: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const part of [0, 1]) { // 0＝國內公司、1＝外國公司（KY）
    const r = await get(`https://mopsov.twse.com.tw/nas/t21/${MK[market]}/t21sc03_${year - 1911}_${month}_${part}.html`);
    if (!r.ok) continue;
    const html = dec.decode(await r.arrayBuffer());
    const re = /<tr align=right><td align=center>(\d{4})<\/td><td align=left>[^<]*<\/td><td nowrap>\s*([\d,-]+)<\/td>/g;
    for (let m; (m = re.exec(html)); ) {
      const v = num(m[2]);
      if (v != null) out.set(m[1], v * 1000);
    }
  }
  return out;
}
