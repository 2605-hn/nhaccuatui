// MY SOUND service worker.
// Mục đích: lưu GIAO DIỆN (HTML/CSS/JS/ảnh) để mở được khi mạng chậm hoặc ngoại tuyến.
// KHÔNG đụng tới nhạc, Supabase hay LRCLIB: chỉ xử lý request cùng nguồn, bỏ qua audio/video và request Range.
// Chiến lược "mạng trước": online thì luôn lấy bản mới nhất (nên triển khai bản mới không cần làm gì thêm),
// chỉ dùng bản đã lưu khi mất mạng hoặc mạng quá chậm (> 4 giây).
// Chỉ cần đổi VERSION khi muốn xoá sạch bộ nhớ đệm cũ hoặc đổi danh sách SHELL.
const VERSION = 'v4';
const CACHE = 'mysound-shell-' + VERSION;
const SHELL = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'favicon.svg',
  'js/platform.js', 'js/vendor/supabase.js', 'js/vendor/591.supabase.js',
  'js/app.js', 'js/lyrics.js', 'js/tools.js', 'js/keys.js', 'js/toast.js', 'js/library.js', 'js/resilience.js', 'js/boot.js', 'js/pwa.js',
  'my-vinyl-record.png', 'player-photo.webp', 'cursor-cat.png', 'cursor-knife-cat.png',
  'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(p => new Request(p, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('mysound-shell-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;                 // Supabase, LRCLIB, link nhạc: để trình duyệt tự xử lý
  if (r.headers.has('range') || ['audio', 'video'].includes(r.destination)) return; // không bao giờ lưu nhạc
  e.respondWith(handle(r));
});

async function handle(r) {
  const c = await caches.open(CACHE);
  const cached = (await c.match(r, { ignoreSearch: true })) || (r.mode === 'navigate' ? await c.match('index.html') : undefined);
  const net = fetch(r).then(res => {
    if (res.ok && res.type === 'basic') c.put(r, res.clone()).catch(() => {});
    return res;
  });
  if (!cached) return net;
  const slow = new Promise(res => setTimeout(() => res(cached), 4000));
  return Promise.race([net.catch(() => cached), slow]);
}
