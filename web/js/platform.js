// Phát hiện nơi app đang chạy. Dùng kiểm tra tính năng, không dò tên trình duyệt.
// Giai đoạn desktop (Tauri) sẽ bổ sung các hàm riêng cho desktop ở đây.
window.Platform = (() => {
  const desktop = !!(window.__TAURI__ || window.__TAURI_INTERNALS__);
  document.documentElement.classList.add(desktop ? 'is-desktop' : 'is-web');
  return { isDesktop: desktop, name: desktop ? 'desktop' : 'web' };
})();
