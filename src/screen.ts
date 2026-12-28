// 多條件選股：下載每晚算好的全市場快照，條件在瀏覽器內即時過濾。
import './style.css';
import { initTheme } from './theme';
import type { ScreenRow } from './calc/screenRow';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
initTheme($<HTMLButtonElement>('#theme'));

const MARKET: Record<string, string> = { twse: '上市', tpex: '上櫃', emerging: '興櫃' };

// ---------- 條件定義 ----------
type P = number | string;
type Part = string | { num: true; w?: number; opts: number[] } | { sel: [string, string][] };
interface Filter { key: string; group: '基本盤' | '營收' | '技術'; parts: Part[]; def: P[]; test: (r: ScreenRow, p: P[]) => boolean }
// 數值欄：點一下就展開常用值清單（也可以直接輸入）
const N = (opts: number[], w = 4.5): Part => ({ num: true, w, opts });
const PCT = [-20, -10, 0, 5, 10, 15, 20, 30, 50, 100];
const SIG = [-5, -3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3, 5];
const n = (v: P) => Number(v);
const between = (v: number | null, a: P, b: P) => v != null && v >= n(a) && v <= n(b);

const FILTERS: Filter[] = [
  { key: 'price', group: '基本盤', parts: ['收盤價', N([0, 10, 20, 30, 50, 100, 200, 500], 5), '～', N([50, 100, 200, 300, 500, 1000, 2000, 5000], 5), '元'], def: [10, 1000], test: (r, p) => between(r.close, p[0], p[1]) },
  { key: 'vol', group: '基本盤', parts: ['20 日均量 ≥', N([0, 100, 200, 500, 1000, 2000, 5000, 10000], 5), '張'], def: [200], test: (r, p) => r.vol20 != null && r.vol20 >= n(p[0]) },
  { key: 'val', group: '基本盤', parts: ['20 日均成交值 ≥', N([0.1, 0.3, 0.5, 1, 2, 3, 5, 10, 20, 50]), '億元'], def: [0.5], test: (r, p) => r.val20 != null && r.val20 >= n(p[0]) },

  { key: 'yoy', group: '營收', parts: ['單月營收年增 ≥', N(PCT), '%'], def: [10], test: (r, p) => r.yoy != null && r.yoy >= n(p[0]) },
  { key: 'cum', group: '營收', parts: ['今年累計營收年增 ≥', N(PCT), '%'], def: [10], test: (r, p) => r.cumYoy != null && r.cumYoy >= n(p[0]) },
  { key: 'cross', group: '營收', parts: ['3M 均近', N([1, 2, 3, 4, 6, 12], 3.5), '個月內上穿 12M 均'], def: [3], test: (r, p) => r.cross != null && r.cross <= n(p[0]) - 1 },
  { key: 'm3', group: '營收', parts: ['3M 均比 12M 均高', N([0, 3, 5, 10, 15, 20, 30]), '% 以上'], def: [5], test: (r, p) => r.mom3v12 != null && r.mom3v12 >= n(p[0]) },
  { key: 'dbl', group: '營收', parts: ['雙增（月增＋年增）連續 ≥', N([1, 2, 3, 4, 5, 6], 3.5), '個月'], def: [2], test: (r, p) => r.dblStreak >= n(p[0]) },
  { key: 'high', group: '營收', parts: ['最新月營收創新高（2015 年起）'], def: [], test: (r) => r.newHigh },
  { key: 'cagr', group: '營收', parts: ['CAGR', { sel: [['3', '3 年'], ['5', '5 年'], ['10', '10 年']] }, '≥', N([0, 5, 10, 15, 20, 25, 30]), '%'], def: ['5', 10],
    test: (r, p) => { const v = p[0] === '3' ? r.cagr3 : p[0] === '10' ? r.cagr10 : r.cagr5; return v != null && v >= n(p[1]); } },
  { key: 'revch', group: '營收', parts: ['營收趨勢通道（', { sel: [['lin', '線性'], ['log', '對數']] }, '）在', N(SIG), '～', N(SIG), 'σ'], def: ['lin', 0, 5],
    test: (r, p) => between(p[0] === 'log' ? r.chLog : r.chLin, p[1], p[2]) },
  { key: 'revgood', group: '營收', parts: ['營收燈號「佳」≥', N([3, 4, 5, 6, 7], 3.5), '項'], def: [5], test: (r, p) => r.revGood >= n(p[0]) },

  { key: 'ch', group: '技術', parts: ['股價回歸通道（等比）', N(SIG), '～', N(SIG), 'σ'], def: [-5, -1], test: (r, p) => between(r.chZ, p[0], p[1]) },
  { key: 'bias', group: '技術', parts: ['乖離率（年線）位置', N(SIG), '～', N(SIG), 'σ'], def: [-5, -1], test: (r, p) => between(r.biasZ, p[0], p[1]) },
  { key: 'sarUp', group: '技術', parts: ['SAR 多頭（日線）'], def: [], test: (r) => r.sar === 1 },
  { key: 'sarNew', group: '技術', parts: ['SAR 近', N([1, 2, 3, 5, 10, 20], 3.5), '個交易日內剛轉多'], def: [5], test: (r, p) => r.sar === 1 && r.sarDays != null && r.sarDays <= n(p[0]) - 1 },
  { key: 'sarDist', group: '技術', parts: ['多頭且收盤距 SAR 在', N([1, 2, 3, 5, 8, 10, 15], 3.5), '% 以內'], def: [5], test: (r, p) => r.sar === 1 && r.sarDist != null && r.sarDist <= n(p[0]) },
  { key: 'copPos', group: '技術', parts: ['Coppock > 0（多頭區）'], def: [], test: (r) => r.cop != null && r.cop > 0 },
  { key: 'copNew', group: '技術', parts: ['Coppock 近', N([1, 2, 3, 6, 12], 3.5), '個月內由負轉正'], def: [3], test: (r, p) => r.copPos != null && r.copPos <= n(p[0]) - 1 },
  { key: 'copUp', group: '技術', parts: ['Coppock 較上月走升'], def: [], test: (r) => r.copRising === true },
];
const FMAP = new Map(FILTERS.map((f) => [f.key, f]));

// ---------- 狀態與網址 ----------
interface State { on: Set<string>; p: Record<string, P[]>; mk: Set<string>; ind: string }
const MKS = ['twse', 'tpex']; // 選股只含上市、上櫃
const fresh = (): State => ({ on: new Set(['vol']), p: Object.fromEntries(FILTERS.map((f) => [f.key, [...f.def]])), mk: new Set(MKS), ind: '' });
let S = fresh();

function serialize(s: State) {
  const q = new URLSearchParams();
  if (s.mk.size !== MKS.length) q.set('mk', [...s.mk].join(','));
  if (s.ind) q.set('ind', s.ind);
  q.set('f', [...s.on].map((k) => (s.p[k].length ? `${k}:${s.p[k].join(',')}` : k)).join(';'));
  // 保留 : ; , 不轉義，分享的網址比較好讀
  return q.toString().replace(/%3A/gi, ':').replace(/%3B/gi, ';').replace(/%2C/gi, ',');
}
function parse(qs: string): State {
  const s = fresh();
  const q = new URLSearchParams(qs);
  if (!q.has('f')) return s;
  if (q.get('mk')) s.mk = new Set(q.get('mk')!.split(',').filter((m) => MKS.includes(m)));
  s.ind = q.get('ind') ?? '';
  s.on = new Set();
  for (const part of (q.get('f') ?? '').split(';').filter(Boolean)) {
    const [k, v] = part.split(':');
    const f = FMAP.get(k);
    if (!f) continue;
    s.on.add(k);
    if (v != null) {
      const vals = v.split(',');
      s.p[k] = f.def.map((d, i) => (vals[i] == null || vals[i] === '' ? d : typeof d === 'number' ? (Number.isFinite(Number(vals[i])) ? Number(vals[i]) : d) : vals[i]));
    }
  }
  return s;
}

// ---------- 條件組合 ----------
const BUILTIN: Record<string, string> = {
  '營收轉強：3M 均剛穿越 12M 均＋年增 10% 以上': 'f=vol:200;cross:3;yoy:10',
  '高成長＋股價多頭：5 年 CAGR 15%、累計年增 15%、SAR 多頭': 'f=vol:200;cagr:5,15;cum:15;sarUp',
  '長線轉折：Coppock 3 個月內由負轉正＋營收年增為正': 'f=vol:200;copNew:3;yoy:0',
  '營收創新高但股價位置偏低：通道 0σ 以下': 'f=vol:200;high;ch:-5,0',
};
const PKEY = 'screen-presets';
const custom = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(PKEY) || '{}'); } catch { return {}; } };
const saveCustom = (o: Record<string, string>) => { try { localStorage.setItem(PKEY, JSON.stringify(o)); } catch { /* ignore */ } };

function renderPresets(selected = '') {
  const c = custom();
  $<HTMLSelectElement>('#preset').innerHTML = `<option value="">選擇條件組合…</option>
    <optgroup label="範例">${Object.keys(BUILTIN).map((k) => `<option value="b:${esc(k)}">${esc(k)}</option>`).join('')}</optgroup>
    ${Object.keys(c).length ? `<optgroup label="我的組合">${Object.keys(c).map((k) => `<option value="c:${esc(k)}">${esc(k)}</option>`).join('')}</optgroup>` : ''}`;
  $<HTMLSelectElement>('#preset').value = selected;
  $('#preset-del').hidden = !selected.startsWith('c:');
}

// ---------- 條件面板 ----------
let industries: string[] = [];
function renderFilters() {
  const groups = ['基本盤', '營收', '技術'] as const;
  const inp = (f: Filter, part: Part, i: number) => {
    if (typeof part === 'string') return `<span>${esc(part)}</span>`;
    if ('sel' in part) return `<select data-k="${f.key}" data-i="${i}" aria-label="${esc(f.key)} 選項">${part.sel.map(([v, t]) => `<option value="${v}"${S.p[f.key][i] === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    // 用 text 而非 number：沒有上下箭頭遮住數字；點擊時展開常用值清單
    return `<input type="text" inputmode="decimal" autocomplete="off" class="numin" data-k="${f.key}" data-i="${i}" data-opts="${part.opts.join(',')}" value="${S.p[f.key][i]}" style="width:${part.w ?? 4.5}em" aria-label="數值，點擊可選常用值" aria-haspopup="listbox">`;
  };
  const row = (f: Filter) => {
    let i = 0;
    const body = f.parts.map((pt) => (typeof pt === 'string' ? inp(f, pt, -1) : inp(f, pt, i++))).join('');
    return `<div class="frow${S.on.has(f.key) ? ' on' : ''}"><input type="checkbox" id="f-${f.key}" data-on="${f.key}"${S.on.has(f.key) ? ' checked' : ''}><label for="f-${f.key}" class="sr-only">啟用</label><div class="fbody">${body}</div></div>`;
  };
  $('#filters').innerHTML = groups.map((g) => `
    <fieldset class="fgroup"><legend>${g}</legend>
      ${g === '基本盤' ? `
        <div class="frow on fixed"><div class="fbody"><span>市場</span>${MKS.map((k) => [k, MARKET[k]]).map(([k, t]) => `<label class="chip"><input type="checkbox" data-mk="${k}"${S.mk.has(k) ? ' checked' : ''}>${t}</label>`).join('')}</div></div>
        <div class="frow on fixed"><div class="fbody"><label for="ind">產業</label><select id="ind"><option value="">全部產業</option>${industries.map((x) => `<option${x === S.ind ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div></div>` : ''}
      ${FILTERS.filter((f) => f.group === g).map(row).join('')}
    </fieldset>`).join('');
}

function bindFilters() {
  const box = $('#filters');
  box.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.on) { t instanceof HTMLInputElement && t.checked ? S.on.add(t.dataset.on) : S.on.delete(t.dataset.on); t.closest('.frow')!.classList.toggle('on', S.on.has(t.dataset.on)); }
    else if (t.dataset.mk) { (t as HTMLInputElement).checked ? S.mk.add(t.dataset.mk) : S.mk.delete(t.dataset.mk); }
    else if (t.id === 'ind') S.ind = t.value;
    update(true);
  });
  box.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (!t.dataset.k) return;
    const f = FMAP.get(t.dataset.k)!;
    const i = Number(t.dataset.i);
    if (typeof f.def[i] === 'number') { if (t.value === '' || !Number.isFinite(Number(t.value))) return; S.p[f.key][i] = Number(t.value); }
    else S.p[f.key][i] = t.value;
    // 改數值就自動啟用該條件
    if (!S.on.has(f.key)) { S.on.add(f.key); const cb = $<HTMLInputElement>(`#f-${f.key}`); cb.checked = true; cb.closest('.frow')!.classList.add('on'); }
    update(true);
  });
}

// ---------- 數值欄的常用值清單 ----------
const pick = document.createElement('ul');
pick.className = 'numpick';
pick.setAttribute('role', 'listbox');
pick.hidden = true;
document.body.appendChild(pick);
let pickFor: HTMLInputElement | null = null;
let pickActive = -1;
function openPick(inp: HTMLInputElement) {
  pickFor = inp;
  const opts = (inp.dataset.opts ?? '').split(',').filter(Boolean);
  pickActive = opts.findIndex((o) => Number(o) === Number(inp.value));
  pick.innerHTML = opts.map((o, i) => `<li role="option" data-v="${o}" aria-selected="${i === pickActive}">${o}</li>`).join('');
  const r = inp.getBoundingClientRect();
  pick.style.left = `${r.left}px`;
  pick.style.top = `${r.bottom + 4}px`;
  pick.style.minWidth = `${Math.max(r.width, 88)}px`;
  pick.hidden = false;
  // 清單超出視窗底部時改往上開
  const h = pick.offsetHeight;
  if (r.bottom + 4 + h > window.innerHeight && r.top - 4 - h > 0) pick.style.top = `${r.top - 4 - h}px`;
  pick.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
const closePick = () => { pick.hidden = true; pickFor = null; };
function choose(v: string) {
  if (!pickFor) return;
  pickFor.value = v;
  pickFor.dispatchEvent(new Event('input', { bubbles: true }));
  closePick();
}
pick.addEventListener('mousedown', (e) => {
  const li = (e.target as HTMLElement).closest('li');
  if (!li) return;
  e.preventDefault();
  choose(li.dataset.v!);
});
document.addEventListener('focusin', (e) => {
  const t = e.target as HTMLElement;
  if (t instanceof HTMLInputElement && t.classList.contains('numin')) { openPick(t); t.select(); } else closePick();
});
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t instanceof HTMLInputElement && t.classList.contains('numin')) { if (pick.hidden || pickFor !== t) openPick(t); }
  else if (!pick.contains(t)) closePick();
});
document.addEventListener('keydown', (e) => {
  if (pick.hidden || !pickFor || e.target !== pickFor) return;
  const items = [...pick.querySelectorAll('li')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    pickActive = (pickActive + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === pickActive)));
    items[pickActive].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') { e.preventDefault(); if (pickActive >= 0) choose(items[pickActive].dataset.v!); else closePick(); }
  else if (e.key === 'Escape' || e.key === 'Tab') closePick();
});
// 捲動或縮放時位置會跑掉，直接收起
window.addEventListener('resize', closePick);
document.addEventListener('scroll', (e) => { if (e.target !== pick) closePick(); }, true);

// ---------- 結果表 ----------
interface Col { k: keyof ScreenRow | 'link'; t: string; f: (r: ScreenRow) => string; sort?: (r: ScreenRow) => number | string | null; left?: boolean }
const fx = (v: number | null, d = 1, suf = '') => (v == null ? '–' : `${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${suf}`);
const pct = (v: number | null, d = 1) => (v == null ? '<span class="dim">–</span>' : `<span class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v.toFixed(d)}%</span>`);
const sig = (v: number | null) => (v == null ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}σ`);
const COLS: Col[] = [
  { k: 'link', t: '股票', left: true, f: (r) => `<a href="/?id=${r.id}"><b>${r.id}</b> ${esc(r.name)}</a>`, sort: (r) => r.id },
  { k: 'close', t: '收盤', f: (r) => fx(r.close, 2), sort: (r) => r.close },
  { k: 'chg', t: '漲跌', f: (r) => pct(r.chg, 2), sort: (r) => r.chg },
  { k: 'vol20', t: '20 日均量', f: (r) => fx(r.vol20, 0), sort: (r) => r.vol20 },
  { k: 'val20', t: '20 日均成交值（億）', f: (r) => fx(r.val20, 2), sort: (r) => r.val20 },
  { k: 'ym', t: '營收月', f: (r) => (r.ym ? r.ym.replace('-', '/') : '–'), sort: (r) => r.ym },
  { k: 'yoy', t: '年增', f: (r) => pct(r.yoy), sort: (r) => r.yoy },
  { k: 'cumYoy', t: '累計年增', f: (r) => pct(r.cumYoy), sort: (r) => r.cumYoy },
  { k: 'mom3v12', t: '3M／12M', f: (r) => pct(r.mom3v12), sort: (r) => r.mom3v12 },
  { k: 'cross', t: '穿越', f: (r) => (r.cross == null ? '<span class="dim">–</span>' : r.cross === 0 ? '本月' : `${r.cross} 月前`), sort: (r) => (r.cross == null ? null : -r.cross) },
  { k: 'cagr5', t: 'CAGR 5 年', f: (r) => pct(r.cagr5), sort: (r) => r.cagr5 },
  { k: 'chZ', t: '通道 σ', f: (r) => sig(r.chZ), sort: (r) => r.chZ },
  { k: 'biasZ', t: '乖離 σ', f: (r) => sig(r.biasZ), sort: (r) => r.biasZ },
  { k: 'sar', t: 'SAR', f: (r) => (r.sar == null ? '–' : `<span class="${r.sar > 0 ? 'up' : 'down'}">${r.sar > 0 ? '多' : '空'}</span> ${r.sarDays != null ? `<span class="dim">${r.sarDays + 1} 日</span>` : ''}`), sort: (r) => (r.sar == null ? null : r.sar * 1000 - (r.sarDays ?? 0)) },
  { k: 'cop', t: 'Coppock', f: (r) => fx(r.cop, 1), sort: (r) => r.cop },
  { k: 'industry', t: '市場／產業', left: true, f: (r) => `<span class="dim">${MARKET[r.market] ?? ''}／${esc(r.industry)}</span>`, sort: (r) => r.industry },
];

let rows: ScreenRow[] = [];
let hits: ScreenRow[] = [];
let sortK = 'yoy', sortDir = -1, shown = 200;

function sortHits() {
  const col = COLS.find((c) => c.k === sortK)!;
  const key = col.sort!;
  hits.sort((a, b) => {
    const x = key(a), y = key(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1; // 空值永遠排最後
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
  });
}

function renderTable() {
  const head = `<thead><tr>${COLS.map((c) => `<th scope="col"${c.left ? ' class="l"' : ''}><button type="button" data-sort="${c.k}" aria-sort="${sortK === c.k ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'}">${c.t}${sortK === c.k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead>`;
  const body = hits.slice(0, shown).map((r) => `<tr>${COLS.map((c) => `<td${c.left ? ' class="l"' : ''}>${c.f(r)}</td>`).join('')}</tr>`).join('');
  $('#tbl').innerHTML = head + `<tbody>${body || `<tr><td colspan="${COLS.length}" class="l empty-row">沒有符合條件的股票。可以放寬數值，或取消幾個條件。</td></tr>`}</tbody>`;
  $('#more').hidden = hits.length <= shown;
  $('#more').textContent = `顯示更多（還有 ${(hits.length - shown).toLocaleString()} 檔）`;
}

function update(writeUrl = false) {
  const t0 = performance.now();
  const tests = [...S.on].map((k) => FMAP.get(k)!).map((f) => (r: ScreenRow) => f.test(r, S.p[f.key]));
  hits = rows.filter((r) => S.mk.has(r.market) && (!S.ind || r.industry === S.ind) && tests.every((t) => t(r)));
  sortHits();
  const ms = performance.now() - t0;
  shown = 200;
  renderTable();
  $('#count').innerHTML = `符合 <b>${hits.length.toLocaleString()}</b> 檔<span class="dim">（全市場 ${rows.length.toLocaleString()} 檔，篩選耗時 ${ms.toFixed(1)} 毫秒）</span>`;
  if (writeUrl) history.replaceState(null, '', `?${serialize(S)}`);
  $('#ftoggle').innerHTML = `<span>篩選條件</span><span class="dim">已啟用 ${S.on.size} 項，符合 ${hits.length.toLocaleString()} 檔</span>`;
}
// 手機：條件面板預設收合，結果才不會被擠到很下面
$('#ftoggle').addEventListener('click', () => {
  const open = $('#ftoggle').getAttribute('aria-expanded') !== 'true';
  $('#ftoggle').setAttribute('aria-expanded', String(open));
  $('.filters').classList.toggle('open', open);
});

$('#tbl').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-sort]') as HTMLButtonElement | null;
  if (!b) return;
  const k = b.dataset.sort!;
  if (sortK === k) sortDir = -sortDir; else { sortK = k; sortDir = k === 'link' || k === 'industry' ? 1 : -1; }
  sortHits(); renderTable();
});
$('#more').addEventListener('click', () => { shown += 200; renderTable(); });
$('#reset').addEventListener('click', () => { S = fresh(); S.on.clear(); renderFilters(); renderPresets(); update(true); });

$('#preset').addEventListener('change', () => {
  const v = $<HTMLSelectElement>('#preset').value;
  if (!v) return;
  const qs = v.startsWith('b:') ? BUILTIN[v.slice(2)] : custom()[v.slice(2)];
  if (!qs) return;
  S = parse(qs);
  renderFilters(); update(true);
  $('#preset-del').hidden = !v.startsWith('c:');
});
$('#preset-add').addEventListener('click', () => {
  const name = $<HTMLInputElement>('#preset-name').value.trim();
  if (!name) { $<HTMLInputElement>('#preset-name').focus(); return; }
  const c = custom(); c[name] = serialize(S); saveCustom(c);
  $<HTMLInputElement>('#preset-name').value = '';
  renderPresets(`c:${name}`);
});
$('#preset-del').addEventListener('click', () => {
  const v = $<HTMLSelectElement>('#preset').value;
  if (!v.startsWith('c:')) return;
  const c = custom(); delete c[v.slice(2)]; saveCustom(c);
  renderPresets();
});

$('#csv').addEventListener('click', () => {
  const keys: (keyof ScreenRow)[] = ['id', 'name', 'market', 'industry', 'date', 'close', 'chg', 'vol20', 'val20', 'ym', 'rev', 'yoy', 'mom', 'cumYoy', 'ma3', 'ma12', 'mom3v12', 'cross', 'dblStreak', 'newHigh', 'fromHigh', 'cagr3', 'cagr5', 'cagr10', 'chLin', 'chLog', 'revGood', 'cop', 'copRising', 'copPos', 'sar', 'sarDays', 'sarDist', 'bias', 'biasZ', 'chZ'];
  const head = ['代號', '名稱', '市場', '產業', '資料日', '收盤', '漲跌%', '20日均量(張)', '20日均成交值(億)', '營收月', '單月營收(億)', '年增%', '月增%', '累計年增%', '3M均', '12M均', '3M相對12M%', '穿越月數', '雙增連續月', '創新高', '距高點%', 'CAGR3%', 'CAGR5%', 'CAGR10%', '營收通道σ線性', '營收通道σ對數', '營收燈號佳', 'Coppock', 'Coppock走升', 'Coppock轉正月數', 'SAR', 'SAR轉向日數', '收盤距SAR%', '乖離率%', '乖離σ', '通道σ'];
  const cell = (v: unknown) => (v == null ? '' : typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v));
  const lines = [head.join(','), ...hits.map((r) => keys.map((k) => cell(k === 'market' ? MARKET[r.market] : r[k])).join(','))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `選股結果_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- 啟動 ----------
async function boot() {
  try {
    const r = await fetch('/api/screen');
    const d = await r.json();
    if (!r.ok || !d.rows) throw new Error(d.error || '選股資料載入失敗');
    rows = d.rows.map((a: unknown[]) => Object.fromEntries(d.cols.map((k: string, i: number) => [k, a[i]])) as unknown as ScreenRow);
    industries = [...new Set(rows.map((x) => x.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
    $('#as-of').textContent = `股價資料日 ${d.asOf}，最新營收月份 ${String(d.revAsOf ?? '').replace('-', '/')}；每個交易日晚上更新。勾選條件後立即篩選，點股票可看完整體檢。`;
  } catch (e: any) {
    $('#as-of').textContent = '';
    const s = $('#status'); s.hidden = false; s.classList.add('err'); s.textContent = e.message;
    return;
  }
  S = parse(location.search.slice(1));
  renderFilters(); bindFilters(); renderPresets(); update();
}
boot();
