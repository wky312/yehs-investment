export const num = (s: unknown): number | null => {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  const t = String(s ?? '').replace(/,/g, '').trim();
  if (!t || t === '--' || t === '---' || t === '----' || t === '-') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
/** '115年01月02日'、'115/01/02'、'20260102' → '2026-01-02' */
export function toIso(s: string): string {
  const t = s.trim();
  let m = t.match(/^(\d{2,3})\D(\d{1,2})\D(\d{1,2})/);
  if (m) return `${Number(m[1]) + 1911}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return t;
}
export const ymd = (d: string) => d.replace(/-/g, '');
export const slash = (d: string) => d.replace(/-/g, '/');
export function addDays(d: string, n: number) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** 台灣時間今天 */
export const todayTw = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
export const isCommon = (id: string) => /^[1-9]\d{3}$/.test(id);
export const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
