// FIT重點複習：離線快取
// 頁面採「網路優先」：連網時拿最新版；離線、網路太慢（逾時）或網站回傳錯誤時，改用上次存下的正常版本。
// 只有確認是本 App 的正常頁面（HTTP 200 且含 App 標記）才會覆蓋離線版本，避免錯誤頁或 Wi‑Fi 登入頁取代離線版。
const CACHE = "review-app-1568a999b3b9";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png"];
const FONT_CACHE = "review-app-fonts";
const APP_MARK = "FIT重點複習";
const NAV_TIMEOUT = 4000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 確認回應是本 App 的正常頁面，才存成離線版本
async function isAppPage(res) {
  if (!res || !res.ok || res.type === "opaque") return false;
  if (!(res.headers.get("content-type") || "").includes("text/html")) return false;
  try { return (await res.clone().text()).includes(APP_MARK); } catch (err) { return false; }
}

async function cachedPage() {
  return (await caches.match("./index.html")) || (await caches.match("./"));
}

async function handleNavigate(e) {
  const req = e.request;
  const cached = await cachedPage();
  const net = fetch(req).then(async (res) => {
    if (await isAppPage(res)) {
      const c = await caches.open(CACHE);
      await c.put("./index.html", res.clone());
      return res;
    }
    // 網站回傳錯誤或不是本 App 的頁面：有離線版本就用離線版本
    return cached || res;
  });
  // 讓背景下載在回應之後仍能完成並存入快取
  e.waitUntil(net.catch(() => {}));
  if (!cached) return net;
  // 網路太慢時先顯示離線版本；網路之後回來的新版本仍會在背景存起來，下次開啟生效
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NAV_TIMEOUT));
  return Promise.race([net.catch(() => cached), timeout]);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 字型：先用快取，背景更新（離線時退回系統字型）
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(
      caches.open(FONT_CACHE).then(async (c) => {
        const hit = await c.match(req);
        const net = fetch(req).then((res) => { if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }).catch(() => hit || Response.error());
        return hit || net;
      }),
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    e.respondWith(handleNavigate(e));
    return;
  }

  // 其他同站資源（圖示、manifest）：快取優先；只把正常回應存入快取
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
