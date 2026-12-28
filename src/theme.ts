// 深色／亮色切換（兩個頁面共用）。初始主題由 HTML <head> 的行內 script 先設定，避免閃白。
const SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M5.6 18.4l1.5-1.5M16.9 7.1l1.5-1.5"></path></svg>';
const MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"></path></svg>';
const cur = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

export function initTheme(btn: HTMLButtonElement, onChange?: () => void) {
  const paint = () => {
    const dark = cur() === 'dark';
    // 按鈕顯示「將切換到的模式」
    btn.innerHTML = dark ? `${SUN}<span class="tb-t">亮色</span>` : `${MOON}<span class="tb-t">深色</span>`;
    btn.setAttribute('aria-label', dark ? '切換到亮色模式' : '切換到深色模式');
  };
  paint();
  btn.addEventListener('click', () => {
    const next = cur() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch { /* ignore */ }
    paint();
    onChange?.();
  });
}
