// オフライン用（Web サーバーに置いたときだけ動く）。
// 一度開くとファイルを端末に保存し、次からはネットがなくても開けるようにする。
// ファイルを変えたら CACHE の番号を1つ上げる（古い保存を捨てて、新しいものを使わせるため）
const CACHE = "popup-sales-v9";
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

// 保存するときは、ブラウザが一時的に覚えているファイル（GitHub Pages では10分間）を使わず、
// 必ずネットから取り直す（そうしないと、新しい版の中に古いファイルが入ってしまうことがある）
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

// 保存したファイルを先に使う（ネットがなくても開ける）
// ・アドレスの後ろに ?… が付いていても、保存したファイルを使う（ホーム画面から開くと付くことがある）
// ・画面（ページ）を開こうとして、保存もネットもないときは、保存した index.html を返す
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(request).catch(() =>
          request.mode === "navigate"
            ? caches.match("index.html").then((page) => page || Response.error())
            : Response.error(),
        ),
    ),
  );
});
