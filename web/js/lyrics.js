// ===== SYNCED LYRICS =====
// Lời bài hát đồng bộ theo au.currentTime. Lưu ở bảng riêng `lyrics` (không đụng playlists/tracks).
// Chỉ gắn nhãn "Karaoke từng từ" khi dữ liệu thật sự có timestamp <mm:ss.xx> cho từng từ.
window.Lyrics = (() => {
  const panel = $('lyricsPanel'), scroller = $('lyScroll'), box = $('lyLines');
  const mem = new Map();
  let cur = { id: null, track: null, data: null, source: '', content: '', msg: 'Hãy phát một bài hát để xem lời.' };
  let els = [], idx = -1, raf = 0, holdUntil = 0, jump = true, dbMissing = false, ver = 0;
  const isOpen = () => panel.classList.contains('open');
  const noTable = e => e && ['PGRST205', '42P01'].includes(e.code);
  const note = t => { $('lyNote').textContent = t || ''; };
  const noteDb = () => note('Chưa có bảng “lyrics” trong Supabase nên lời chỉ giữ tạm trong phiên này. Hãy chạy đoạn SQL đã hướng dẫn để lưu lâu dài.');

  // ---------- Parser: LRC, Enhanced LRC, lời thường ----------
  function parse(raw) {
    raw = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const TS = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const WS = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>([^<]*)/g;
    const ms = (m, s, f) => (+m * 60 + +s) * 1000 + (f ? Math.round(+('0.' + f) * 1000) : 0);
    let offset = 0; const timed = [], plain = [];
    for (const ln of raw.split('\n')) {
      const om = ln.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);
      if (om) { offset = +om[1]; continue; }
      if (/^\s*\[[a-z]+:[^\]]*\]\s*$/i.test(ln)) continue;          // [ar:] [ti:] [al:] [by:] [length:]
      const stamps = [...ln.matchAll(TS)];
      const rest = ln.replace(TS, '');
      if (!stamps.length) { plain.push(rest.replace(/<[^>]*>/g, '').trim()); continue; }
      const ws = [...rest.matchAll(WS)].map(m => ({ t: ms(m[1], m[2], m[3]), s: m[4] }));
      const text = rest.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim();
      const useWords = stamps.length === 1 && ws.length >= 2;      // từng từ chỉ khi có >= 2 mốc từ thật
      stamps.forEach(m => timed.push({ t: ms(m[1], m[2], m[3]), text, words: useWords ? ws.map(w => ({ ...w })) : null }));
    }
    if (!timed.length) {
      const lines = []; plain.forEach(t => { if (t || (lines.length && lines[lines.length - 1].text)) lines.push({ t: 0, text: t }); });
      while (lines.length && !lines[lines.length - 1].text) lines.pop();
      return { type: 'plain', lines, offset: 0 };
    }
    timed.sort((a, b) => a.t - b.t);
    timed.forEach((l, i) => {
      if (!l.words) return;
      const end = i + 1 < timed.length ? timed[i + 1].t : l.t + 4000;
      l.words.forEach((w, k) => { w.e = k + 1 < l.words.length ? l.words[k + 1].t : Math.max(end, w.t + 300); });
    });
    return { type: 'sync', lines: timed, offset };
  }

  // ---------- Hiển thị ----------
  function badge() {
    const d = cur.data; let t = '';
    if (d) {
      if (d.type === 'plain') t = 'Lời thường · chưa đồng bộ';
      else {
        const ne = d.lines.filter(l => l.text), k = ne.filter(l => l.words).length;
        t = k === 0 ? 'Đồng bộ theo dòng · tô màu ước lượng' : k === ne.length ? 'Karaoke từng từ' : 'Từng từ một phần · còn lại theo dòng';
      }
      if (cur.source) t += ' · ' + cur.source;
    }
    $('lyBadge').textContent = t; $('lyBadge').classList.toggle('hide', !t);
    const off = $('lyOff'), synced = d && d.type === 'sync';
    off.textContent = synced ? 'Lệch ' + (d.offset >= 0 ? '+' : '') + (d.offset / 1000).toFixed(1) + 's' : '';
    off.classList.toggle('hide', !synced);
    ['lyEarly', 'lyLate'].forEach(id => { $(id).disabled = !synced; });
  }
  function render() {
    box.textContent = ''; els = []; idx = -1; jump = true;
    const d = cur.data;
    scroller.classList.toggle('plain', !!d && d.type === 'plain');
    if (!d) { const m = document.createElement('div'); m.className = 'ly-msg'; m.textContent = cur.msg; box.appendChild(m); badge(); return; }
    d.lines.forEach((l, i) => {
      const e = document.createElement('div'); e.className = 'ly-line';
      if (l.words) { e.classList.add('kar'); l.words.forEach(w => { const s = document.createElement('span'); s.className = 'ly-w'; s.textContent = w.s; w.el = s; e.appendChild(s); }); }
      else if (d.type === 'sync' && l.text) {   // chỉ có mốc theo dòng: tô màu ƯỚC LƯỢNG trong dòng, không phải từng từ thật
        e.classList.add('kar'); const s = document.createElement('span'); s.className = 'ly-w'; s.textContent = l.text; l.sw = s; e.appendChild(s);
      } else e.textContent = l.text || (d.type === 'plain' ? '' : '♪');
      if (d.type === 'sync') e.onclick = () => seekTo(i);
      els.push(e); box.appendChild(e);
    });
    badge(); kick();
  }
  const setMsg = t => { cur.msg = t; if (!cur.data) render(); };
  const say = t => { if (cur.data) note(t); else setMsg(t); };

  // ---------- Đồng bộ theo currentTime ----------
  const live = () => isOpen() && cur.data && cur.data.type === 'sync' && au.dataset.tid === cur.id;
  function find(t) { const L = cur.data.lines; let lo = 0, hi = L.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  function scrollTo(i) {
    if (i < 0) { scroller.scrollTo({ top: 0, behavior: jump ? 'auto' : 'smooth' }); return; }
    if (!jump && Date.now() < holdUntil) return;
    const e = els[i];
    scroller.scrollTo({ top: Math.max(0, e.offsetTop - (scroller.clientHeight - e.offsetHeight) / 2), behavior: jump ? 'auto' : 'smooth' });
  }
  function setActive(i) {
    els.forEach((e, k) => { e.classList.toggle('on', k === i); e.classList.toggle('past', k < i); });
    idx = i; scrollTo(i); jump = false;
  }
  function tick() {
    raf = 0;
    if (!live()) return;
    const t = au.currentTime * 1000 + cur.data.offset, i = find(t);
    if (i !== idx) setActive(i);
    const w = i >= 0 && cur.data.lines[i].words;
    if (w) w.forEach(x => { const p = Math.min(1, Math.max(0, (t - x.t) / Math.max(1, x.e - x.t))); x.el.style.setProperty('--p', (p * 100).toFixed(1) + '%'); });
    const L = i >= 0 && cur.data.lines[i];
    if (L && L.sw) {   // ước lượng thời lượng hát: theo số ký tự, không vượt quá khoảng cách tới dòng kế
      const nx = cur.data.lines[i + 1], gap = nx ? nx.t - L.t : 4000;
      const dur = Math.max(300, Math.min(gap * 0.95, Math.max(1200, L.text.length * 85)));
      L.sw.style.setProperty('--p', (Math.min(1, Math.max(0, (t - L.t) / dur)) * 100).toFixed(1) + '%');
    }
    if (!au.paused) raf = requestAnimationFrame(tick);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  function seekTo(i) {
    if (au.dataset.tid !== cur.id) return;
    au.currentTime = Math.max(0, (cur.data.lines[i].t - cur.data.offset) / 1000); jump = true; holdUntil = 0; kick();
  }
  function syncUi() {
    if (!isOpen()) return;
    $('lyPP').textContent = au.paused ? '▶' : 'Ⅱ';
    $('lyCur').textContent = fmt(au.currentTime); $('lyDur').textContent = fmt(au.duration);
    if (Number.isFinite(au.duration) && au.duration > 0) $('lySeek').value = String(au.currentTime / au.duration * 1000);
  }
  ['play', 'playing', 'pause', 'seeked', 'timeupdate', 'loadedmetadata', 'emptied'].forEach(ev => au.addEventListener(ev, () => {
    if (ev === 'seeked' || ev === 'emptied') jump = true;
    kick(); syncUi();
  }));
  au.addEventListener('seeking', () => { jump = true; holdUntil = 0; });
  ['wheel', 'touchmove'].forEach(ev => scroller.addEventListener(ev, () => { holdUntil = Date.now() + 3500; }, { passive: true }));

  // ---------- Nguồn lời ----------
  const whenDuration = tr => new Promise(res => {
    const ok = () => au.dataset.tid === tr.id && Number.isFinite(au.duration) && au.duration > 0;
    if (ok()) return res(au.duration);
    const done = () => { au.removeEventListener('loadedmetadata', h); clearTimeout(t); res(ok() ? au.duration : 0); };
    const h = () => { if (ok()) done(); }, t = setTimeout(done, 6000);
    au.addEventListener('loadedmetadata', h);
  });
  async function fetchLrclib(tr) {
    const dur = await whenDuration(tr);
    if (!dur) return null;                                   // không có độ dài thật thì không xác minh được bản khớp
    const pl = pls.find(p => p.id === tr.playlist_id)?.name;
    const artist = pl && pl !== SMART_UNCLASSIFIED ? pl : '';
    const get = async p => { const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(p)); return r.ok ? r.json() : []; };
    let arr = await get(artist ? { track_name: tr.name, artist_name: artist } : { track_name: tr.name });
    if (!arr.length) arr = await get({ q: (artist + ' ' + tr.name).trim() });
    const good = arr.filter(c => (c.syncedLyrics || c.plainLyrics) && Math.abs((c.duration || 0) - dur) <= 3)
      .sort((a, b) => (!!b.syncedLyrics - !!a.syncedLyrics) || Math.abs(a.duration - dur) - Math.abs(b.duration - dur));
    const c = good[0];
    if (!c) return null;
    return c.syncedLyrics ? { content: c.syncedLyrics, source: 'LRCLIB' } : { content: c.plainLyrics, source: 'LRCLIB (lời thường)' };
  }
  async function getSaved(id) {
    if (mem.has(id)) return mem.get(id);
    if (dbMissing) return null;
    const { data, error } = await sb.from('lyrics').select('content,source').eq('track_id', id).maybeSingle();
    if (error) { if (noTable(error)) { dbMissing = true; noteDb(); return null; } throw error; }
    if (data) mem.set(id, data);
    return data;
  }
  async function apply(id, content, source, save) {
    const d = parse(content);
    if (!d.lines.length) { say('Không đọc được nội dung lời (file trống hoặc sai định dạng).'); return false; }
    mem.set(id, { content, source });
    if (cur.id === id) { cur.data = d; cur.source = source; cur.content = content; render(); }
    if (save && owner && !dbMissing) {
      const { error } = await sb.from('lyrics').upsert({ track_id: id, content, source, updated_at: new Date().toISOString() });
      if (error) { if (noTable(error)) { dbMissing = true; noteDb(); } else note(/permission denied/i.test(error.message || '') ? 'Bảng lyrics chưa được cấp quyền (permission denied). Hãy chạy lại file lyrics.sql mới, trong đó có lệnh GRANT.' : 'Không lưu được lời: ' + error.message); }
    }
    return true;
  }
  async function ensure(fresh) {
    const tr = cur.track; if (!tr) return;
    const my = ++ver, alive = () => my === ver && cur.id === tr.id;
    try {
      if (!fresh) {
        if (cur.data) return;
        setMsg('Đang tải lời bài hát…');
        const saved = await getSaved(tr.id); if (!alive()) return;
        if (saved) { await apply(tr.id, saved.content, saved.source, false); return; }
      }
      say('Đang tìm lời có timestamp…');
      const found = await fetchLrclib(tr); if (!alive()) return;
      if (found) { note(''); await apply(tr.id, found.content, found.source, true); }
      else say('Chưa tìm thấy bản lời khớp với bài này (đã đối chiếu độ dài bài). Bạn có thể tải file .lrc hoặc dán lời.');
    } catch (e) { if (alive()) say(/permission denied/i.test(e.message || '') ? 'Bảng lyrics chưa được cấp quyền truy cập (permission denied). Hãy chạy lại file lyrics.sql mới, trong đó có lệnh GRANT.' : 'Không tải được lời: ' + (e.message || e)); }
  }

  // ---------- API cho player ----------
  function setTrack(track) {
    if (cur.id === track.id && cur.data) return;               // phát lại đúng bài: giữ nguyên
    ver++; note('');
    cur = { id: track.id, track, data: null, source: '', content: '', msg: 'Chưa có lời. Bấm “Tìm lời tự động”.' };
    $('lyTitle').textContent = track.name;
    render();                                                  // xoá ngay lời của bài trước
    if (isOpen()) ensure(false);
  }
  function clear() { ver++; cur = { id: null, track: null, data: null, source: '', content: '', msg: 'Hãy phát một bài hát để xem lời.' }; render(); toggle(false); }
  function fit() { panel.style.setProperty('--ly-pb', (document.querySelector('.player')?.offsetHeight || 92) + 'px'); }
  function toggle(force) {
    const on = force ?? !isOpen();
    if (on && !cur.track) { setMessage('Hãy phát một bài hát trước khi mở lời.'); return; }   // tránh panel trống che danh sách nhạc
    panel.classList.toggle('open', on); panel.setAttribute('aria-hidden', String(!on));
    $('lyricsBtn').classList.toggle('on', on);
    if (!on) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); panel.classList.remove('full'); return; }
    fit(); jump = true; idx = -1; syncUi();
    if (cur.track && !cur.data) ensure(false); else kick();
  }

  // ---------- Nút bấm ----------
  $('lyricsBtn').onclick = () => toggle();
  $('lyClose').onclick = () => toggle(false);
  $('lyFull').onclick = () => {
    if (panel.classList.toggle('full')) { jump = true; panel.requestFullscreen?.().catch(() => {}); }
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) panel.classList.remove('full'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && panel.classList.contains('full') && !document.fullscreenElement) panel.classList.remove('full'); });
  window.addEventListener('resize', fit);
  $('lyFind').onclick = () => ensure(true);
  $('lyUpload').onclick = () => { if (cur.id) $('lyFile').click(); };
  $('lyFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !cur.id) return;
    await apply(cur.id, await f.text(), 'File ' + f.name, true);
  };
  $('lyPaste').onclick = () => { if (!cur.id) return; $('lyText').value = cur.content || ''; $('lyEditor').classList.remove('hide'); $('lyText').focus(); };
  $('lyCancel').onclick = () => $('lyEditor').classList.add('hide');
  $('lySave').onclick = async () => { if (await apply(cur.id, $('lyText').value, 'Nhập tay', true)) $('lyEditor').classList.add('hide'); };
  $('lyDel').onclick = async () => {
    if (!cur.id || !confirm('Xoá lời đã lưu của bài này?')) return;
    const id = cur.id; mem.delete(id);
    if (!dbMissing) { const { error } = await sb.from('lyrics').delete().eq('track_id', id); if (error && !noTable(error)) { note('Không xoá được: ' + error.message); return; } }
    if (cur.id === id) { cur.data = null; cur.source = ''; cur.content = ''; cur.msg = 'Đã xoá lời. Bấm “Tìm lời tự động” hoặc tải file .lrc.'; note(''); render(); }
  };
  const nudge = delta => {
    if (!cur.data || cur.data.type !== 'sync') return;
    const c = (cur.content || '').replace(/^\s*\[offset:[^\]]*\]\s*\n?/im, '');
    apply(cur.id, '[offset:' + (cur.data.offset + delta) + ']\n' + c, cur.source, true);
  };
  $('lyEarly').onclick = () => nudge(500);    // offset dương: lời hiện sớm hơn
  $('lyLate').onclick = () => nudge(-500);
  $('lyPrev').onclick = () => $('prev').click();
  $('lyNext').onclick = () => $('next').click();
  $('lyPP').onclick = () => $('pp').click();
  $('lySeek').oninput = e => { if (Number.isFinite(au.duration) && au.duration > 0) au.currentTime = Number(e.target.value) / 1000 * au.duration; };

  render();
  return { setTrack, clear, parse, state: () => ({ id: cur.id, idx, type: cur.data?.type || null, lines: cur.data?.lines.length || 0, source: cur.source }) };
})();
