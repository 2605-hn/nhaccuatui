// PWA: đăng ký service worker, nút "Cài app", báo ngoại tuyến. Nạp sau boot.js.
(() => {
  if (window.Platform && Platform.isDesktop) return;      // app desktop (Tauri) có cơ chế riêng, không dùng service worker
  const btn = $('pwaInstall'), note = $('pwaNote');
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let deferred = null;

  function ui() {
    btn.classList.toggle('hide', !deferred || standalone());
    note.textContent = standalone() ? 'Đang chạy như một ứng dụng độc lập.'
      : deferred ? ''
      : 'Nếu trình duyệt hỗ trợ, nút cài sẽ hiện ở thanh địa chỉ (Chrome/Edge) hoặc trong menu Chia sẻ → “Thêm vào MH chính” (iPhone).';
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ui(); });
  window.addEventListener('appinstalled', () => { deferred = null; ui(); setMessage('Đã cài MY SOUND như một ứng dụng.', 'success'); });
  btn.onclick = async () => {
    if (!deferred) return;
    const d = deferred; deferred = null; ui();
    try { await d.prompt(); await d.userChoice; } catch (e) {}
  };

  // Báo ngoại tuyến: giao diện vẫn mở được nhưng nhạc nằm trên Supabase nên không phát được
  const OFFLINE = 'Bạn đang ngoại tuyến: giao diện vẫn mở được nhưng không tải hay phát được nhạc.';
  const net = () => {
    const el = $('msg');
    if (!navigator.onLine) setMessage(OFFLINE, 'error');
    else if (el.textContent === OFFLINE) setMessage('');
  };
  window.addEventListener('offline', net); window.addEventListener('online', net);
  if (!navigator.onLine) net();

  const okOrigin = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && okOrigin) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker:', e)));
  }
  ui();
})();
