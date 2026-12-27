// 摘要燈號：把各指標轉成「佳 / 中性 / 留意」與一句白話。
import type { RevenueAnalysis, RevChannel } from './revenue';
import type { CoppockResult, SarResult, BiasResult, ChannelResult } from './technicals';

export type Level = 'good' | 'mid' | 'bad';
export interface Item {
  group: '營收' | '技術';
  name: string;
  value: string;
  level: Level;
  note: string;
}

const f1 = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
const sig = (z: number) => `${z >= 0 ? '+' : ''}${z.toFixed(2)}σ`;
const lvl = (v: number, good: number, bad: number): Level => (v >= good ? 'good' : v < bad ? 'bad' : 'mid');

export function revenueItems(a: RevenueAnalysis, unit: string, ch: RevChannel): Item[] {
  const out: Item[] = [];
  const L = a.latest;
  if (!L) return out;
  const ym = `${L.year}/${String(L.month).padStart(2, '0')}`;

  if (L.yoy != null) {
    out.push({
      group: '營收', name: `${ym} 單月營收`, value: `${L.rev!.toFixed(2)} ${unit}`,
      level: lvl(L.yoy, 10, -5),
      note: `年增 ${f1(L.yoy)}${L.mom != null ? `，月增 ${f1(L.mom)}` : ''}`,
    });
  } else {
    out.push({ group: '營收', name: `${ym} 單月營收`, value: `${L.rev!.toFixed(2)} ${unit}`, level: 'mid', note: '資料未滿一年，尚無年增率' });
  }

  if (L.cumYoy != null) {
    const last = a.cumLastYear[L.month - 1];
    out.push({
      group: '營收', name: `${L.year} 年累計營收`, value: f1(L.cumYoy), level: lvl(L.cumYoy, 10, -5),
      note: `1–${L.month} 月合計與去年同期相比${last != null ? `；去年同期為 ${f1(last)}` : ''}`,
    });
  }

  if (L.ma3 != null && L.ma12 != null) {
    const d = (L.ma3 / L.ma12 - 1) * 100;
    out.push({
      group: '營收', name: '營收動能', value: d >= 0 ? '3M 均 > 12M 均' : '3M 均 < 12M 均',
      level: d >= 3 ? 'good' : d < -3 ? 'bad' : 'mid',
      note: `近 3 個月平均比近 12 個月平均${d >= 0 ? '高' : '低'} ${Math.abs(d).toFixed(1)}%`,
    });
  }

  if (ch.z != null) {
    const z = ch.z;
    out.push({
      group: '營收', name: `營收趨勢通道（${ch.mode === 'log' ? '對數' : '線性'}）`, value: sig(z), level: z >= 1 ? 'good' : z < -1 ? 'bad' : 'mid',
      note: z >= 1 ? '高於長期趨勢線，成長在加速' : z < -1 ? '低於長期趨勢線，成長落後' : '貼近長期趨勢線',
    });
  }

  const max = Math.max(...a.rows.filter((r) => r.rev != null).map((r) => r.rev!));
  const fromHigh = (L.rev! / max - 1) * 100;
  out.push({
    group: '營收', name: '與歷史高點', value: L.newHigh ? '創新高' : f1(fromHigh),
    level: L.newHigh ? 'good' : fromHigh < -20 ? 'bad' : 'mid',
    note: L.newHigh ? '本月營收為查詢區間最高' : `距查詢區間最高 ${max.toFixed(2)} ${unit}`,
  });

  out.push({
    group: '營收', name: '月增＋年增', value: a.doubleUpStreak ? `連續 ${a.doubleUpStreak} 個月` : '本月未雙增',
    level: a.doubleUpStreak >= 3 ? 'good' : a.doubleUpStreak >= 1 ? 'mid' : 'mid',
    note: '月增與年增同時為正的連續月數',
  });

  const c = a.cagr.filter((x) => x.rate != null);
  if (c.length) {
    const main = a.cagr[1].rate ?? c[c.length - 1].rate!;
    out.push({
      group: '營收', name: `CAGR ${c.map((x) => x.years).join('／')} 年`, value: c.map((x) => (x.rate! * 100).toFixed(1)).join('／') + '%',
      level: lvl(main * 100, 10, 0),
      note: `以 12 月的 12 個月平均營收計算，終點 ${c[0].endYm.replace('-', '/')}`,
    });
  }
  return out;
}

export function techItems(cop: CoppockResult | null, sar: SarResult | null, bias: BiasResult | null, ch: ChannelResult | null): Item[] {
  const out: Item[] = [];
  if (cop && cop.last != null) {
    const level: Level = cop.bullish ? (cop.rising ? 'good' : 'mid') : cop.rising ? 'mid' : 'bad';
    out.push({
      group: '技術', name: 'Coppock 估波（月）', value: cop.last.toFixed(1), level,
      note: `${cop.bullish ? '多頭區' : '空頭區'}，${cop.rising ? '較上月走升' : '較上月走弱'}`,
    });
  }
  if (sar && Number.isFinite(sar.lastSar)) {
    out.push({
      group: '技術', name: 'SAR 趨勢（日）', value: sar.lastTrend > 0 ? '多頭' : '空頭', level: sar.lastTrend > 0 ? 'good' : 'bad',
      note: `${sar.lastTrend > 0 ? '支撐' : '壓力'} ${sar.lastSar.toFixed(2)}，${sar.flipDate} 起轉${sar.lastTrend > 0 ? '多' : '空'}`,
    });
  }
  if (bias) {
    const z = bias.z;
    out.push({
      group: '技術', name: '乖離率（年線 260 日）', value: `${bias.lastBias.toFixed(1)}%`,
      level: z > 1.5 ? 'bad' : z < -1 ? 'good' : 'mid',
      note: `回歸中線 ${bias.lastMid.toFixed(1)}%，位於 ${sig(z)}${z > 1.5 ? '，偏熱' : z < -1 ? '，偏冷' : ''}`,
    });
  }
  if (ch) {
    const z = ch.z;
    out.push({
      group: '技術', name: '股價回歸通道', value: sig(z), level: z > 1 ? 'bad' : z < -1 ? 'good' : 'mid',
      note: z > 1 ? '高於回歸中線 1 個標準差以上，位置偏高' : z < -1 ? '低於回歸中線 1 個標準差以上，位置偏低' : '在通道中段',
    });
  }
  return out;
}

/** 綜合一句話 */
export function verdict(rev: Item[], tech: Item[], a: RevenueAnalysis | null, sar: SarResult | null, ch: ChannelResult | null): string {
  const score = (xs: Item[]) => xs.reduce((s, x) => s + (x.level === 'good' ? 1 : x.level === 'bad' ? -1 : 0), 0);
  const parts: string[] = [];
  if (rev.length) {
    const s = score(rev) / rev.length;
    parts.push(s >= 0.4 ? '營收成長強勁' : s >= 0 ? '營收表現持平' : '營收轉弱');
  }
  if (sar) parts.push(sar.lastTrend > 0 ? '股價趨勢偏多' : '股價趨勢偏空');
  if (ch) parts.push(ch.z > 1 ? '但股價已在通道高檔' : ch.z < -1 ? '股價位於通道低檔' : '股價位置居中');
  let tail = '';
  const revStrong = rev.length && score(rev) / rev.length >= 0.4;
  if (revStrong && ch && ch.z > 1) tail = '，基本面佳但追價要留意。';
  else if (revStrong && ch && ch.z < -1) tail = '，基本面佳、位置相對便宜，值得研究。';
  else if (!revStrong && sar && sar.lastTrend < 0) tail = '，宜等營收或趨勢轉好再說。';
  else tail = '。';
  void a; void tech;
  return parts.join('，') + tail;
}
