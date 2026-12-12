// Thông báo (#msg) hiện thành toast cố định phía trên thanh phát và tự ẩn sau vài giây.
// Trước đây #msg nằm ở cuối trang (dưới danh sách, bị thanh phát che) nên người dùng không thấy thông báo lỗi.
(() => {
  const el = $('msg');
  let timer = 0;
  const place = () => { const p = document.querySelector('.player'); el.style.bottom = ((p ? p.offsetHeight : 90) + 14) + 'px'; };
  const clear = () => { clearTimeout(timer); el.textContent = ''; el.className = ''; };
  new MutationObserver(() => {
    clearTimeout(timer);
    const t = el.textContent;
    if (!t) return;
    place();
    if (/^Đang/.test(t)) return;                                   // đang xử lý: giữ cho tới khi có kết quả
    timer = setTimeout(() => { if (el.textContent === t) clear(); }, el.classList.contains('error') ? 12000 : 5000);
  }).observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  el.addEventListener('click', clear);                              // bấm vào để đóng
  window.addEventListener('resize', () => { if (el.textContent) place(); });
})();
