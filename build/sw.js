/* 存在手機上的網站：版本＝內容雜湊，同一版直接開存好的，不等網路；部署新內容後瀏覽器會自己換成新的一份。
   語音檔不存，太大。版本和頁面清單由 build_site.py 填入。 */
const CACHE = 'twlife-__VER__', PRE = __PRE__, LATER = __LATER__;
const at = u => new URL(u, registration.scope).href;
const key = u => { const x = new URL(u); x.search = x.hash = ''; x.pathname = x.pathname.replace(/index(\.html)?$/, '').replace(/\.html$/, ''); return x.href; };

async function keep(url, res) {
  if (res.status !== 200) return;
  const copy = new Response(await res.blob(), { headers: res.headers });   // 轉址來的回應不能直接拿來開頁面，重新包一次
  await (await caches.open(CACHE)).put(key(url), copy);
}
async function warm() {
  const c = await caches.open(CACHE);
  for (const u of LATER) if (!(await c.match(key(at(u))))) await fetch(at(u)).then(r => keep(at(u), r)).catch(() => {});
}

self.addEventListener('install', e => {
  e.waitUntil(Promise.all(PRE.map(u => fetch(at(u), { cache: 'reload' }).then(r => keep(at(u), r)).catch(() => {}))).then(() => skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('twlife-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'warm') e.waitUntil(warm()); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range') || u.pathname.endsWith('.mp3')) return;
  e.respondWith((async () => {
    const old = await (await caches.open(CACHE)).match(key(r.url));
    if (old) return old;
    try {
      const res = await fetch(r);
      if (res.status === 200) { const c = res.clone(); e.waitUntil(keep(r.url, c).catch(() => {})); }
      return res;
    } catch (err) {
      if (r.mode !== 'navigate') throw err;
      return new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>離線</title><p style="font:16px/1.7 sans-serif;padding:24px">目前沒有網路，這一頁之前沒開過，所以看不到。<br><a href="' + registration.scope + '">回首頁</a></p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});