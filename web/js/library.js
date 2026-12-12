// ===== YÊU THÍCH · NGHE GẦN ĐÂY · HÀNG ĐỢI =====
// Chỉ THÊM code: bọc render(), getVisibleTracks(), load(), setAuthenticated() thay vì sửa chúng.
// Dữ liệu riêng của TỪNG tài khoản nằm ở bảng `favorites` và `play_history` (xem engagement.sql); hàng đợi chỉ nằm trong trình duyệt.
window.Library = (() => {
  const FAV = 'favorites', REC = 'recent';
  const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
  let favs = new Map();            // track_id -> thời điểm thả tim (mới nhất đứng đầu)
  let recent = [];                 // track_id, mới nghe nhất trước, không trùng
  let loadedFor = null, favErr = null, histErr = null;   // null = bình thường; hoặc { kind: 'missing' | 'perm' | 'other', message, code }
  const noTable = e => e && ['PGRST205', '42P01'].includes(e.code);
  const byId = id => trs.find(t => t.id === id);
  const plName = t => (pls.find(p => p.id === t.playlist_id) || {}).name || 'Playlist';
  const ping = () => document.dispatchEvent(new Event('mysound:queue'));
  // Phân loại lỗi Supabase: thiếu bảng, chưa được cấp quyền (từ 30/10/2026 bảng mới không còn tự cấp quyền), lỗi khác
  const kindOf = e => !e ? null : noTable(e) ? 'missing' : (e.code === '42501' || /permission denied/i.test(e.message || '')) ? 'perm' : 'other';
  const mk = e => (e ? { kind: kindOf(e), message: e.message || String(e), code: e.code } : null);
  const blocked = x => !!x && (x.kind === 'missing' || x.kind === 'perm');
  const hint = x => x.kind === 'missing' ? 'Chưa có bảng trong Supabase. Hãy chạy file engagement.sql một lần trong SQL Editor.'
    : x.kind === 'perm' ? 'Bảng đã có nhưng Supabase chưa cho phép app truy cập (lỗi permission denied). Hãy chạy lại file engagement.sql mới, trong đó có lệnh GRANT.'
    : 'Lỗi máy chủ: ' + x.message + (x.code ? ' (mã ' + x.code + ')' : '');

  // ---------- Tải dữ liệu của tài khoản ----------
  async function loadUserData() {
    if (!currentUserId || loadedFor === currentUserId) return;
    const uid = currentUserId; loadedFor = uid;
    favs = new Map(); recent = []; favErr = histErr = null;
    const f = await sb.from('favorites').select('track_id,created_at').eq('user_id', uid).order('created_at', { ascending: false });
    if (f.error) { favErr = mk(f.error); console.warn('favorites:', f.error.message); }
    else f.data.forEach(r => favs.set(r.track_id, r.created_at));
    const h = await sb.from('play_history').select('track_id,played_at').eq('user_id', uid).order('played_at', { ascending: false }).limit(300);
    if (h.error) { histErr = mk(h.error); console.warn('play_history:', h.error.message); }
    else { const seen = new Set(); for (const r of h.data) if (!seen.has(r.track_id)) { seen.add(r.track_id); recent.push(r.track_id); } }
    const bad = [favErr, histErr].find(blocked);
    if (bad && currentUserId === uid) setMessage('Yêu thích và lịch sử nghe chưa dùng được. ' + hint(bad), 'error');
    if (currentUserId === uid) render();
  }
  function reset() { favs = new Map(); recent = []; loadedFor = null; favErr = histErr = null; closeMenu(); toggleQueue(false); }

  const origLoad = window.load;
  window.load = async function () {
    const r = await origLoad.apply(this, arguments);
    try { await loadUserData(); } catch (e) { console.warn('Library:', e); }
    return r;
  };
  const origAuth = window.setAuthenticated;
  window.setAuthenticated = function (s) { origAuth.apply(this, arguments); if (!(s && s.user)) reset(); };

  // ---------- Hai chế độ xem mới ----------
  const origVisible = window.getVisibleTracks;
  window.getVisibleTracks = function () {
    if (!searchQuery && viewMode === FAV) return [...favs.keys()].map(byId).filter(Boolean);
    if (!searchQuery && viewMode === REC) return recent.map(byId).filter(Boolean).slice(0, 50);
    return origVisible.apply(this, arguments);
  };
  const origRender = window.render;
  window.render = function () {
    origRender.apply(this, arguments);
    try { decorate(); } catch (e) { console.warn('Library.decorate:', e); }
  };
  function openView(mode) {
    $('searchInput').value = ''; searchQuery = ''; viewMode = mode; render();
    const x = mode === FAV ? favErr : histErr;
    setMessage(blocked(x) ? hint(x) : '', 'error');
  }
  $('navFavorites').onclick = () => openView(FAV);
  $('navRecent').onclick = () => openView(REC);

  function decorate() {
    const special = (viewMode === FAV || viewMode === REC) && !searchQuery;
    $('navFavorites').classList.toggle('active', special && viewMode === FAV);
    $('navRecent').classList.toggle('active', special && viewMode === REC);
    $('clearHistoryBtn').classList.toggle('hide', !(special && viewMode === REC && recent.length));
    const tracks = getVisibleTracks();
    if (special) {
      const fav = viewMode === FAV, n = tracks.length;
      $('plName').textContent = fav ? 'Bài hát yêu thích' : 'Nghe gần đây';
      $('libraryCaption').textContent = fav ? `${n} bài bạn đã thả tim. Mỗi tài khoản có danh sách riêng.` : `${n} bài nghe gần đây nhất. Một bài được tính khi bạn nghe ít nhất 30 giây (hoặc nửa bài nếu bài ngắn).`;
      $('currentTrackCount').textContent = n;
      $('currentTrackLabel').textContent = fav ? 'Bài yêu thích' : 'Bài nghe gần đây';
      const es = $('list').querySelector('.empty-state');
      if (es) {
        const x = fav ? favErr : histErr;
        es.querySelector('h3').textContent = fav ? 'Chưa có bài yêu thích' : 'Chưa có lịch sử nghe';
        es.querySelector('p').textContent = blocked(x) ? hint(x) : fav ? 'Bấm biểu tượng trái tim ở một bài hát để thêm vào đây.' : 'Những bài bạn nghe sẽ hiện ở đây.';
        const b = es.querySelector('[data-click]'); if (b) b.remove();
      }
    }
    const rows = [...$('list').querySelectorAll(':scope > .row')];
    if (rows.length === tracks.length) rows.forEach((row, i) => rowButtons(row, tracks[i]));
    syncHeart(); renderQueue();
  }

  // ---------- Nút trên từng dòng ----------
  function rowButtons(row, track) {
    row.dataset.id = track.id;
    const box = row.querySelector('.track-actions');
    if (!box || box.querySelector('.fav-btn')) return;
    const fav = document.createElement('button');
    fav.className = 'icon-btn fav-btn' + (favs.has(track.id) ? ' on' : '');
    fav.innerHTML = HEART; fav.setAttribute('aria-pressed', String(favs.has(track.id)));
    fav.title = 'Yêu thích'; fav.setAttribute('aria-label', 'Yêu thích');
    fav.addEventListener('click', e => { e.stopPropagation(); toggleFav(track.id); });
    const more = document.createElement('button');
    more.className = 'icon-btn more-btn'; more.textContent = '⋯'; more.title = 'Thêm tuỳ chọn'; more.setAttribute('aria-label', 'Thêm tuỳ chọn'); more.setAttribute('aria-haspopup', 'menu');
    more.addEventListener('click', e => { e.stopPropagation(); openMenu(more, track); });
    box.prepend(more); box.prepend(fav);
  }
  function refreshHearts() {
    document.querySelectorAll('#list .row').forEach(row => {
      const b = row.querySelector('.fav-btn'); if (!b) return;
      const on = favs.has(row.dataset.id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    syncHeart();
  }
  function syncHeart() {
    const id = au.dataset.tid || queue[qi], b = $('favBtn');
    b.disabled = !id; const on = !!id && favs.has(id);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Bỏ yêu thích' : 'Yêu thích';
  }

  // ---------- Yêu thích ----------
  async function toggleFav(id) {
    if (!id || !currentUserId) return;
    if (blocked(favErr)) { setMessage(hint(favErr), 'error'); return; }
    const before = favs, had = favs.has(id);
    if (had) { favs = new Map(favs); favs.delete(id); } else favs = new Map([[id, new Date().toISOString()], ...favs]);   // cập nhật ngay, hoàn tác nếu lỗi
    if (viewMode === FAV && !searchQuery) render(); else refreshHearts();
    const q = sb.from('favorites');
    const { error } = had ? await q.delete().eq('user_id', currentUserId).eq('track_id', id) : await q.insert({ user_id: currentUserId, track_id: id });
    if (error && error.code !== '23505') {
      favs = before; favErr = mk(error);
      setMessage(blocked(favErr) ? hint(favErr) : 'Không lưu được yêu thích: ' + error.message, 'error');
      if (viewMode === FAV && !searchQuery) render(); else refreshHearts();
    }
  }
  $('favBtn').onclick = () => toggleFav(au.dataset.tid || queue[qi]);

  // ---------- Lịch sử nghe: tính một lượt khi nghe đủ lâu ----------
  let acc = 0, lastT = null, logged = false, lastTid = null;
  const resetListen = () => { acc = 0; lastT = null; logged = false; };
  const threshold = () => (Number.isFinite(au.duration) && au.duration > 0 ? Math.min(30, au.duration * 0.5) : 30);
  au.addEventListener('loadstart', () => {
    const refreshing = window.LinkGuard && window.LinkGuard.refreshing();   // chỉ làm mới link thì không tính lượt mới
    if (au.dataset.tid !== lastTid || (logged && !refreshing)) { lastTid = au.dataset.tid; resetListen(); }   // đổi bài hoặc phát lại bài đã tính
    syncHeart(); renderQueue();
  });
  au.addEventListener('ended', resetListen);                         // lặp lại bài thì tính lượt mới
  au.addEventListener('seeking', () => { lastT = null; });           // tua không tính là đã nghe
  au.addEventListener('pause', () => { lastT = null; });
  au.addEventListener('timeupdate', () => {
    if (au.paused || au.seeking) { lastT = null; return; }
    const t = au.currentTime;
    if (lastT !== null) { const d = t - lastT; if (d > 0 && d < 1.5) acc += d; }
    lastT = t;
    if (!logged && acc >= threshold()) { logged = true; logPlay(au.dataset.tid); }
  });
  async function logPlay(id) {
    if (!id || !currentUserId) return;
    recent = [id, ...recent.filter(x => x !== id)].slice(0, 300);
    if (viewMode === REC && !searchQuery) render();
    if (blocked(histErr)) return;
    const { error } = await sb.from('play_history').insert({ user_id: currentUserId, track_id: id });
    if (error) { const first = !histErr; histErr = mk(error); if (first) setMessage('Không lưu được lịch sử nghe. ' + hint(histErr), 'error'); }
    else if (histErr && histErr.kind === 'other') histErr = null;
  }
  $('clearHistoryBtn').onclick = async () => {
    if (!recent.length || !confirm('Xóa toàn bộ lịch sử nghe của tài khoản này?')) return;
    const { error } = await sb.from('play_history').delete().eq('user_id', currentUserId);
    if (error) { setMessage('Không xóa được lịch sử: ' + error.message, 'error'); return; }
    recent = []; render(); setMessage('Đã xóa lịch sử nghe.', 'success');
  };

  // ---------- Hàng đợi ----------
  function playNext(id) {
    const t = byId(id); if (!t) return;
    if (!queue.length || qi < 0 || qi >= queue.length) { queue = [id]; qi = 0; play(); return; }
    queue.splice(qi + 1, 0, id); ping(); setMessage(`Sẽ phát “${t.name}” ngay sau bài hiện tại.`, 'success');
  }
  function addEnd(id) {
    const t = byId(id); if (!t) return;
    if (!queue.length || qi < 0 || qi >= queue.length) { queue = [id]; qi = 0; play(); return; }
    queue.push(id); ping(); setMessage(`Đã thêm “${t.name}” vào cuối hàng đợi.`, 'success');
  }
  const qp = () => $('queuePanel');
  function toggleQueue(force) {
    const on = force === undefined ? !qp().classList.contains('open') : force;
    qp().classList.toggle('open', on); qp().setAttribute('aria-hidden', String(!on)); $('queueBtn').classList.toggle('on', on);
    $('queueBtn').setAttribute('aria-expanded', String(on));
    if (on) { qp().style.setProperty('--q-pb', ((document.querySelector('.player') || {}).offsetHeight || 92) + 'px'); renderQueue(); }
  }
  function renderQueue() {
    if (!qp().classList.contains('open')) return;
    const cur = byId(queue[qi]), start = qi >= 0 ? qi + 1 : 0, box = $('qList');
    $('qNow').textContent = cur ? 'Đang phát: ' + cur.name : 'Chưa phát bài nào';
    const upcoming = queue.slice(start);
    $('qCount').textContent = upcoming.length ? `${upcoming.length} bài tiếp theo` : '';
    $('qShuffleNote').classList.toggle('hide', !shuf);
    $('qClear').disabled = !upcoming.length;
    box.textContent = '';
    if (!upcoming.length) {
      const e = document.createElement('div'); e.className = 'q-empty';
      e.textContent = 'Hàng đợi trống. Bấm “⋯” ở một bài hát để chọn “Phát tiếp theo” hoặc “Thêm vào hàng đợi”.'; box.appendChild(e); return;
    }
    upcoming.forEach((id, k) => {
      const idx = start + k, t = byId(id); if (!t) return;
      const row = document.createElement('div'); row.className = 'q-row'; row.tabIndex = 0; row.dataset.idx = String(idx);
      row.innerHTML = '<span class="q-n"></span><div class="q-t"><b></b><small></small></div><div class="q-b"><button class="q-up" aria-label="Đưa lên"></button><button class="q-down" aria-label="Đưa xuống"></button><button class="q-rm" aria-label="Bỏ khỏi hàng đợi"></button></div>';
      row.querySelector('.q-n').textContent = String(k + 1);
      row.querySelector('b').textContent = t.name; row.querySelector('small').textContent = plName(t);
      const up = row.querySelector('.q-up'), down = row.querySelector('.q-down'), rm = row.querySelector('.q-rm');
      up.textContent = '▲'; down.textContent = '▼'; rm.textContent = '✕';
      up.disabled = k === 0; down.disabled = idx >= queue.length - 1;
      const act = fn => e => { e.stopPropagation(); fn(); ping(); };
      up.addEventListener('click', act(() => { [queue[idx - 1], queue[idx]] = [queue[idx], queue[idx - 1]]; }));
      down.addEventListener('click', act(() => { [queue[idx + 1], queue[idx]] = [queue[idx], queue[idx + 1]]; }));
      rm.addEventListener('click', act(() => { queue.splice(idx, 1); }));
      row.addEventListener('click', () => { qi = idx; play(); });
      row.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === row) { qi = idx; play(); } });
      box.appendChild(row);
    });
  }
  $('queueBtn').onclick = () => toggleQueue();
  $('qClose').onclick = () => toggleQueue(false);
  $('qClear').onclick = () => { if (qi >= 0) queue.length = qi + 1; else queue = []; ping(); };
  document.addEventListener('mysound:queue', renderQueue);
  $('shuf').addEventListener('click', () => setTimeout(renderQueue, 0));   // cập nhật ghi chú Ngẫu nhiên
  window.addEventListener('resize', () => { if (qp().classList.contains('open')) qp().style.setProperty('--q-pb', ((document.querySelector('.player') || {}).offsetHeight || 92) + 'px'); });

  // ---------- Menu ⋯ ----------
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function openMenu(anchor, track) {
    closeMenu();
    menu = document.createElement('div'); menu.className = 'row-menu'; menu.setAttribute('role', 'menu');
    [['Phát tiếp theo', () => playNext(track.id)], ['Thêm vào hàng đợi', () => addEnd(track.id)],
     [favs.has(track.id) ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích', () => toggleFav(track.id)]].forEach(([label, fn]) => {
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem'); b.textContent = label;
      b.addEventListener('click', e => { e.stopPropagation(); closeMenu(); fn(); }); menu.appendChild(b);
    });
    document.body.appendChild(menu);
    const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 100)) + 'px';
    menu.querySelector('button').focus();
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  // ---------- Chẩn đoán: thử đọc/ghi thật rồi báo từng bước ----------
  const describe = e => { const x = mk(e); return x.kind === 'other' ? x.message + (x.code ? ' (mã ' + x.code + ')' : '') : hint(x); };
  const line = (label, e) => (e ? '✗ ' : '✓ ') + label + (e ? ': ' + describe(e) : '');
  async function diagnose() {
    if (!currentUserId) return ['Chưa đăng nhập.'];
    const out = [], t = trs[0];
    const r1 = await sb.from('favorites').select('track_id').eq('user_id', currentUserId).limit(1);
    out.push(line('Đọc yêu thích', r1.error)); favErr = mk(r1.error);
    if (!r1.error && t && !favs.has(t.id)) {
      const i = await sb.from('favorites').insert({ user_id: currentUserId, track_id: t.id });
      out.push(line('Ghi yêu thích', i.error));
      if (i.error) favErr = mk(i.error);
      else { const d = await sb.from('favorites').delete().eq('user_id', currentUserId).eq('track_id', t.id); out.push(line('Xóa dòng thử', d.error)); }
    }
    const r2 = await sb.from('play_history').select('track_id').eq('user_id', currentUserId).limit(1);
    out.push(line('Đọc lịch sử nghe', r2.error)); histErr = mk(r2.error);
    if (!r2.error && t) {
      const i = await sb.from('play_history').insert({ user_id: currentUserId, track_id: t.id }).select('id').maybeSingle();
      out.push(line('Ghi lịch sử nghe', i.error));
      if (i.error) histErr = mk(i.error);
      else if (i.data && i.data.id !== undefined) { const d = await sb.from('play_history').delete().eq('id', i.data.id); out.push(line('Xóa dòng thử', d.error)); }
    }
    if (!favErr && !histErr) out.push('Mọi thứ hoạt động bình thường.');
    return out;
  }
  $('diagBtn').onclick = async () => {
    $('diagOut').textContent = 'Đang kiểm tra…';
    $('diagOut').textContent = (await diagnose()).join('\n'); render();
  };

  return {
    favs: () => [...favs.keys()], recent: () => recent.slice(), toggleFav, playNext, addEnd, toggleQueue,
    diagnose, flags: () => ({ favErr, histErr, loadedFor })
  };
})();
