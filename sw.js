// オフライン用（Web サーバーに置いたときだけ動く）。
// 一度開くとファイルを端末に保存し、次からはネットがなくても開けるようにする。
// ファイルを変えたら CACHE の番号を1つ上げる（古い保存を捨てて、新しいものを使わせるため）
const CACHE = "popup-sales-v4";
const FILES = [
  "./",
  "index.html",
  "css/style.css",
  "js/logic.js",
  "js/storage.js",
  "js/app.js",
  "manifest.webmanifest",
  "icon.svg",
  "logo.jpeg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

// 保存したファイルを先に使う（ネットがなくても開ける）
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});
