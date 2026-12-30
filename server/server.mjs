// سيرفر متجر Friends: بيعرض الموقع، ولوحة الإدارة على /admin.
// كتالوج الأساس من docs/index.html (GitHub)، وتعديلات الإدارة محفوظة في DATA وما بتتمسحش مع التحديثات.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const SITE = process.env.SITE || '/srv/site/docs';
const DATA = process.env.DATA || '/home/node/data';
const PORT = +(process.env.PORT || 8080);
const SECURE = process.env.INSECURE_COOKIE !== '1';
const scrypt = promisify(crypto.scrypt);
const F = n => path.join(DATA, n);
for (const d of ['', 'img', 'history']) fs.mkdirSync(F(d), { recursive: true, mode: 0o700 });

const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
function writeAtomic(f, text) {
  const t = f + '.tmp', h = fs.openSync(t, 'w', 0o600);
  try { fs.writeSync(h, text); fs.fsyncSync(h); } finally { fs.closeSync(h); }
  fs.renameSync(t, f);
}

/* ---- التثبيت على الموبايل: المتجر والإدارة تطبيقين منفصلين ---- */
const HEAD = (m, icon, name) => `<link rel="manifest" href="/${m}.webmanifest"><link rel="apple-touch-icon" href="/${icon}-180.png"><meta name="apple-mobile-web-app-title" content="${name}"><meta name="mobile-web-app-capable" content="yes"><meta name="theme-color" content="#0b2b25"><script src="/pwa.js" defer></script>`;
const ORIGIN = process.env.ORIGIN || 'https://friends.edunilia.tech';
const h_ = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const OG = (u, img, w, h) => `<link rel="canonical" href="${ORIGIN}${u}"><meta property="og:url" content="${ORIGIN}${u}"><meta property="og:site_name" content="Friends stores"><meta property="og:locale" content="ar_EG"><meta property="og:image" content="${ORIGIN}${h_(img)}">${w ? `<meta property="og:image:width" content="${w}"><meta property="og:image:height" content="${h}">` : ''}<meta name="twitter:card" content="summary_large_image">`;
const SHOP_OG = OG('/', '/share.jpg', 1200, 630);
const SHOP_HEAD = HEAD('store', 'app', 'Friends'), ADMIN_HEAD = HEAD('admin', 'app-admin', 'إدارة Friends');

/* ---- الكتالوج: دمج GitHub مع تعديلات الإدارة ---- */
const RE = /(<script type="application\/json" id="data">)([\s\S]*?)(<\/script>)/;
let saved = readJson(F('state.json')); // {n, base, data}
let cache = null;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// لو القيمة اتغيرت على GitHub بعد آخر نشر من اللوحة، بناخد الجديدة. غير كده بتفضل قيمة اللوحة.
function merge3(base, now, mine) {
  const out = { ...mine };
  for (const k of new Set([...Object.keys(base), ...Object.keys(now)])) if (!same(base[k], now[k])) { if (now[k] === undefined) delete out[k]; else out[k] = now[k]; }
  return out;
}
function mergeAll(now) {
  if (!saved) return { ...now, rev: now.rev * 1000 };
  const { base, data } = saved, by = l => new Map(l.map(p => [p.id, p])), B = by(base.products), N = by(now.products);
  const products = [];
  for (const p of data.products) {
    const b = B.get(p.id), n = N.get(p.id);
    if (b && !n) continue; // اتشال من GitHub
    products.push(b && n ? merge3(b, n, p) : p);
  }
  const have = new Set(products.map(p => p.id));
  for (const p of now.products) if (!B.has(p.id) && !have.has(p.id)) products.push(p);
  return { ...data, shop: merge3(base.shop, now.shop, data.shop), products, next: Math.max(base.next || 0, now.next || 0, data.next || 0), rev: now.rev * 1000 + saved.n };
}
// لو ملف GitHub اتقرا في نص التحديث، بنكمّل بآخر نسخة سليمة
function site() {
  try { return build(); } catch (e) { if (!cache) throw e; console.error('keeping last good page:', e.message); return cache; }
}
function build() {
  const f = path.join(SITE, 'index.html'), m = fs.statSync(f).mtimeMs + ':' + (saved?.n || 0);
  if (cache?.key === m) return cache;
  const html = fs.readFileSync(f, 'utf8'), x = RE.exec(html);
  if (!x) throw new Error('index.html has no data block');
  const now = JSON.parse(x[2]), data = mergeAll(now);
  const out = html.slice(0, x.index).replace('</head>', () => SHOP_OG + SHOP_HEAD + '</head>') + x[1] + JSON.stringify(data).replace(/</g, '\\u003c') + x[3] + html.slice(x.index + x[0].length);
  return cache = { key: m, now, data, html: out, etag: '"' + crypto.createHash('sha256').update(out).digest('hex').slice(0, 24) + '"' };
}

/* ---- رابط لكل منتج: /p/FR-0001 ---- */
function productPage(code) {
  const { data, html } = site(), p = data.products.find(x => x.on && x.code === code.toUpperCase());
  if (!p) return null;
  const u = '/p/' + p.code, own = 'img/og/' + path.basename(p.img, path.extname(p.img)) + '.jpg';
  const jpg = p.img.startsWith('img/') && fs.existsSync(path.join(SITE, own)), img = jpg ? '/' + own : '/' + p.img.replace(/^\//, '');
  const d = (p.desc ? p.desc + ' ' : '') + (p.price == null ? 'اسأل عن السعر' : p.price + ' جنيه') + '، والطلب على واتساب.', t = `${p.name} | Friends stores`;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.code, category: p.cat, description: p.desc || p.name, image: ORIGIN + img, ...(p.price == null ? {} : { offers: { '@type': 'Offer', price: p.price, priceCurrency: 'EGP', url: ORIGIN + u } }) };
  const i = html.indexOf('</head>');
  let head = html.slice(0, i);
  for (const [re, v] of [[/<title>[^<]*<\/title>/, `<base href="/"><script>history.replaceState(null,'','/#/p/${p.code}')</script><title>${h_(t)}</title>`], [/(<meta name="description" content=")[^"]*/, '$1'], [/(<meta property="og:title" content=")[^"]*/, '$1'], [/(<meta property="og:description" content=")[^"]*/, '$1']]) {
    const val = v === '$1' ? (re.source.includes('title') ? t : d) : null;
    head = head.replace(re, (m, a) => val === null ? v : a + h_(val));
  }
  return head.replace(SHOP_OG, () => OG(u, img, jpg ? 600 : 0, 600) + `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`) + html.slice(i);
}
const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', ...site().data.products.filter(p => p.on && p.code).map(p => '/p/' + p.code)].map(u => `<url><loc>${ORIGIN}${u}</loc></url>`).join('\n')}\n</urlset>\n`;

/* ---- الزوار: أعداد بس، من غير أسماء ولا أرقام ولا IP ---- */
const statFile = F('stats.json'), KEEP = 400;
let stats; try { stats = readJson(statFile); } catch (e) { console.error('stats unreadable, starting fresh:', e.message); fs.renameSync(statFile, statFile + '.bad'); }
stats ||= { since: null, days: {} }; let statTimer = null, hits = { t: 0, n: 0 };
const dayOf = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(t);
const saveStats = () => { clearTimeout(statTimer); statTimer = null; try { writeAtomic(statFile, JSON.stringify(stats)); } catch (e) { console.error('stats not saved:', e.message); } };
const COUNTRY = new Map();
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const r = String.fromCharCode(a, b); try { if (Intl.getCanonicalLocales('und-' + r)[0] !== 'und-' + r || /^(SU|YU|DD|CS|TP|ZR|BU|NT|FX|AN|EU|EZ|UN|QO|XA|XB)$/.test(r)) continue; const l = new Intl.Locale('und-' + r); for (const z of l.getTimeZones?.() || l.timeZones || []) if (!COUNTRY.has(z)) COUNTRY.set(z, r); } catch {} }
const country = tz => { if (typeof tz !== 'string' || tz.length > 40) return '?'; if (COUNTRY.has(tz)) return COUNTRY.get(tz); try { return COUNTRY.get(new Intl.DateTimeFormat('en', { timeZone: tz }).resolvedOptions().timeZone) || '?'; } catch { return '?'; } };
function hit(q, d) {
  const now = Date.now(); if (now - hits.t > 6e4) hits = { t: now, n: 0 };
  if (++hits.n > 1500 || !d || !/^[a-z0-9]{12}$/.test(d.v) || /bot|crawl|spider|preview|headless|facebookexternal|whatsapp\//i.test(q.headers['user-agent'] || '') || authed(q)) return;
  const k = dayOf(now), t = stats.days[k] ||= { n: 0, pv: 0, cart: 0, send: 0, p: {}, c: {}, ids: [] };
  stats.since ||= k;
  if (!t.ids.includes(d.v)) { if (t.ids.length >= 5000) return; t.ids.push(d.v); t.n++; const c = country(d.tz); t.c[c] = (t.c[c] || 0) + 1; }
  if (d.t === 'view') t.pv++; else if (d.t === 'send') t.send++; else if (d.t === 'cart') t.cart++;
  else if (d.t === 'product' && site().data.products.some(p => p.code === d.p)) t.p[d.p] = (t.p[d.p] || 0) + 1;
  // المعرّف العشوائي بيتمسح بعد 30 يوم، وبيفضل العدد بس
  const days = Object.keys(stats.days).sort(), old = dayOf(now - 30 * 864e5);
  for (const x of days) if (x <= old && stats.days[x].ids.length) stats.days[x].ids = [];
  for (const x of days.slice(0, -KEEP)) delete stats.days[x];
  statTimer ||= setTimeout(saveStats, 15000);
}
function report() {
  const now = Date.now(), last = n => Array.from({ length: n }, (_, i) => dayOf(now - (n - 1 - i) * 864e5)), D = stats.days;
  const sum = n => { const ids = new Set(), r = { visitors: 0, pv: 0, cart: 0, send: 0, p: {}, c: {} }; for (const k of last(n)) { const t = D[k]; if (!t) continue; t.ids.forEach(x => ids.add(x)); for (const f of ['pv', 'cart', 'send']) r[f] += t[f]; for (const f of ['p', 'c']) for (const x in t[f]) r[f][x] = (r[f][x] || 0) + t[f][x]; } r.visitors = ids.size; return r; };
  return { since: stats.since, today: sum(1), week: sum(7), month: sum(30), days: last(14).map(k => ({ d: k, n: D[k]?.n || 0, pv: D[k]?.pv || 0, send: D[k]?.send || 0 })) };
}

class Bad extends Error { constructor(msg, code = 400) { super(msg); this.code = code; } }
const str = (v, n, k) => { if (v == null) return ''; if (typeof v !== 'string' || v.length > n) throw new Bad('بيانات مش صح: ' + k); return v; };
const money = (v, k) => { if (v == null) return null; if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > 1e7) throw new Bad('السعر مش صح: ' + k); return v; };
const url = (v, k) => { v = str(v, 300, k); if (v && !/^(img\/[\w./-]+|\/_blob\/[a-f0-9]{32})$/.test(v) || v.includes('..')) throw new Bad('الصورة مش صح: ' + k); return v; };
function check(d, cur) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.products) || !d.products.length || d.products.length > 3000 || !d.shop || typeof d.shop !== 'object') throw new Bad('البيانات ناقصة');
  const old = new Map(cur.products.map(p => [p.id, p])), ids = new Set(), codes = new Set();
  let next = cur.next || 0;
  for (const p of d.products) {
    if (typeof p.id !== 'string' || !/^[\w-]{1,40}$/.test(p.id) || ids.has(p.id)) throw new Bad('كود داخلي مكرر أو غلط');
    ids.add(p.id);
    p.name = str(p.name, 200, 'الاسم').trim(); if (!p.name) throw new Bad('فيه منتج من غير اسم');
    for (const [k, n] of [['cat', 80], ['desc', 1500], ['sizes', 500], ['tag', 80], ['optl', 60], ['fin', 12]]) if (p[k] != null) p[k] = str(p[k], n, p.name);
    p.price = money(p.price, p.name); p.old = money(p.old, p.name); p.on = p.on === true;
    p.img = url(p.img, p.name); if (!p.img) throw new Bad('منتج من غير صورة: ' + p.name);
    if (p.pimg != null) p.pimg = url(p.pimg, p.name);
    if (!Array.isArray(p.area) || p.area.length !== 4 || p.area.some(v => typeof v !== 'number' || !isFinite(v))) throw new Bad('مكان الطباعة مش صح: ' + p.name);
    // الكود ثابت: المنتج القديم كوده ما بيتغيرش، والجديد بياخد رقم عمره ما اتستخدم
    if (old.has(p.id)) p.code = old.get(p.id).code;
    else { const n = /^FR-(\d{4,6})$/.exec(p.code || ''); if (!n || +n[1] <= (cur.next || 0)) p.code = null; else next = Math.max(next, +n[1]); }
  }
  for (const p of d.products) { if (!p.code) p.code = 'FR-' + String(++next).padStart(4, '0'); if (codes.has(p.code)) p.code = 'FR-' + String(++next).padStart(4, '0'); codes.add(p.code); }
  const s = d.shop; for (const k in s) if (typeof s[k] === 'string') s[k] = str(s[k], 600, 'بيانات المحل');
  if (!Array.isArray(s.zones) || s.zones.length > 100) throw new Bad('مناطق الشحن مش صح');
  s.zones = s.zones.map(z => ({ n: str(z.n, 120, 'المنطقة'), f: money(z.f, 'الشحن'), d: str(z.d, 120, 'المنطقة') }));
  for (const k of ['gal', 'des']) if (s[k]) { if (!Array.isArray(s[k]) || s[k].length > 300) throw new Bad('الصور مش صح'); for (const x of s[k]) { x.u = url(x.u, 'المعرض'); x.c = str(x.c, 300, 'المعرض'); } }
  return { rev: d.rev, shop: s, products: d.products, next };
}

/* ---- الدخول ---- */
const authFile = F('auth.json'), codeFile = F('setup-code');
const auth = () => readJson(authFile);
function setupCode() {
  if (fs.existsSync(authFile)) return null;
  if (!fs.existsSync(codeFile)) writeAtomic(codeFile, crypto.randomBytes(10).toString('hex').match(/.{5}/g).join('-') + '\n');
  return fs.readFileSync(codeFile, 'utf8').trim();
}
const sha = v => crypto.createHash('sha256').update(String(v)).digest();
const eq = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const hash = async (pw, salt) => (await scrypt(pw, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex');
const DAYS = 30, sessFile = F('sessions.json');
let sessions = new Map(Object.entries(readJson(sessFile) || {}));
const saveSess = () => writeAtomic(sessFile, JSON.stringify(Object.fromEntries(sessions)));
const cookie = (v, age) => `friends_admin=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${SECURE ? '; Secure' : ''}`;
const token = q => /(?:^|;\s*)friends_admin=([a-f0-9]{64})/.exec(q.headers.cookie || '')?.[1];
const authed = q => { const t = token(q); if (!t) return false; const e = sessions.get(sha(t).toString('hex')); return !!e && e > Date.now(); };
function open(res) {
  const t = crypto.randomBytes(32).toString('hex'), now = Date.now();
  for (const [k, e] of sessions) if (e < now) sessions.delete(k);
  while (sessions.size >= 20) sessions.delete(sessions.keys().next().value);
  sessions.set(sha(t).toString('hex'), now + DAYS * 864e5); saveSess();
  res.setHeader('Set-Cookie', cookie(t, DAYS * 86400));
}
// 6 محاولات غلط لكل جهاز في ربع ساعة، وعملية تحقق واحدة في المرة
const fails = new Map(); let busy = 0;
const ip = q => String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',').pop().trim();
const blocked = q => { const f = fails.get(ip(q)); return f && f.t > Date.now() - 9e5 && f.n >= 6; };
const fail = q => { const k = ip(q), f = fails.get(k), now = Date.now(); if (fails.size > 5000) fails.clear(); fails.set(k, f && f.t > now - 9e5 ? { n: f.n + 1, t: f.t } : { n: 1, t: now }); };

/* ---- HTTP ---- */
function body(q, max) {
  return new Promise((ok, no) => {
    if (+q.headers['content-length'] > max) { q.resume(); return no(new Bad('الملف كبير زيادة', 413)); }
    const c = []; let n = 0;
    q.on('data', b => { n += b.length; if (n > max) { no(new Bad('الملف كبير زيادة', 413)); q.destroy(); } else c.push(b); });
    q.on('end', () => ok(Buffer.concat(c))); q.on('error', no);
  });
}
const jbody = async (q, max) => { try { return JSON.parse((await body(q, max)).toString('utf8')); } catch (e) { if (e instanceof Bad) throw e; throw new Bad('بيانات مش مفهومة'); } };
const send = (res, code, type, data, h = {}) => { res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(data), ...h }); res.end(res.req.method === 'HEAD' ? undefined : data); };
const json = (res, code, o) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(o), { 'Cache-Control': 'no-store' });
const TYPES = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8' };
const kind = b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b.length > 8 && b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : null;
const NOFRAME = { 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Robots-Tag': 'noindex' };

const SHIM = `<style>[data-tab=orders]{display:none!important}</style><script>
if(!location.hash)history.replaceState(null,'','#manage');
{const post=async(u,b,t)=>{let r;try{r=await fetch(u,{method:'POST',body:b,headers:{'Content-Type':t}})}catch{throw{message:'النت مش واصل. جرّب تاني.'}}
const j=await r.json().catch(()=>({}));if(r.status===401){alert('الدخول انتهى. تعديلاتك محفوظة على الموبايل، ادخل تاني وانشرها.');location.href='/admin';}if(!r.ok)throw{code:r.status===409?'conflict':'x',message:j.error};return j};
const api={stats:{get:()=>post('/api/stats','{}','application/json')},user:{canEdit:async()=>true},artifact:{publish:async(h,d)=>{const j=await post('/api/publish',JSON.stringify(d),'application/json');if(j.changed)setTimeout(()=>location.reload(),900)}},assets:{upload:b=>{if(!b.type.startsWith('image/'))throw{message:'الصور بس اللي بتترفع هنا'};return post('/api/image',b,b.type)}}};
window.claude={use:async k=>api[k]??null}}
</script>`;
const LOGIN = setup => `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>إدارة Friends stores</title><link rel="icon" href="/icon.svg">${ADMIN_HEAD}<style>:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:20px;background:light-dark(#fcfaf5,#0a1d18);color:light-dark(#18342e,#f2eee2);font:17px/1.7 Tahoma,Arial,sans-serif}form{width:min(400px,100%);display:grid;gap:16px;background:light-dark(#fff,#122c25);border:1px solid light-dark(#e3dccd,#2b4a3f);border-radius:16px;padding:24px}img{width:64px}h1{font-size:23px;margin:0}p{margin:0}label{display:grid;gap:6px;font-weight:600}input{font:inherit;min-height:48px;width:100%;padding:8px 12px;border-radius:10px;border:1.5px solid light-dark(#cdd8ce,#3f6153);background:light-dark(#fff,#0e2720);color:inherit;direction:ltr;text-align:left}button{font:600 17px Tahoma,Arial;min-height:50px;border:0;border-radius:10px;background:#a92f3a;color:#fff}button:disabled{opacity:.6}#e{color:light-dark(#a92f3a,#ff9aa2);font-weight:600}small{font-weight:400}</style></head><body><form id="f"><img src="/icon.svg" alt=""><h1>${setup ? 'أول دخول: اختار كلمة السر' : 'إدارة Friends stores'}</h1>${setup ? '<label>كود التفعيل<input name="code" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>' : '<input type="text" name="username" value="admin" autocomplete="username" hidden>'}<label>${setup ? 'كلمة سر جديدة <small>10 حروف أو أكتر</small>' : 'كلمة السر'}<input type="password" name="pw" required ${setup ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"'}></label>${setup ? '<label>اكتبها تاني<input type="password" name="pw2" required autocomplete="new-password"></label>' : ''}<p id="e" role="alert"></p><button>${setup ? 'احفظ وادخل' : 'ادخل'}</button></form><script>
f.onsubmit=async v=>{v.preventDefault();const d=Object.fromEntries(new FormData(f)),b=f.querySelector('button');e.textContent='';if('pw2'in d&&d.pw!==d.pw2)return e.textContent='كلمتين السر مش زي بعض.';b.disabled=true;try{const r=await fetch('/api/${setup ? 'setup' : 'login'}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}),j=await r.json();if(r.ok)return location.reload();e.textContent=j.error}catch{e.textContent='النت مش واصل. جرّب تاني.'}b.disabled=false}
</script></body></html>`;

async function api(q, res, p) {
  if (q.method !== 'POST') throw new Bad('غير متاح', 405);
  let o; try { o = new URL(q.headers.origin).host; } catch {}
  if (o !== q.headers.host) throw new Bad('الطلب مرفوض', 403);
  if (p === '/api/setup' || p === '/api/login') {
    if (blocked(q)) throw new Bad('محاولات كتير غلط. استنى ربع ساعة وجرّب تاني.', 429);
    const d = await jbody(q, 4096), pw = d.pw;
    if (typeof pw !== 'string' || pw.length > 200) throw new Bad('كلمة السر مش صح.');
    if (busy >= 3) throw new Bad('السيرفر مشغول. جرّب بعد ثانية.', 429);
    busy++;
    try {
      if (p === '/api/setup') {
        const c = setupCode(); if (!c) throw new Bad('كلمة السر اتعملت قبل كده. حدّث الصفحة وادخل بيها.', 409);
        if (!eq(String(d.code || '').trim().toLowerCase(), c)) { fail(q); throw new Bad('كود التفعيل غلط.', 403); }
        if (pw.length < 10) throw new Bad('كلمة السر لازم 10 حروف أو أكتر.');
        const salt = crypto.randomBytes(16).toString('hex'), h = await hash(pw, salt);
        if (auth()) throw new Bad('كلمة السر اتعملت قبل كده.', 409);
        writeAtomic(authFile, JSON.stringify({ salt, h })); fs.rmSync(codeFile, { force: true }); sessions.clear();
        console.log('admin password set');
      } else {
        const a = auth(); if (!a) throw new Bad('لسه مفيش كلمة سر. حدّث الصفحة.', 409);
        if (!eq(await hash(pw, a.salt), a.h)) { fail(q); throw new Bad('كلمة السر غلط.', 403); }
      }
    } finally { busy--; }
    fails.delete(ip(q)); open(res); return json(res, 200, { ok: true });
  }
  if (p === '/api/hit') { hit(q, await jbody(q, 500)); res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }
  if (!auth() || !authed(q)) throw new Bad('ادخل الأول', 401);
  if (p === '/api/stats') return json(res, 200, report());
  if (p === '/api/publish') {
    const d = await jbody(q, 4e6), { now, data } = site();
    if (d.rev !== data.rev + 1) throw new Bad('الصفحة اتغيرت من مكان تاني', 409);
    const before = JSON.stringify(d.products.map?.(x => x.code)), clean = check(d, data);
    const n = (saved?.n || 0) + 1, next = { n, at: new Date().toISOString(), base: now, data: clean };
    if (saved) { writeAtomic(F(`history/${String(saved.n).padStart(6, '0')}.json`), JSON.stringify(saved)); const L = fs.readdirSync(F('history')).sort(); for (const x of L.slice(0, -50)) fs.rmSync(F('history/' + x)); }
    writeAtomic(F('state.json'), JSON.stringify(next)); saved = next;
    console.log(`published #${n}: ${clean.products.length} products, ${clean.products.filter(x => x.price == null).length} without price`);
    return json(res, 200, { rev: site().data.rev, changed: before !== JSON.stringify(clean.products.map(x => x.code)) });
  }
  if (p === '/api/image') {
    const b = await body(q, 8e6), t = kind(b); if (!t) throw new Bad('الصورة دي مش مدعومة. جرّب JPG أو PNG.');
    if (fs.readdirSync(F('img')).length > 5000) throw new Bad('مساحة الصور اتملت.');
    const id = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32); writeAtomic(F('img/' + id), b);
    return json(res, 200, { id });
  }
  if (p === '/api/logout') { sessions.delete(sha(token(q)).toString('hex')); saveSess(); res.setHeader('Set-Cookie', cookie('', 0)); return json(res, 200, { ok: true }); }
  throw new Bad('مش موجود', 404);
}

const server = http.createServer(async (q, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    let p; try { p = decodeURIComponent(q.url.split('?')[0]); } catch { throw new Bad('عنوان غلط'); }
    if (p.startsWith('/api/')) return await api(q, res, p);
    if (q.method !== 'GET' && q.method !== 'HEAD') throw new Bad('غير متاح', 405);
    if (p === '/' || p === '/index.html') {
      const s = site(), h = { ETag: s.etag, 'Cache-Control': 'no-cache' };
      if (q.headers['if-none-match'] === s.etag) { res.writeHead(304, h); return res.end(); }
      return send(res, 200, TYPES['.html'], s.html, h);
    }
    const pm = /^\/p\/(FR-\d{4,6})\/?$/i.exec(p);
    if (pm) { const x = productPage(pm[1]); if (x) return send(res, 200, TYPES['.html'], x, { 'Cache-Control': 'no-cache' }); res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }); return res.end(); }
    if (p === '/sitemap.xml') return send(res, 200, TYPES['.xml'], sitemap(), { 'Cache-Control': 'public, max-age=3600' });
    if (p === '/robots.txt') return send(res, 200, TYPES['.txt'], `User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${ORIGIN}/sitemap.xml\n`, { 'Cache-Control': 'public, max-age=3600' });
    if (p === '/admin/') { res.writeHead(302, { Location: '/admin' }); return res.end(); }
    if (p === '/admin') {
      const setup = !!setupCode();
      return send(res, 200, TYPES['.html'], !setup && authed(q) ? site().html.replace(SHOP_OG + SHOP_HEAD, () => ADMIN_HEAD + SHIM) : LOGIN(setup), NOFRAME);
    }
    if (p === '/healthz') { site(); return send(res, 200, 'text/plain', 'ok'); }
    const m = /^\/_blob\/([a-f0-9]{32})$/.exec(p);
    let f, type;
    if (m) { f = F('img/' + m[1]); const b = fs.existsSync(f) ? fs.readFileSync(f) : null; if (!b) throw new Bad('مش موجود', 404); return send(res, 200, kind(b), b, { 'Cache-Control': 'public, max-age=31536000, immutable' }); }
    f = path.join(SITE, path.normalize(p)); type = TYPES[path.extname(f).toLowerCase()];
    if (!f.startsWith(SITE + path.sep) || p.includes('\0') || p.includes('/.') || !type) throw new Bad('مش موجود', 404);
    const st = fs.lstatSync(f, { throwIfNoEntry: false }); if (!st?.isFile()) throw new Bad('مش موجود', 404);
    const tag = `"${st.size.toString(36)}-${st.mtimeMs.toString(36)}"`, h = { ETag: tag, 'Cache-Control': 'public, max-age=3600' };
    if (q.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
    return send(res, 200, type, fs.readFileSync(f), h);
  } catch (e) {
    const code = e instanceof Bad ? e.code : 500; if (code === 500) console.error(e);
    if (res.headersSent) return res.destroy();
    json(res, code, { error: code === 500 ? 'حصلت مشكلة. جرّب تاني.' : e.message });
  }
});
server.requestTimeout = 60000; server.headersTimeout = 15000;
site(); setupCode();
server.listen(PORT, () => console.log('friends-stores listening on ' + PORT));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { if (statTimer) saveStats(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
