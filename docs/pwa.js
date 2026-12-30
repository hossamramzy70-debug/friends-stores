// زرار «ثبّت التطبيق»: أندرويد بدوسة، وآيفون بشرح صغير.
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const admin = location.pathname.startsWith('/admin'), K = admin ? 'pwa-admin' : 'pwa';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const phone = ios || /Android/.test(navigator.userAgent);
  let ev = null, bar = null, later = 0;
  try { later = +localStorage.getItem(K) || 0; } catch {}
  const el = (t, css, txt) => { const x = document.createElement(t); x.style.cssText = css; if (txt) x.textContent = txt; if (t === 'button') x.type = 'button'; return x; };
  const close = () => { bar?.remove(); bar = null; };
  const HOW = ios ? 'دوس زرار المشاركة، وبعده «إضافة إلى الشاشة الرئيسية». لو مش ظاهر، افتح الصفحة من Safari.'
    : 'افتح الصفحة من كروم، ودوس ⋮ فوق، واختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».';
  function show(force) {
    if (!force && (bar || Date.now() < later)) return;
    close();
    bar = el('div', 'position:fixed;z-index:60;' + (admin ? 'inset:12px 12px auto 12px;' : 'inset:auto 12px calc(12px + var(--nav, env(safe-area-inset-bottom))) 12px;') + 'max-width:460px;margin-inline:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding:12px;border-radius:14px;background:#0b2b25;color:#f2eee2;box-shadow:0 8px 28px #0006;font:15px/1.6 "IBM Plex Sans Arabic",Tahoma,Arial,sans-serif');
    bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'تثبيت التطبيق');
    const i = el('img', 'width:44px;height:44px;border-radius:10px;flex:none'); i.src = admin ? '/app-admin-192.png' : '/app-192.png'; i.alt = '';
    const t = el('b', 'flex:1 1 120px;font-weight:600', admin ? 'ثبّت تطبيق الإدارة على موبايلك' : 'ثبّت تطبيق Friends على موبايلك');
    const go = el('button', 'min-height:44px;padding:0 18px;border:0;border-radius:10px;background:#f0c883;color:#0b2b25;font:600 15px Tahoma,Arial', 'ثبّت');
    const x = el('button', 'min-width:44px;min-height:44px;border:0;background:none;color:inherit;font-size:24px;line-height:1', '×'); x.setAttribute('aria-label', 'مش دلوقتي');
    const how = el('p', 'flex-basis:100%;margin:0', HOW); how.hidden = true; how.setAttribute('role', 'status');
    go.onclick = async () => {
      if (!ev) { how.hidden = false; go.hidden = true; return; }
      const e = ev; ev = null; e.prompt(); if ((await e.userChoice).outcome === 'accepted') close();
    };
    x.onclick = () => { later = Date.now() + 14 * 864e5; try { localStorage.setItem(K, later); } catch {} close(); };
    bar.append(i, t, go, x, how); document.body.append(bar);
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; if (phone) show(); });
  addEventListener('appinstalled', close);
  if (ios) show();
  // رابط ثابت آخر الصفحة، للي قفل الشريط
  const links = document.querySelector('footer .links');
  if (links && phone && !admin) { const a = el('a', 'cursor:pointer', 'ثبّت التطبيق'); a.href = '#install'; a.onclick = e => { e.preventDefault(); show(true); }; links.append(a); }
})();
