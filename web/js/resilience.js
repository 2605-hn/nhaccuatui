// ===== ỔN ĐỊNH LINK NHẠC =====
// Link nhạc Supabase hết hạn sau 1 giờ. Module này (không sửa play()):
//  1) nhớ link đã xin, không xin lại khi còn dùng được;
//  2) tự làm mới link khi: tạm dừng lâu rồi bấm phát, tua, hoặc phát lỗi do link hết hạn, rồi phát tiếp đúng vị trí cũ;
//  3) nạp trước link của bài kế tiếp (chỉ khi không bật Ngẫu nhiên / Lặp lại) để bấm Next là phát ngay.
// Chỉ nạp trước LINK, không tải trước dữ liệu âm thanh (đỡ tốn băng thông Supabase).
window.LinkGuard = (() => {
  const TTL = 3600;               // giây, giống play()
  const MARGIN = 120000;          // làm mới khi link còn dưới 2 phút
  const REUSE_MIN = 600000;       // chỉ dùng lại link nhớ sẵn nếu còn ít nhất 10 phút
  const cache = new Map();        // 'bucket/path' -> { url, exp }
  const key = (b, p) => b + '/' + p;
  const now = () => Date.now();
  const cur = () => trs.find(t => t.id === au.dataset.tid);
  const entry = t => (t ? cache.get(key('music', t.path)) : null);
  const nearExpiry = t => { const e = entry(t); return !!e && e.exp - now() < MARGIN; };
  function prune() {
    for (const [k, v] of cache) if (v.exp < now()) cache.delete(k);
    while (cache.size > 30) cache.delete(cache.keys().next().value);
  }

  // ---- Chặn createSignedUrl của Supabase Storage ----
  function wrapStorage(st) {
    const from = st.from.bind(st);
    st.from = bucket => {
      const api = from(bucket), raw = api.createSignedUrl.bind(api);
      api.createSignedUrl = async (path, expiresIn, opts) => {
        const k = key(bucket, path), hit = cache.get(k);
        if (hit && hit.exp - now() > REUSE_MIN) return { data: { signedUrl: hit.url }, error: null };
        const res = await raw(path, expiresIn, opts);
        if (!res.error && res.data && res.data.signedUrl) { cache.set(k, { url: res.data.signedUrl, exp: now() + (expiresIn || TTL) * 1000 }); prune(); }
        return res;
      };
      api.__rawSigned = raw;
      return api;
    };
    return st;
  }
  function install() {
    let d = null, o = sb;
    while (o && !d) { d = Object.getOwnPropertyDescriptor(o, 'storage'); o = Object.getPrototypeOf(o); }
    if (!d) return false;
    if (d.get) { const g = d.get; Object.defineProperty(sb, 'storage', { configurable: true, get() { return wrapStorage(g.call(sb)); } }); return true; }
    if (d.value) { wrapStorage(d.value); return true; }
    return false;
  }
  const installed = install();
  if (!installed) console.warn('LinkGuard: không gắn được vào Supabase Storage, tắt tự làm mới link.');

  async function fresh(bucket, path) {          // ép xin link mới, bỏ qua bộ nhớ
    const api = sb.storage.from(bucket);
    const res = await (api.__rawSigned || api.createSignedUrl)(path, TTL);
    if (!res.error && res.data && res.data.signedUrl) cache.set(key(bucket, path), { url: res.data.signedUrl, exp: now() + TTL * 1000 });
    return res;
  }

  // ---- Làm mới link của bài đang phát, giữ vị trí ----
  let busy = false, attempts = { id: null, n: 0, t: 0 }, lastPlay = 0, pending = null, ourSrc = '';
  const stamp = () => { if (!au.paused) lastPlay = now(); };
  au.addEventListener('playing', stamp); au.addEventListener('timeupdate', stamp);
  async function refresh(reason) {
    const t = cur();
    if (!installed || !t || busy || !au.getAttribute('src')) return false;
    if (reason === 'error') {                   // tối đa 2 lần / phút / bài để không lặp vô hạn
      const n = now();
      if (attempts.id !== t.id || n - attempts.t > 60000) attempts = { id: t.id, n: 0, t: n };
      if (attempts.n >= 2) return false;
      attempts.n++;
    }
    busy = true;
    const pos = au.currentTime, id = t.id;
    // Lỗi mạng làm Chromium tự tạm dừng: coi là đang phát nếu vừa phát trong 1,5 giây trước đó
    const playing = !au.paused || (reason === 'error' && now() - lastPlay < 1500);
    setMessage('Đang làm mới liên kết nhạc…');
    try {
      const { data, error } = await fresh('music', t.path);
      if (error || !data) return false;
      if (au.dataset.tid !== id) return true;   // đã chuyển bài trong lúc chờ
      if (pending) au.removeEventListener('loadedmetadata', pending);
      pending = function onMeta() {
        au.removeEventListener('loadedmetadata', onMeta); pending = null;
        if (au.dataset.tid !== id) return;
        if (Number.isFinite(au.duration) && pos > 0) au.currentTime = Math.min(pos, Math.max(0, au.duration - 0.25));
        if (playing) au.play().catch(() => {});
        setMessage('');
      };
      au.addEventListener('loadedmetadata', pending);
      au.src = ourSrc = data.signedUrl;
      return true;
    } catch (e) { return false; } finally { busy = false; }
  }

  au.addEventListener('loadstart', () => {   // nguồn bị đổi bởi nơi khác (đổi bài...): bỏ việc chờ khôi phục vị trí
    if (pending && au.src !== ourSrc) { au.removeEventListener('loadedmetadata', pending); pending = null; }
  });
  const prevErr = au.onerror;
  au.onerror = async ev => {
    const c = au.error && au.error.code;        // 2 = mạng, 4 = không tải được nguồn (link hết hạn thường rơi vào đây)
    if (au.getAttribute('src') && au.dataset.tid && (c === 2 || c === 4) && await refresh('error')) return;
    if (prevErr) prevErr.call(au, ev);
  };
  au.addEventListener('play', () => { if (nearExpiry(cur())) refresh('expiring'); });            // tạm dừng lâu rồi phát tiếp
  au.addEventListener('seeking', () => { if (!busy && nearExpiry(cur())) refresh('expiring'); }); // tua khi link sắp hết hạn

  // ---- Nạp trước link bài kế tiếp ----
  let pf = 0;
  function schedule() {
    clearTimeout(pf);
    pf = setTimeout(async () => {
      if (!installed || shuf || rep || queue[qi] !== au.dataset.tid) return;   // Ngẫu nhiên/Lặp lại: không biết trước bài kế
      const nt = trs.find(t => t.id === queue[qi + 1]);
      const e = entry(nt);
      if (!nt || (e && e.exp - now() > REUSE_MIN)) return;
      try { await sb.storage.from('music').createSignedUrl(nt.path, TTL); } catch (err) {}
    }, 3000);
  }
  au.addEventListener('playing', schedule);
  document.addEventListener('mysound:queue', schedule);   // hàng đợi đổi (Phát tiếp theo...): nạp lại link bài kế mới
  au.addEventListener('emptied', () => { clearTimeout(pf); if (!au.getAttribute('src')) cache.clear(); });   // đăng xuất: xoá link đã nhớ

  return { installed, cache, fresh, refresh, nearExpiry, refreshing: () => busy || !!pending };
})();
