// אפליקציית הספרייה לטאבלט (10.12.2026). נרשם מ-app.html; שולט בכל gan-naul/.
// 1. כל דף נעול שעובר כאן מקבל בראשו שורה שמעתיקה את הקוד השמור (localStorage "kz-app", נשמר רק ב-app.html)
//    ל-sessionStorage "kz", כך שתבנית הנעילה הרגילה נפתחת לבד. התבניות עצמן (build_locked, gdecks_build,
//    daily-story/library.py) לא שונו.
// 2. דפים: קודם רשת (עם השהיה קצרה), ואם אין – מהזיכרון. תמונות, גופנים, קובצי PDF מוצפנים: מהזיכרון, ומתעדכנים ברקע.
// (v2 10.12: מסך מלא)
// 3. הקלטות (בקשות Range) עוברות ישר לרשת.
// 4. (13.12.2026) הקלטות וקובצי PDF מ-yudataub.github.io/z-files נטענים מ-www.kol-toda.co.il/z-files (אותו קובץ):
//    הכתובת של גיטהאב מפנה לשם בכל מקרה, ובסינון כמו רימון היא עלולה להיחסם.
const PAGES = "gn-pages-v1", MEDIA = "gn-media-v1";
const SHELL = ["app.html", "manifest.webmanifest", "app-icon-192.png", "app-icon-512.png"];
const INJ = '<script>try{if(!sessionStorage.getItem("kz")){var k=localStorage.getItem("kz-app");if(k)sessionStorage.setItem("kz",k)}}catch(e){}' +
  '(function(){var oc=document.close;document.close=function(){var r=oc.apply(document,arguments);try{' +
  'document.querySelectorAll("[data-src*=\\"yudataub.github.io/z-files/\\"]").forEach(function(e){e.dataset.src=e.dataset.src.replace("yudataub.github.io/z-files/","www.kol-toda.co.il/z-files/")});' +
  'if(!location.pathname.endsWith("/app.html")&&!document.getElementById("gn-home")){var a=document.createElement("a");a.id="gn-home";a.href=new URL("app.html",self.GN_BASE).href;a.textContent="🏠";a.title="לדף הבית של האפליקציה";' +
  'a.style.cssText="position:fixed;bottom:14px;left:14px;z-index:2147483647;width:48px;height:48px;border-radius:50%;background:#6d28d9;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.3);opacity:.85";' +
  'if(matchMedia("(display-mode: standalone)").matches||matchMedia("(display-mode: fullscreen)").matches||navigator.standalone)document.body.appendChild(a)}}catch(e){}return r}})()</script>';

self.addEventListener("install", e => {
  e.waitUntil(caches.open(PAGES).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

const BASE = new URL("./", self.registration.scope).href;

async function inject(resp) {
  const ct = resp.headers.get("content-type") || "";
  if (!ct.includes("text/html")) return resp;
  let t = await resp.text();
  if (t.includes("const D =") && !t.includes("kz-app")) {
    const inj = INJ.replace("self.GN_BASE", JSON.stringify(BASE));
    t = t.replace(/<head[^>]*>/i, m => m + inj);
  }
  return new Response(t, {status: resp.status, statusText: resp.statusText,
                          headers: {"content-type": "text/html; charset=utf-8"}});
}

function keyOf(req) {          // דף = אותו קובץ, בלי ?שאילתה ו-#עוגן
  const u = new URL(req.url); u.search = ""; u.hash = "";
  if (u.pathname.endsWith("/")) u.pathname += "index.html";
  return u.href;
}

async function pageFirstNet(req) {
  const cache = await caches.open(PAGES);
  const key = keyOf(req);
  const net = fetch(req).then(r => {
    if (r.ok) cache.put(key, r.clone());
    return r;
  });
  const cached = await cache.match(key);
  if (!cached) {
    try { return await inject(await net); }
    catch (_) {
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<body dir="rtl" style="font:20px/1.6 Arial,sans-serif;text-align:center;padding:60px 20px">' +
        '<p>📴 אין אינטרנט, והדף הזה עוד לא שמור בטאבלט.</p><p><a href="' + BASE + 'app.html">🏠 לדף הבית</a></p>',
        {status: 503, headers: {"content-type": "text/html; charset=utf-8"}});
    }
  }
  // יש עותק שמור: מחכים לרשת עד 4 שניות, אחרת מגישים את השמור (והרשת ממשיכה לעדכן ברקע)
  const timeout = new Promise(res => setTimeout(() => res(null), 4000));
  try {
    const r = await Promise.race([net, timeout]);
    if (r && r.ok) return inject(r);
  } catch (_) {}
  net.catch(() => {});
  return inject(cached);
}

async function mediaCacheFirst(req) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req, {ignoreVary: true});
  const net = fetch(req).then(r => {
    if (r.ok || r.type === "opaque") cache.put(req, r.clone()).catch(() => {});
    return r;
  });
  if (hit) { net.catch(() => {}); return hit; }
  return net;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const u = new URL(req.url);
  if (u.protocol !== "https:" && u.protocol !== "http:") return;
  if (u.hostname === "yudataub.github.io" && u.pathname.startsWith("/z-files/")) {
    e.respondWith(fetch("https://www.kol-toda.co.il" + u.pathname, {mode: "cors"})); return;
  }
  const inScope = req.url.startsWith(BASE);
  const isPage = req.mode === "navigate" || req.destination === "document" || req.destination === "iframe" ||
                 /\.html?$/.test(u.pathname) || u.pathname.endsWith("/");
  if (inScope && isPage) { e.respondWith(pageFirstNet(req)); return; }
  if (/\.(mp3|m4a|mp4|wav|ogg)$/i.test(u.pathname)) return;      // שמע ווידאו – ישר לרשת
  if (u.hostname.endsWith("google-analytics.com") || u.hostname.endsWith("googletagmanager.com")) return;
  if (["image", "font", "style", "script"].includes(req.destination) || /\.(json|webp|png|jpe?g|gif|svg|css|js|woff2?)$/i.test(u.pathname)) {
    e.respondWith(mediaCacheFirst(req)); return;
  }
});

// הורדת הכול לקריאה בלי אינטרנט – app.html שולח רשימת דפים
self.addEventListener("message", e => {
  if (e.data && e.data.type === "clear") e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(MEDIA)]));
});
