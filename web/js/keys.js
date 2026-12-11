// ===== MEDIA SESSION + PHÍM TẮT =====
// Chỉ THÊM code. Media Session: phím media, tai nghe, màn hình khoá. Phím tắt: không chiếm phím khi đang gõ chữ.
window.MediaKeys = (() => {
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
  const trackNow = () => trs.find(t => t.id === au.dataset.tid) || trs.find(t => t.id === queue[qi]);
  const skip = sec => {
    if (!au.dataset.tid || !Number.isFinite(au.duration)) return;
    au.currentTime = Math.min(Math.max(0, au.currentTime + sec), au.duration);
  };

  // ---------- Media Session ----------
  let lastPos = 0;
  function meta() {
    if (!ms || typeof MediaMetadata === 'undefined') return;
    const t = trackNow(); if (!t) return;
    const pl = pls.find(p => p.id === t.playlist_id)?.name;
    try {
      ms.metadata = new MediaMetadata({
        title: t.name, artist: pl && pl !== SMART_UNCLASSIFIED ? pl : 'MY SOUND', album: 'MY SOUND',
        artwork: [{ src: new URL('player-photo.webp', location.href).href, sizes: '512x512', type: 'image/webp' }]
      });
    } catch (e) {}
  }
  function pos(force) {
    if (!ms || !ms.setPositionState) return;
    const now = Date.now(); if (!force && now - lastPos < 1000) return; lastPos = now;
    const d = au.duration; if (!Number.isFinite(d) || d <= 0) return;
    try { ms.setPositionState({ duration: d, playbackRate: au.playbackRate || 1, position: Math.min(Math.max(au.currentTime, 0), d) }); } catch (e) {}
  }
  function state() { if (ms) ms.playbackState = au.dataset.tid && au.getAttribute('src') ? (au.paused ? 'paused' : 'playing') : 'none'; }
  if (ms) {
    const on = (a, fn) => { try { ms.setActionHandler(a, fn); } catch (e) {} };
    on('play', () => { if (au.getAttribute('src')) au.play().catch(() => {}); else $('pp').click(); });
    on('pause', () => au.pause());
    on('stop', () => au.pause());
    on('previoustrack', () => $('prev').click());
    on('nexttrack', () => $('next').click());
    on('seekbackward', d => skip(-((d && d.seekOffset) || 10)));
    on('seekforward', d => skip((d && d.seekOffset) || 10));
    on('seekto', d => {
      if (d && Number.isFinite(d.seekTime) && au.dataset.tid && Number.isFinite(au.duration)) { au.currentTime = Math.min(Math.max(0, d.seekTime), au.duration); pos(true); }
    });
    au.addEventListener('loadstart', () => { meta(); state(); });
    ['play', 'playing', 'pause'].forEach(ev => au.addEventListener(ev, () => { state(); pos(true); }));
    ['seeked', 'loadedmetadata', 'durationchange', 'ratechange'].forEach(ev => au.addEventListener(ev, () => pos(true)));
    au.addEventListener('timeupdate', () => pos(false));
    au.addEventListener('emptied', () => { if (!au.getAttribute('src')) { try { ms.metadata = null; } catch (e) {} state(); } });
  }

  // ---------- Phím tắt ----------
  let premute = null, internal = false;
  const setVol = v => { const el = $('vol'); internal = true; el.value = String(Math.min(1, Math.max(0, v))); el.dispatchEvent(new Event('input', { bubbles: true })); internal = false; };
  $('vol').addEventListener('input', () => { if (!internal) premute = null; });
  const textLike = e => {
    const t = e.target; if (!t || !t.tagName) return false;
    if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    return t.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'color'].includes(t.type);
  };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if ($('app').classList.contains('hide') || $('smartImportModal').classList.contains('open') || textLike(e)) return;
    const t = e.target, tag = t && t.tagName, k = e.key;
    if (tag === 'INPUT' && ['checkbox', 'radio'].includes(t.type)) return;          // để ô chọn tự xử lý Space
    const interactive = t && t.closest && t.closest('button, a[href], summary, [role="button"]');
    if ((k === ' ' || k === 'Enter') && interactive) return;                          // giữ nguyên thao tác bàn phím trên nút
    if (tag === 'INPUT' && t.type === 'range' && k.startsWith('Arrow')) return;     // thanh trượt tự xử lý mũi tên
    const once = fn => { if (!e.repeat) fn(); };
    const K = k.length === 1 ? k.toLowerCase() : k;
    let handled = true;
    if (k === ' ' || k === 'Spacebar') once(() => $('pp').click());
    else if (k === 'ArrowRight') e.shiftKey ? once(() => $('next').click()) : skip(5);
    else if (k === 'ArrowLeft') e.shiftKey ? once(() => $('prev').click()) : skip(-5);
    else if (k === 'ArrowUp') setVol(Number($('vol').value) + 0.05);
    else if (k === 'ArrowDown') setVol(Number($('vol').value) - 0.05);
    else if (K === 'm') once(() => { if (premute === null) { premute = $('vol').value; setVol(0); } else { const p = Number(premute); premute = null; setVol(p); } });
    else if (K === 's') once(() => $('shuf').click());
    else if (K === 'r') once(() => $('rep').click());
    else if (K === 'l') once(() => $('lyricsBtn').click());
    else if (K === 'q') once(() => $('queueBtn').click());
    else if (K === 'f') { if ($('lyricsPanel').classList.contains('open')) once(() => $('lyFull').click()); else handled = false; }
    else handled = false;
    if (handled) e.preventDefault();
  });
  // Bấm chuột vào nút xong thì bỏ focus, để Space vẫn điều khiển phát/tạm dừng (người dùng Tab bàn phím không bị ảnh hưởng)
  document.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest && e.target.closest('button');
    if (b) setTimeout(() => { if (document.activeElement === b) b.blur(); }, 0);
  });

  state();
  return { meta, state };
})();
