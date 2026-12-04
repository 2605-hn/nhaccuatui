// ====== SUPABASE CONFIGURATION ======
const SB_URL = 'https://litpasavrzqiuhqbvhms.supabase.co';
const SB_KEY = 'sb_publishable_baQ2c_WnW-L26sZO_OoZBg_HtmRrYhv';
const OWNER = 'huunghiaz2605@gmail.com';
// ===================================

const $ = id => document.getElementById(id);
const au = $('au');
const sb = supabase.createClient(SB_URL, SB_KEY);
let pls = [], trs = [], view = null, queue = [], qi = -1;
let shuf = false, rep = false, owner = false, currentUserId = null;
let searchQuery = '', sortMode = 'position', loading = false;
let viewMode = 'all'; // 'all' | 'playlist' | 'daily'
let dailyMixCacheKey = '', dailyMixCache = [], dailyFallbackNonce = 0;
let smartImportItems = [], smartImportBusy = false, smartImportScanning = false, smartImportFinished = false;

const fmt = seconds => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  seconds = Math.floor(seconds);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
const mine = () => trs.filter(track => track.playlist_id === view);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const setMessage = (message = '', type = '') => {
  const el = $('msg');
  el.textContent = message;
  el.className = type;
};
const initials = email => (email || 'M').trim().slice(0,1).toUpperCase();

function setAuthenticated(session) {
  if (!session?.user) {
    currentUserId = null;
    owner = false;
    $('auth').classList.remove('hide');
    $('app').classList.add('hide');
    au.pause();
    au.removeAttribute('src');
    au.load();
    window.Lyrics?.clear();
    ambientPet.stop();
    return;
  }

  const user = session.user;
  const isNewUser = currentUserId !== user.id;
  currentUserId = user.id;
  owner = (user.email || '').toLowerCase() === OWNER.toLowerCase();
  $('who').textContent = user.email || 'Tài khoản';
  $('userAvatar').textContent = initials(user.email);
  $('roleLabel').textContent = owner ? 'Chủ thư viện' : 'Người nghe';
  document.querySelectorAll('.own').forEach(el => el.classList.toggle('hide', !owner));
  $('auth').classList.add('hide');
  $('app').classList.remove('hide');
  ambientPet.startSoon();
  if (isNewUser) load();
}


$('go').onclick = async () => {
  const email = $('em').value.trim();
  const password = $('pw').value;
  $('err').textContent = '';
  if (!email || !password) {
    $('err').textContent = 'Vui lòng nhập email và mật khẩu.';
    return;
  }
  const button = $('go');
  button.disabled = true;
  button.textContent = 'Đang đăng nhập...';
  try {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) $('err').textContent = error.message || 'Không thể đăng nhập. Vui lòng thử lại.';
  } catch (error) {
    $('err').textContent = error.message || 'Có lỗi kết nối. Vui lòng thử lại.';
  } finally {
    button.disabled = false;
    button.innerHTML = 'Đăng nhập <span aria-hidden="true">→</span>';
  }
};
$('pw').onkeydown = event => { if (event.key === 'Enter') $('go').click(); };
$('em').onkeydown = event => { if (event.key === 'Enter') $('pw').focus(); };
$('out').onclick = async () => {
  const { error } = await sb.auth.signOut();
  if (error) alert('Không thể đăng xuất: ' + error.message);
};

async function load() {
  if (loading) return;
  loading = true;
  setMessage('Đang tải thư viện nhạc...');
  try {
    const [playlistsResult, tracksResult] = await Promise.all([
      sb.from('playlists').select('*').order('created_at'),
      sb.from('tracks').select('*').order('position').order('created_at')
    ]);

    if (playlistsResult.error || tracksResult.error) {
      console.error('PLAYLISTS ERROR:', playlistsResult.error);
      console.error('TRACKS ERROR:', tracksResult.error);
      const describe = (name, error) => error ? `${name}: ${error.message} (${error.code || 'n/a'})` : `${name}: OK`;
      setMessage('Lỗi tải dữ liệu — ' + describe('playlists', playlistsResult.error) + ' | ' + describe('tracks', tracksResult.error), 'error');
      return;
    }

    pls = Array.isArray(playlistsResult.data) ? playlistsResult.data : [];
    trs = Array.isArray(tracksResult.data) ? tracksResult.data : [];
    if (!pls.some(playlist => playlist.id === view)) view = pls[0]?.id ?? null;
    queue = queue.filter(id => trs.some(track => track.id === id));
    if (qi >= queue.length) qi = queue.length - 1;
    render();
    setMessage('');
  } catch (error) {
    console.error('LOAD ERROR:', error);
    setMessage('Không thể tải thư viện: ' + (error.message || 'Lỗi không xác định'), 'error');
  } finally {
    loading = false;
  }
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dailyNonceKey() {
  return `mysound-daily-mix:${currentUserId || 'guest'}:${localDateKey()}`;
}

function getDailyNonce() {
  try { return Number(localStorage.getItem(dailyNonceKey()) || 0) || 0; }
  catch (_) { return dailyFallbackNonce; }
}

function seededShuffle(items, seedText) {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619) >>> 0;
  }
  const random = () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function getDailyTracks() {
  const stableTracks = [...trs].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const signature = stableTracks.map(track => track.id).join('|');
  const key = `${localDateKey()}|${currentUserId || 'guest'}|${getDailyNonce()}|${signature}`;
  if (key !== dailyMixCacheKey) {
    dailyMixCacheKey = key;
    const mixed = seededShuffle(stableTracks, key);
    dailyMixCache = mixed.slice(0, Math.min(12, mixed.length));
  }
  return dailyMixCache;
}

function rerollDailyMix() {
  const key = dailyNonceKey();
  const next = getDailyNonce() + 1;
  try { localStorage.setItem(key, String(next)); }
  catch (_) { dailyFallbackNonce = next; /* Keep reroll usable if storage is unavailable. */ }
  dailyMixCacheKey = '';
  render();
}

function getVisibleTracks() {
  let tracks;
  if (searchQuery) {
    tracks = trs.filter(track => {
      const playlistName = pls.find(p => p.id === track.playlist_id)?.name || '';
      return `${track.name || ''} ${playlistName}`.toLocaleLowerCase('vi').includes(searchQuery);
    });
  } else if (viewMode === 'playlist') {
    tracks = mine();
  } else if (viewMode === 'daily') {
    tracks = getDailyTracks();
  } else {
    tracks = trs;
  }

  // Keep the daily recommendations in their seeded random order; normal
  // sorting remains available in all-tracks, playlist, and search views.
  if (viewMode !== 'daily' || searchQuery) {
    if (sortMode === 'name') tracks = [...tracks].sort((a,b) => (a.name || '').localeCompare(b.name || '', 'vi'));
    else if (sortMode === 'newest') tracks = [...tracks].sort((a,b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    else tracks = [...tracks].sort((a,b) => (a.position ?? 0) - (b.position ?? 0) || new Date(a.created_at || 0) - new Date(b.created_at || 0));
  }
  return tracks;
}
function waveformMarkup(name, count = 43) {
  let seed = 0;
  for (let i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) >>> 0;
  let bars = '';
  for (let i = 0; i < count; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const height = 5 + (seed % 19);
    bars += `<i style="--bar:${height}px"></i>`;
  }
  return `<div class="track-wave" aria-hidden="true">${bars}</div>`;
}

function render() {
  const chips = $('chips');
  chips.innerHTML = '';
  pls.forEach(playlist => {
    const button = document.createElement('button');
    button.className = 'side-playlist' + (viewMode === 'playlist' && playlist.id === view ? ' active' : '');
    button.innerHTML = `<span class="mini-dot"></span><span>${escapeHtml(playlist.name)}</span>`;
    button.title = playlist.name;
    button.onclick = () => {
      view = playlist.id;
      viewMode = 'playlist';
      render();
      setMessage('');
    };
    chips.appendChild(button);
  });

  const activePlaylist = viewMode === 'playlist' ? pls.find(playlist => playlist.id === view) : null;
  const isDailyPage = viewMode === 'daily' && !searchQuery;
  const dailyTracks = isDailyPage ? getDailyTracks() : [];
  const visibleTracks = getVisibleTracks();

  $('navLibrary').classList.toggle('active', viewMode === 'all');
  $('navDailyMix').classList.toggle('active', viewMode === 'daily');
  $('dailyMixPanel').classList.toggle('hide', !isDailyPage);
  $('dailyMixCaption').textContent = trs.length
    ? `Từ ${trs.length} bài hát trong thư viện, MY SOUND chọn ngẫu nhiên tối đa 12 bài cho hôm nay. Gợi ý tự đổi sang ngày mới.`
    : 'Thêm nhạc vào thư viện để MY SOUND chọn vài giai điệu cho hôm nay.';
  $('dailyMixDate').textContent = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  $('dailyMixCount').textContent = `${dailyTracks.length} bài gợi ý`;
  $('dailyPlayBtn').disabled = !dailyTracks.length;
  $('dailyShuffleAllBtn').disabled = !trs.length;
  $('dailyRerollBtn').disabled = !trs.length;

  if (searchQuery) $('plName').textContent = 'Kết quả tìm kiếm';
  else if (viewMode === 'daily') $('plName').textContent = 'Gợi ý hôm nay';
  else if (viewMode === 'all') $('plName').textContent = 'Tất cả bài hát';
  else $('plName').textContent = activePlaylist?.name || (owner ? 'Tạo playlist đầu tiên' : 'Thư viện nhạc');

  if (searchQuery) $('libraryCaption').textContent = `Tìm thấy ${visibleTracks.length} bài hát trong toàn bộ thư viện.`;
  else if (viewMode === 'daily') $('libraryCaption').textContent = `${visibleTracks.length} bài được chọn ngẫu nhiên từ toàn bộ thư viện hôm nay.`;
  else if (viewMode === 'all') $('libraryCaption').textContent = `Toàn bộ ${visibleTracks.length} bài hát trong thư viện của bạn.`;
  else $('libraryCaption').textContent = `${visibleTracks.length} bài hát trong playlist này.`;

  $('totalTracks').textContent = trs.length;
  $('totalPlaylists').textContent = pls.length;
  $('currentTrackCount').textContent = searchQuery ? visibleTracks.length : (viewMode === 'daily' ? dailyTracks.length : viewMode === 'all' ? trs.length : mine().length);
  $('currentTrackLabel').textContent = searchQuery ? 'Kết quả tìm kiếm' : viewMode === 'daily' ? 'Gợi ý hôm nay' : viewMode === 'all' ? 'Tổng số bài hát' : 'Bài hát trong playlist này';
  $('tabSearch').style.display = searchQuery ? 'inline-flex' : 'none';
  $('tabAll').classList.toggle('active', !searchQuery);
  $('tabSearch').classList.toggle('active', !!searchQuery);
  $('delPl').disabled = !owner || !activePlaylist || !!searchQuery;
  $('delPl').style.opacity = $('delPl').disabled ? '.45' : '1';

  const list = $('list');
  list.innerHTML = '';
  if (!visibleTracks.length) {
    const isSearching = !!searchQuery;
    let heading = 'Playlist này đang trống';
    let detail = owner ? 'Thêm những bài hát yêu thích từ máy tính để bắt đầu bộ sưu tập của bạn.' : 'Playlist này chưa có bài hát nào.';
    if (isSearching) {
      heading = 'Không tìm thấy bài hát';
      detail = 'Thử một từ khóa khác để tìm trong toàn bộ thư viện nhạc.';
    } else if (viewMode === 'all') {
      heading = 'Thư viện của bạn đang trống';
      detail = owner ? 'Thêm nhạc hoặc dùng Nhập nhạc thông minh để đưa nhiều MP3 vào cùng lúc.' : 'Thư viện này chưa có bài hát nào.';
    } else if (viewMode === 'daily') {
      heading = 'Chưa có nhạc để gợi ý';
      detail = 'Khi thư viện có bài hát, MY SOUND sẽ chọn ngẫu nhiên vài bài cho bạn mỗi ngày.';
    }
    list.innerHTML = `<div class="empty-state"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div><h3>${heading}</h3><p>${detail}</p>${owner && !isSearching && viewMode !== 'daily' ? '<button class="btn btn-primary" onclick="document.getElementById(\'addBtn\').click()">↑ Thêm bài hát</button>' : ''}</div>`;
    return;
  }

  visibleTracks.forEach((track, index) => {
    const row = document.createElement('div');
    const isCurrent = track.id === queue[qi] && !au.paused;
    row.className = 'row' + (track.id === queue[qi] ? ' cur' : '');
    const playlistName = pls.find(playlist => playlist.id === track.playlist_id)?.name || 'Playlist';
    row.innerHTML = `
      <div class="track-index"><span>${isCurrent ? '♫' : String(index + 1).padStart(2, '0')}</span></div>
      <div class="track-cell">
        <div class="track-text"><div class="track-name" title="${escapeHtml(track.name)}">${escapeHtml(track.name)}</div></div>
      </div>
      ${waveformMarkup(track.name)}
      <div class="track-playlist">${escapeHtml(playlistName)}</div>
      <div class="track-actions">
        <button class="icon-btn row-play" title="Phát bài này" aria-label="Phát bài này"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.8c0-.8.9-1.3 1.6-.9l9.2 5.2c.7.4.7 1.4 0 1.8l-9.2 5.2c-.7.4-1.6-.1-1.6-.9z"/></svg></button>
        ${owner ? '<button class="icon-btn delete-track" title="Xóa bài hát" aria-label="Xóa bài hát"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>' : ''}
      </div>`;

    const startTrack = () => {
      queue = visibleTracks.map(item => item.id);
      qi = index;
      play();
    };
    row.addEventListener('click', startTrack);
    const deleteButton = row.querySelector('.delete-track');
    if (deleteButton) deleteButton.addEventListener('click', event => {
      event.stopPropagation();
      deleteTrack(track);
    });
    list.appendChild(row);
  });
}
async function deleteTrack(track) {
  if (!owner || !track) return;
  if (!confirm(`Xóa bài hát “${track.name}” khỏi thư viện?`)) return;
  setMessage('Đang xóa bài hát...');

  const { error: storageError } = await sb.storage.from('music').remove([track.path]);
  if (storageError) {
    console.error('DELETE STORAGE ERROR:', storageError);
    setMessage('Không xóa được file nhạc: ' + storageError.message, 'error');
    return;
  }

  const { error } = await sb.from('tracks').delete().eq('id', track.id);
  if (error) {
    console.error('DELETE TRACK ERROR:', error);
    setMessage('File đã được xóa nhưng không xóa được thông tin bài hát: ' + error.message, 'error');
    return;
  }

  const queueIndex = queue.indexOf(track.id);
  if (queueIndex !== -1) {
    queue.splice(queueIndex, 1);
    if (queueIndex < qi) qi--;
    else if (queueIndex === qi) {
      au.pause();
      au.removeAttribute('src');
      au.load();
      qi = Math.min(qi, queue.length - 1);
      $('now').textContent = 'Chưa phát bài nào';
      $('nowSub').textContent = 'Chọn một bài hát để bắt đầu';
      // Giữ ảnh đại diện player cố định khi dừng hoặc xóa bài.
      $('cur').textContent = '0:00';
      $('dur').textContent = '0:00';
      $('seek').value = '0';
    }
  }

  await load();
  setMessage('Đã xóa bài hát.', 'success');
}

async function newPl() {
  if (!owner) return;
  const name = prompt('Tên playlist mới:');
  if (!name || !name.trim()) return;
  setMessage('Đang tạo playlist...');
  const { data, error } = await sb.from('playlists').insert({ name: name.trim() }).select().single();
  if (error) {
    console.error('CREATE PLAYLIST ERROR:', error);
    setMessage('Không tạo được playlist: ' + error.message, 'error');
    alert('Không tạo được playlist: ' + error.message);
    return;
  }
  view = data.id;
  viewMode = 'playlist';
  await load();
  setMessage('Đã tạo playlist mới.', 'success');
}
$('newPlSide').onclick = newPl;
$('newPlBtn').onclick = newPl;

$('delPl').onclick = async () => {
  const playlist = pls.find(item => item.id === view);
  if (!owner || !playlist || searchQuery) return;
  if (!confirm(`Xóa playlist “${playlist.name}” và toàn bộ bài hát trong đó?`)) return;
  const paths = mine().map(track => track.path).filter(Boolean);
  setMessage('Đang xóa playlist...');
  if (paths.length) {
    const { error: storageError } = await sb.storage.from('music').remove(paths);
    if (storageError) {
      setMessage('Không xóa được file nhạc trong Storage: ' + storageError.message, 'error');
      return;
    }
  }
  const { error } = await sb.from('playlists').delete().eq('id', playlist.id);
  if (error) {
    setMessage('Không xóa được playlist: ' + error.message, 'error');
    return;
  }
  view = null;
  viewMode = 'all';
  queue = queue.filter(id => !trs.some(track => track.playlist_id === playlist.id && track.id === id));
  qi = Math.min(qi, queue.length - 1);
  await load();
  setMessage('Đã xóa playlist.', 'success');
};

$('addBtn').onclick = () => {
  if (!owner) return;
  if (!view) return newPl();
  $('file').click();
};

$('file').onchange = async event => {
  const files = [...event.target.files];
  if (!files.length || !view || !owner) return;
  let position = mine().length;
  let uploaded = 0;
  let failed = 0;

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    setMessage(`Đang tải lên ${index + 1}/${files.length}: ${file.name}`);
    const extension = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    const uniqueId = (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const path = `${uniqueId}.${extension}`;

    try {
      const { error: uploadError } = await sb.storage.from('music').upload(path, file, { contentType: file.type || 'audio/mpeg', upsert: false });
      if (uploadError) {
        failed++;
        console.error('UPLOAD ERROR:', uploadError);
        alert(`Lỗi tải “${file.name}”: ${uploadError.message}`);
        continue;
      }

      const { error: insertError } = await sb.from('tracks').insert({
        playlist_id: view,
        name: file.name.replace(/\.[^.]+$/, ''),
        path,
        position: position++
      });
      if (insertError) {
        await sb.storage.from('music').remove([path]);
        failed++;
        console.error('INSERT TRACK ERROR:', insertError);
        alert(`Lỗi lưu thông tin “${file.name}”: ${insertError.message}`);
        continue;
      }
      uploaded++;
    } catch (error) {
      failed++;
      console.error('UPLOAD UNEXPECTED ERROR:', error);
      alert(`Có lỗi khi tải “${file.name}”: ${error.message || 'Lỗi không xác định'}`);
    }
  }

  event.target.value = '';
  await load();
  if (uploaded && !failed) setMessage(`Đã thêm ${uploaded} bài hát vào playlist.`, 'success');
  else if (uploaded || failed) setMessage(`Hoàn tất: ${uploaded} thành công, ${failed} thất bại.`, failed ? 'error' : 'success');
  else setMessage('Chưa có bài hát nào được tải lên.', 'error');
};

// ===== SMART IMPORT: MP3 ID3 metadata -> artist playlists =====
const SMART_UNCLASSIFIED = 'Chưa phân loại';
const smartEl = id => $('smartImport' + id);

function normalizePlaylistName(name) {
  return String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function readBE32(bytes, offset) {
  return (((bytes[offset] || 0) << 24) >>> 0) +
    ((bytes[offset + 1] || 0) << 16) +
    ((bytes[offset + 2] || 0) << 8) +
    (bytes[offset + 3] || 0);
}

function readSynchsafe32(bytes, offset) {
  return ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f);
}

function decodeID3Text(frameBytes) {
  if (!frameBytes || frameBytes.length < 2) return '';
  const encoding = frameBytes[0];
  const payload = frameBytes.subarray(1);
  try {
    let text = '';
    if (encoding === 0) {
      text = new TextDecoder('windows-1252').decode(payload);
    } else if (encoding === 1) {
      if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
        text = new TextDecoder('utf-16le').decode(payload.subarray(2));
      } else if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
        text = new TextDecoder('utf-16be').decode(payload.subarray(2));
      } else {
        text = new TextDecoder('utf-16le').decode(payload);
      }
    } else if (encoding === 2) {
      text = new TextDecoder('utf-16be').decode(payload);
    } else if (encoding === 3) {
      text = new TextDecoder('utf-8').decode(payload);
    } else {
      text = new TextDecoder('utf-8').decode(payload);
    }
    return text.replace(/^\uFEFF/, '').replace(/\u0000+/g, ' / ').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\s+/g, ' ').trim();
  } catch (error) {
    console.warn('Không giải mã được ID3 text frame:', error);
    return '';
  }
}

function decodeID3UserTextFrame(frameBytes) {
  if (!frameBytes || frameBytes.length < 3) return null;
  const encoding = frameBytes[0];
  const payload = frameBytes.subarray(1);
  const wide = encoding === 1 || encoding === 2;
  const stride = wide ? 2 : 1;
  let split = -1;
  for (let i = 0; i + stride <= payload.length; i += stride) {
    if (payload[i] === 0 && (!wide || payload[i + 1] === 0)) {
      split = i;
      break;
    }
  }
  if (split < 0) return null;
  const decodePart = part => {
    const data = new Uint8Array(part.length + 1);
    data[0] = encoding;
    data.set(part, 1);
    return decodeID3Text(data);
  };
  return {
    description: decodePart(payload.subarray(0, split)).trim().toLocaleUpperCase('en'),
    value: decodePart(payload.subarray(split + stride)).trim()
  };
}

function parseID3v2(bytes) {
  const result = { title: '', artist: '', albumArtist: '', customArtist: '', album: '', genre: '', artistSource: '' };
  if (!bytes || bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return result;
  const version = bytes[3];
  if (version < 2 || version > 4) return result;
  const tagSize = readSynchsafe32(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);
  let offset = 10;
  const frameHeaderSize = version === 2 ? 6 : 10;
  const idLength = version === 2 ? 3 : 4;

  // Skip the optional extended header when present.
  if (version >= 3 && (bytes[5] & 0x40) && offset + 4 <= tagEnd) {
    const extSize = version === 4 ? readSynchsafe32(bytes, offset) : readBE32(bytes, offset);
    offset += version === 4 ? Math.max(4, extSize) : 4 + extSize;
  }

  // TPE1/TP1 is the primary artist. Some encoders store the artist only in
  // TPE2/TP2 (Album Artist / Band); TXXX/TXX may also carry an ARTIST field.
  const frameMap = version === 2
    ? { TT2: 'title', TP1: 'artist', TP2: 'albumArtist', TAL: 'album', TCO: 'genre', TXX: 'userText' }
    : { TIT2: 'title', TPE1: 'artist', TPE2: 'albumArtist', TALB: 'album', TCON: 'genre', TXXX: 'userText' };

  while (offset + frameHeaderSize <= tagEnd) {
    const idBytes = bytes.subarray(offset, offset + idLength);
    const frameId = String.fromCharCode(...idBytes);
    if (!frameId || /^\x00+$/.test(frameId)) break;
    if (!/^[A-Z0-9]{3,4}$/.test(frameId)) break;

    let frameSize;
    let formatFlags = 0;
    if (version === 2) {
      frameSize = (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5];
    } else {
      frameSize = version === 4 ? readSynchsafe32(bytes, offset + 4) : readBE32(bytes, offset + 4);
      formatFlags = bytes[offset + 9] || 0;
    }
    if (!Number.isFinite(frameSize) || frameSize <= 0) break;
    const dataStart = offset + frameHeaderSize;
    const dataEnd = dataStart + frameSize;
    if (dataEnd > tagEnd || dataEnd > bytes.length) break;

    const field = frameMap[frameId];
    // Skip compressed/encrypted frames; regular text frames are decoded locally.
    const blocked = version === 3 ? !!(formatFlags & 0xc0) : version === 4 ? !!(formatFlags & 0x0c) : false;
    if (field && !blocked) {
      const frameData = bytes.subarray(dataStart, dataEnd);
      if (field === 'userText') {
        if (!result.customArtist) {
          const custom = decodeID3UserTextFrame(frameData);
          if (custom && ['ARTIST', 'ARTISTS', 'ALBUM ARTIST', 'ALBUMARTIST', 'BAND'].includes(custom.description)) {
            result.customArtist = custom.value;
          }
        }
      } else if (!result[field]) {
        result[field] = decodeID3Text(frameData);
      }
    }
    offset = dataEnd;
    if (result.title && result.artist && result.album && result.genre) break;
  }

  // Keep the primary performer first; only use alternate artist metadata as fallback.
  if (result.artist) result.artistSource = version === 2 ? 'TP1' : 'TPE1';
  else if (result.customArtist) {
    result.artist = result.customArtist;
    result.artistSource = 'TXXX';
  } else if (result.albumArtist) {
    result.artist = result.albumArtist;
    result.artistSource = version === 2 ? 'TP2' : 'TPE2';
  }
  return result;
}

function decodeID3v1Field(bytes, start, length) {
  return new TextDecoder('windows-1252').decode(bytes.subarray(start, start + length))
    .replace(/\u0000/g, '').trim();
}

function parseArtistFromFilename(fileName) {
  const base = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  // Only infer an artist when the filename clearly follows "Artist - Title".
  // We deliberately do not guess from arbitrary filenames.
  const match = base.match(/^(.{2,80}?)\s+[-–—]\s+(.{2,220})$/u);
  if (!match) return { artist: '', title: base };

  const artist = match[1].trim().replace(/\s+/g, ' ');
  let title = match[2].trim().replace(/\s+/g, ' ');

  // Avoid treating common track-number prefixes as artist names.
  if (/^(?:\d{1,3}|track\s*\d{1,3}|disc\s*\d{1,2}|unknown|unknown artist|various artists|n\/?a)$/i.test(artist)) {
    return { artist: '', title: base };
  }

  // Remove common upload/distribution suffixes from the inferred title.
  title = title
    .replace(/\s*[\[(]\s*(?:official\s+)?(?:audio|video|music\s+video|lyrics?|lyric\s+video|visualizer)\s*[\])]\s*$/i, '')
    .replace(/\s+[-–—]\s*(?:official\s+)?(?:audio|video|music\s+video|lyrics?|lyric\s+video|visualizer)\s*$/i, '')
    .trim();

  return { artist, title: title || match[2].trim() };
}

async function readMp3Metadata(file) {
  // Read the declared ID3 tag (including large embedded cover art) instead of
  // assuming every tag fits in the first 2 MB. Cap the scan to protect memory.
  // The audio file is uploaded unchanged after this local metadata scan.
  const prefix = new Uint8Array(await file.slice(0, Math.min(file.size, 10)).arrayBuffer());
  let headLength = Math.min(file.size, 10);
  if (prefix.length >= 10 && prefix[0] === 0x49 && prefix[1] === 0x44 && prefix[2] === 0x33) {
    const declaredEnd = 10 + readSynchsafe32(prefix, 6);
    const maxTagBytes = 64 * 1024 * 1024;
    headLength = Math.min(file.size, Math.max(10, Math.min(declaredEnd, maxTagBytes)));
  }
  const head = new Uint8Array(await file.slice(0, headLength).arrayBuffer());
  const tags = parseID3v2(head);
  let artistSource = tags.artistSource || '';
  if ((!tags.title || !tags.artist) && file.size >= 128) {
    const tail = new Uint8Array(await file.slice(file.size - 128, file.size).arrayBuffer());
    if (tail.length === 128 && tail[0] === 0x54 && tail[1] === 0x41 && tail[2] === 0x47) {
      if (!tags.title) tags.title = decodeID3v1Field(tail, 3, 30);
      if (!tags.artist) {
        tags.artist = decodeID3v1Field(tail, 33, 30);
        if (tags.artist) artistSource = 'ID3v1';
      }
      if (!tags.album) tags.album = decodeID3v1Field(tail, 63, 30);
    }
  }
  const filenameInfo = parseArtistFromFilename(file.name);
  const metadataArtist = String(tags.artist || '').trim();
  const filenameArtist = String(filenameInfo.artist || '').trim();
  const artist = metadataArtist || filenameArtist;
  const title = String(tags.title || filenameInfo.title || file.name.replace(/\.mp3$/i, '')).trim();
  if (!metadataArtist && filenameArtist) artistSource = 'FILENAME';

  return {
    title,
    artist,
    album: String(tags.album || '').trim(),
    genre: String(tags.genre || '').trim(),
    artistSource
  };
}

function groupSmartImportItems(items) {
  const groups = new Map();
  for (const item of items) {
    const label = item.artist || SMART_UNCLASSIFIED;
    const key = normalizePlaylistName(label);
    if (!groups.has(key)) groups.set(key, { name: label, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

function renderSmartImportGroups(items) {
  const container = smartEl('Groups');
  container.replaceChildren();
  const groups = groupSmartImportItems(items);
  for (const group of groups) {
    const card = document.createElement('div');
    card.className = 'smart-group-card';
    const top = document.createElement('div');
    top.className = 'smart-group-top';
    const name = document.createElement('div');
    name.className = 'smart-group-name';
    name.textContent = group.name;
    const count = document.createElement('span');
    count.className = 'smart-group-count';
    count.textContent = `${group.items.length} bài`;
    top.append(name, count);
    const files = document.createElement('div');
    files.className = 'smart-group-files';
    const examples = group.items.slice(0, 2).map(item => item.title);
    files.textContent = examples.join(' · ') + (group.items.length > 2 ? ` · và ${group.items.length - 2} bài khác` : '');
    card.append(top, files);
    container.appendChild(card);
  }
  const unclassified = items.filter(item => !item.artist).length;
  const artistCount = groups.length - (unclassified ? 1 : 0);
  smartEl('Summary').textContent = `${items.length} file MP3 · ${artistCount} nhóm nghệ sĩ · ${unclassified} bài chưa có nghệ sĩ`;
  return groups;
}

function setSmartImportStatus(message, type = '') {
  const status = smartEl('Status');
  status.textContent = message;
  status.className = 'smart-import-status' + (type ? ` ${type}` : '');
}

function setSmartImportProgress(done, total, label = '') {
  const percent = total ? Math.round(done / total * 100) : 0;
  smartEl('ProgressBar').style.width = `${percent}%`;
  smartEl('ProgressPercent').textContent = `${percent}%`;
  smartEl('ProgressText').textContent = label || `Đã xử lý ${done}/${total} file`;
}

function openSmartImporter() {
  if (!owner || smartImportBusy) return;
  smartImportItems = [];
  smartImportFinished = false;
  smartEl('Files').value = '';
  smartEl('Groups').replaceChildren();
  smartEl('Summary').textContent = 'Chưa chọn file nào.';
  smartEl('ProgressWrap').classList.add('hide');
  setSmartImportStatus('File được quét metadata ngay trên máy trước khi upload.');
  smartEl('Confirm').disabled = true;
  smartEl('Confirm').textContent = 'Quét file trước';
  $('smartImportModal').classList.add('open');
  $('smartImportModal').setAttribute('aria-hidden', 'false');
}

function closeSmartImporter() {
  if (smartImportBusy || smartImportScanning) return;
  $('smartImportModal').classList.remove('open');
  $('smartImportModal').setAttribute('aria-hidden', 'true');
}

async function scanSmartImportFiles(files) {
  if (!owner || smartImportBusy || smartImportScanning) return;
  smartImportScanning = true;
  smartImportFinished = false;
  smartEl('Files').disabled = true;
  smartEl('Cancel').disabled = true;
  smartEl('Close').disabled = true;
  const allFiles = [...files];
  const mp3Files = allFiles.filter(file => /\.mp3$/i.test(file.name));
  const skipped = allFiles.length - mp3Files.length;
  smartImportItems = [];
  smartEl('Confirm').disabled = true;
  smartEl('Confirm').textContent = 'Đang quét metadata...';
  smartEl('ProgressWrap').classList.remove('hide');
  setSmartImportProgress(0, mp3Files.length, 'Đang chuẩn bị đọc metadata...');
  smartEl('Groups').replaceChildren();

  if (!mp3Files.length) {
    smartEl('Summary').textContent = 'Không tìm thấy file MP3 hợp lệ.';
    setSmartImportStatus('Chỉ nhận file có đuôi .mp3. Các định dạng khác đã được bỏ qua.', 'error');
    smartEl('ProgressWrap').classList.add('hide');
    smartEl('Confirm').textContent = 'Quét file trước';
    smartImportScanning = false;
    smartEl('Files').disabled = false;
    smartEl('Cancel').disabled = false;
    smartEl('Close').disabled = false;
    return;
  }

  if (skipped) setSmartImportStatus(`Đã bỏ qua ${skipped} file không phải MP3. Đang quét ${mp3Files.length} file...`);
  else setSmartImportStatus('Đang đọc tag ID3 của từng file...');

  for (let index = 0; index < mp3Files.length; index++) {
    const file = mp3Files[index];
    try {
      const metadata = await readMp3Metadata(file);
      const title = metadata.title || file.name.replace(/\.mp3$/i, '').trim() || file.name;
      // Prefer ID3 artist metadata; if absent, use a clearly formatted "Artist - Title" filename.
      const artist = metadata.artist || '';
      smartImportItems.push({ file, title, artist, album: metadata.album, genre: metadata.genre, artistSource: metadata.artistSource || '' });
    } catch (error) {
      console.warn('MP3 metadata scan failed; will put file in unclassified:', file.name, error);
      smartImportItems.push({ file, title: file.name.replace(/\.mp3$/i, '').trim() || file.name, artist: '', album: '', genre: '', artistSource: '' });
    }
    setSmartImportProgress(index + 1, mp3Files.length, `Đang quét ${index + 1}/${mp3Files.length}: ${file.name}`);
    // Yield so the progress indicator updates while scanning a large selection.
    await new Promise(resolve => window.setTimeout(resolve, 0));
  }

  renderSmartImportGroups(smartImportItems);
  smartEl('ProgressWrap').classList.add('hide');
  smartImportScanning = false;
  smartEl('Files').disabled = false;
  smartEl('Cancel').disabled = false;
  smartEl('Close').disabled = false;
  const noArtist = smartImportItems.filter(item => !item.artist).length;
  const albumArtistFallbacks = smartImportItems.filter(item => item.artistSource === 'TPE2' || item.artistSource === 'TP2').length;
  const customArtistFallbacks = smartImportItems.filter(item => item.artistSource === 'TXXX').length;
  const legacyArtistTags = smartImportItems.filter(item => item.artistSource === 'ID3v1').length;
  const filenameArtistFallbacks = smartImportItems.filter(item => item.artistSource === 'FILENAME').length;
  const detectedSources = [
    albumArtistFallbacks ? `${albumArtistFallbacks} bài đọc từ Album Artist` : '',
    customArtistFallbacks ? `${customArtistFallbacks} bài đọc từ tag ARTIST bổ sung` : '',
    legacyArtistTags ? `${legacyArtistTags} bài đọc từ ID3v1` : '',
    filenameArtistFallbacks ? `${filenameArtistFallbacks} bài nhận diện nghệ sĩ từ tên file` : ''
  ].filter(Boolean).join(' · ');
  setSmartImportStatus(
    `${skipped ? `Đã bỏ qua ${skipped} file không phải MP3. ` : ''}Đã quét xong. ${noArtist} bài thiếu nghệ sĩ sẽ vào playlist “${SMART_UNCLASSIFIED}”.${detectedSources ? ` ${detectedSources}.` : ''}`,
    'success'
  );
  smartEl('Confirm').disabled = !smartImportItems.length;
  smartEl('Confirm').textContent = `Import ${smartImportItems.length} bài hát`;
}

async function runSmartImport() {
  if (!owner || smartImportBusy || !smartImportItems.length) return;
  smartImportBusy = true;
  smartImportFinished = false;
  smartEl('Confirm').disabled = true;
  smartEl('Cancel').disabled = true;
  smartEl('Close').disabled = true;
  smartEl('Files').disabled = true;
  smartEl('ProgressWrap').classList.remove('hide');
  smartEl('Confirm').textContent = 'Đang upload...';
  setSmartImportStatus('Bắt đầu tạo hoặc ghép playlist theo nghệ sĩ...');

  const groups = groupSmartImportItems(smartImportItems);
  const playlistCache = new Map(pls.map(playlist => [normalizePlaylistName(playlist.name), playlist]));
  const nextPositions = new Map();
  const createdPlaylists = new Set();
  const total = smartImportItems.length;
  let processed = 0;
  let uploaded = 0;
  let failed = 0;
  let firstSuccessfulPlaylistId = null;
  const failureNotes = [];

  function getNextPosition(playlist) {
    if (!nextPositions.has(playlist.id)) {
      const maxPosition = trs
        .filter(track => track.playlist_id === playlist.id)
        .reduce((max, track) => Math.max(max, Number.isFinite(Number(track.position)) ? Number(track.position) : -1), -1);
      nextPositions.set(playlist.id, maxPosition + 1);
    }
    const position = nextPositions.get(playlist.id);
    nextPositions.set(playlist.id, position + 1);
    return position;
  }

  async function getOrCreatePlaylist(name) {
    const key = normalizePlaylistName(name);
    if (playlistCache.has(key)) return playlistCache.get(key);
    const { data, error } = await sb.from('playlists').insert({ name }).select().single();
    if (error) throw new Error(`Không tạo được playlist “${name}”: ${error.message}`);
    playlistCache.set(key, data);
    createdPlaylists.add(data.id);
    return data;
  }

  for (const group of groups) {
    let playlist;
    try {
      playlist = await getOrCreatePlaylist(group.name);
    } catch (error) {
      failed += group.items.length;
      processed += group.items.length;
      failureNotes.push(error.message);
      setSmartImportProgress(processed, total, `Không tạo được playlist “${group.name}”`);
      continue;
    }

    let successInGroup = 0;
    for (const item of group.items) {
      setSmartImportProgress(processed, total, `Đang upload ${processed + 1}/${total}: ${item.file.name}`);
      const path = `${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}.mp3`;
      let uploadedToStorage = false;
      try {
        const { error: uploadError } = await sb.storage.from('music').upload(path, item.file, {
          contentType: 'audio/mpeg',
          upsert: false
        });
        if (uploadError) throw new Error(`Storage: ${uploadError.message}`);
        uploadedToStorage = true;

        const { error: insertError } = await sb.from('tracks').insert({
          playlist_id: playlist.id,
          name: item.title,
          path,
          position: getNextPosition(playlist)
        });
        if (insertError) throw new Error(`Database: ${insertError.message}`);

        uploaded++;
        successInGroup++;
        firstSuccessfulPlaylistId ||= playlist.id;
      } catch (error) {
        failed++;
        failureNotes.push(`${item.file.name}: ${error.message || 'Lỗi không xác định'}`);
        console.error('SMART IMPORT FILE ERROR:', item.file.name, error);
        if (uploadedToStorage) {
          const { error: cleanupError } = await sb.storage.from('music').remove([path]);
          if (cleanupError) console.error('SMART IMPORT STORAGE CLEANUP ERROR:', cleanupError);
        }
      }
      processed++;
      setSmartImportProgress(processed, total, `Đã xử lý ${processed}/${total} — ${item.file.name}`);
    }

    // Do not leave an empty playlist behind if every file in a newly created group failed.
    if (createdPlaylists.has(playlist.id) && successInGroup === 0) {
      const { error: cleanupError } = await sb.from('playlists').delete().eq('id', playlist.id);
      if (!cleanupError) {
        createdPlaylists.delete(playlist.id);
        playlistCache.delete(normalizePlaylistName(group.name));
      } else {
        console.error('EMPTY PLAYLIST CLEANUP ERROR:', cleanupError);
      }
    }
  }

  smartImportBusy = false;
  smartImportFinished = true;
  smartEl('Cancel').disabled = false;
  smartEl('Close').disabled = false;
  smartEl('Files').disabled = false;
  smartEl('Confirm').disabled = false;
  smartEl('Confirm').textContent = 'Đóng';
  setSmartImportProgress(total, total, `Hoàn tất ${processed}/${total} file`);

  if (uploaded) {
    $('searchInput').value = '';
    searchQuery = '';
    if (firstSuccessfulPlaylistId) view = firstSuccessfulPlaylistId;
    viewMode = 'all';
    await load();
  }

  if (uploaded && !failed) {
    const message = `Đã nhập ${uploaded}/${total} bài vào ${groups.filter(group => group.items.some(item => item.artist) || group.name === SMART_UNCLASSIFIED).length} nhóm playlist.`;
    setSmartImportStatus(message, 'success');
    setMessage(message, 'success');
  } else if (uploaded || failed) {
    const message = `Hoàn tất: ${uploaded} thành công, ${failed} thất bại.`;
    setSmartImportStatus(message + (failureNotes.length ? ` Chi tiết: ${failureNotes.slice(0, 4).join(' | ')}` : ''), failed ? 'error' : 'success');
    setMessage(message, failed ? 'error' : 'success');
  } else {
    const message = 'Chưa có bài hát nào được upload thành công.';
    setSmartImportStatus(message + (failureNotes.length ? ` ${failureNotes.slice(0, 4).join(' | ')}` : ''), 'error');
    setMessage(message, 'error');
  }
}

$('smartImportBtn').onclick = openSmartImporter;
$('smartImportFiles').addEventListener('change', async event => {
  const files = [...(event.target.files || [])];
  event.target.value = ''; // Allow choosing the same files again after a scan.
  await scanSmartImportFiles(files);
});
$('smartImportConfirm').onclick = () => {
  if (smartImportFinished) closeSmartImporter();
  else runSmartImport();
};
$('smartImportCancel').onclick = closeSmartImporter;
$('smartImportClose').onclick = closeSmartImporter;
$('smartImportBackdrop').onclick = closeSmartImporter;
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('smartImportModal').classList.contains('open')) closeSmartImporter();
});
// ===== END SMART IMPORT =====

$('playAll').onclick = () => {
  const tracks = getVisibleTracks();
  if (!tracks.length) return;
  queue = tracks.map(track => track.id);
  qi = 0;
  play();
};

function playTrackCollection(tracks, shuffleFirst = false) {
  if (!Array.isArray(tracks) || !tracks.length) {
    setMessage('Chưa có bài hát để phát.', 'error');
    return;
  }
  const collection = tracks.map(track => track.id);
  if (shuffleFirst) {
    for (let i = collection.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [collection[i], collection[j]] = [collection[j], collection[i]];
    }
  }
  queue = collection;
  qi = 0;
  play();
}

$('dailyPlayBtn').onclick = () => playTrackCollection(getDailyTracks(), false);
$('dailyShuffleAllBtn').onclick = () => {
  viewMode = 'all';
  $('searchInput').value = '';
  searchQuery = '';
  render();
  playTrackCollection(trs, true);
};
$('dailyRerollBtn').onclick = () => rerollDailyMix();

async function play() {
  const track = trs.find(item => item.id === queue[qi]);
  if (!track) return;
  window.Lyrics?.setTrack(track); // xoá lời bài cũ ngay, nạp lời bài mới
  setMessage('Đang chuẩn bị phát nhạc...');
  try {
    const { data, error } = await sb.storage.from('music').createSignedUrl(track.path, 3600);
    if (error) {
      setMessage('Không lấy được file nhạc: ' + error.message, 'error');
      return;
    }
    if (queue[qi] !== track.id) return; // người dùng đã chuyển bài trong lúc chờ link: bỏ kết quả cũ
    au.src = data.signedUrl;
    au.dataset.tid = track.id; // lyrics chỉ chạy khi âm thanh thật sự là của bài này
    const { error: playError } = await au.play().then(() => ({ error: null })).catch(error => ({ error }));
    if (playError) {
      setMessage('Không phát được bài hát: ' + (playError.message || 'Trình duyệt chặn phát nhạc.'), 'error');
      return;
    }
    const playlist = pls.find(item => item.id === track.playlist_id);
    $('now').textContent = track.name;
    $('nowSub').textContent = playlist?.name || 'MY SOUND';
    // Ảnh đại diện player luôn cố định, không đổi theo bài hát.
    document.title = '▶ ' + track.name + ' — MY SOUND';
    setMessage('');
    render();
  } catch (error) {
    console.error('PLAY ERROR:', error);
    setMessage('Không thể phát bài hát: ' + (error.message || 'Lỗi không xác định'), 'error');
  }
}

function step(direction) {
  if (!queue.length) return;
  if (shuf && queue.length > 1) {
    let nextIndex;
    do { nextIndex = Math.floor(Math.random() * queue.length); } while (nextIndex === qi);
    qi = nextIndex;
  } else {
    qi = (qi + direction + queue.length) % queue.length;
  }
  play();
}
$('next').onclick = () => step(1);
$('prev').onclick = () => {
  if (au.currentTime > 3) au.currentTime = 0;
  else step(-1);
};
$('pp').onclick = async () => {
  if (!au.src) {
    $('playAll').click();
    return;
  }
  if (au.paused) {
    try { await au.play(); } catch (error) { setMessage('Không thể tiếp tục phát: ' + error.message, 'error'); }
  } else au.pause();
};
$('shuf').onclick = () => {
  shuf = !shuf;
  $('shuf').classList.toggle('on', shuf);
  $('shuf').title = shuf ? 'Đang bật phát ngẫu nhiên' : 'Phát ngẫu nhiên';
};
$('rep').onclick = () => {
  rep = !rep;
  $('rep').classList.toggle('on', rep);
  $('rep').title = rep ? 'Đang bật lặp lại' : 'Lặp lại';
};

au.onplay = () => {
  $('pp').textContent = 'Ⅱ';
  $('pp').title = 'Tạm dừng';
  render();
};
au.onpause = () => {
  $('pp').textContent = '▶';
  $('pp').title = 'Phát';
  render();
};
au.onended = () => {
  if (rep) {
    au.currentTime = 0;
    au.play().catch(() => {});
  } else if (qi < queue.length - 1 || shuf) step(1);
};
au.ontimeupdate = () => {
  $('cur').textContent = fmt(au.currentTime);
  if (Number.isFinite(au.duration) && au.duration > 0) $('seek').value = String((au.currentTime / au.duration) * 1000);
};
au.onloadedmetadata = () => {
  $('dur').textContent = fmt(au.duration);
  $('seek').value = '0';
};
au.onerror = () => {
  if (au.src) setMessage('Không thể tải file âm thanh. Kiểm tra file trong Storage hoặc quyền truy cập.', 'error');
};
$('seek').oninput = event => {
  if (Number.isFinite(au.duration) && au.duration > 0) au.currentTime = Number(event.target.value) / 1000 * au.duration;
};
$('vol').oninput = event => { au.volume = Number(event.target.value); };
au.volume = 0.8;

$('searchInput').addEventListener('input', event => {
  searchQuery = event.target.value.trim().toLocaleLowerCase('vi');
  render();
});
$('sortSelect').addEventListener('change', event => {
  sortMode = event.target.value;
  render();
});
$('tabAll').onclick = () => {
  $('searchInput').value = '';
  searchQuery = '';
  render();
};
$('tabSearch').onclick = () => $('searchInput').focus();
$('navLibrary').onclick = () => {
  $('searchInput').value = '';
  searchQuery = '';
  viewMode = 'all';
  render();
  setMessage('');
};
$('navDailyMix').onclick = () => {
  $('searchInput').value = '';
  searchQuery = '';
  viewMode = 'daily';
  render();
  setMessage('');
};
