// ===== PLAYER TOOLS =====
// Chỉ THÊM code: ghi đè $('vol').oninput và bọc au.onended, không sửa các dòng cũ.
window.PlayerTools = (() => {
  const pop = $('toolsPop'), btn = $('toolsBtn'), LS = 'mysound_logvol';
  let logVol = true; try { logVol = localStorage.getItem(LS) !== '0'; } catch (e) {}
  let sleepEnd = 0, sleepMin = '', sleepTimer = 0, afterTrack = false, fade = 0;
  let A = null, B = null, abRaf = 0;
  const abOn = () => A !== null && B !== null;
  const note = t => { if (typeof setMessage === 'function') setMessage(t); };

  // ---- Âm lượng: thang logarit (dải 30 dB) hoặc tuyến tính ----
  const gain = v => !logVol ? v : (v <= 0 ? 0 : Math.pow(10, (v - 1) * 30 / 20));
  function applyVolume() { clearInterval(fade); au.volume = gain(Number($('vol').value)); }
  $('vol').oninput = applyVolume;

  // ---- Hẹn giờ tắt nhạc ----
  function stopSleep() { clearInterval(sleepTimer); sleepTimer = 0; sleepEnd = 0; sleepMin = ''; afterTrack = false; }
  function setSleep(m) {
    stopSleep();
    if (m === 'track') { afterTrack = true; sleepMin = 'track'; }
    else if (+m > 0) { sleepEnd = Date.now() + m * 60000; sleepMin = String(m); sleepTimer = setInterval(tickSleep, 500); }
    ui();
  }
  function tickSleep() {
    if (Date.now() < sleepEnd) { ui(); return; }
    stopSleep(); ui();
    if (au.paused) return;
    let k = 0; clearInterval(fade); const start = au.volume;     // giảm dần 3 giây rồi dừng
    fade = setInterval(() => {
      k++; au.volume = start * (1 - k / 20);
      if (k >= 20) { clearInterval(fade); au.pause(); applyVolume(); note('Đã tắt nhạc theo hẹn giờ.'); }
    }, 150);
  }
  const prevEnded = au.onended;
  au.onended = e => {
    if (afterTrack) { stopSleep(); ui(); note('Đã dừng sau khi hết bài (hẹn giờ).'); return; }
    if (prevEnded) prevEnded.call(au, e);
  };

  // ---- Lặp đoạn A-B ----
  function abCheck() { if (abOn() && !au.paused && au.currentTime >= B) au.currentTime = A; }
  function abTick() { abRaf = 0; abCheck(); if (abOn() && !au.paused) abRaf = requestAnimationFrame(abTick); }
  function abKick() { if (!abRaf && abOn()) abRaf = requestAnimationFrame(abTick); }
  ['play', 'playing', 'seeked'].forEach(ev => au.addEventListener(ev, abKick));
  au.addEventListener('timeupdate', abCheck);              // dự phòng khi tab chạy nền
  function clearAB() { A = B = null; ui(); }
  let abTid = null;
  au.addEventListener('loadstart', () => { if (au.dataset.tid !== abTid) { abTid = au.dataset.tid; clearAB(); } });   // đổi bài thì bỏ đoạn lặp; làm mới link cùng bài thì giữ
  $('tpA').onclick = () => { if (!au.dataset.tid) { note('Hãy phát một bài hát trước.'); return; } A = au.currentTime; B = null; ui(); };
  $('tpB').onclick = () => {
    if (A === null) { $('tpABStat').textContent = 'Hãy đặt điểm A trước.'; return; }
    if (au.currentTime < A + 0.5) { $('tpABStat').textContent = 'Điểm B phải sau A ít nhất 0,5 giây.'; return; }
    B = au.currentTime; abKick(); ui();
  };
  $('tpAB0').onclick = clearAB;

  // ---- Giao diện ----
  function ui() {
    const left = sleepEnd ? Math.max(0, Math.ceil((sleepEnd - Date.now()) / 1000)) : 0;
    $('tpSleepStat').textContent = afterTrack ? 'Sẽ dừng khi hết bài đang phát.' : sleepEnd ? 'Sẽ tắt nhạc sau ' + fmt(left) + '.' : 'Chưa hẹn giờ.';
    document.querySelectorAll('#tpSleep .btn').forEach(b => b.classList.toggle('on', b.dataset.m === sleepMin));
    $('tpABStat').textContent = A === null ? 'Chưa đặt đoạn lặp.' : B === null ? 'A = ' + fmt(A) + ' · giờ hãy bấm “Đặt B” ở điểm kết thúc.' : 'Đang lặp ' + fmt(A) + ' → ' + fmt(B) + '.';
    $('tpLog').checked = logVol;
    const active = !!(sleepEnd || afterTrack || abOn());
    btn.classList.toggle('on', active);
  }
  $('tpSleep').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setSleep(b.dataset.m); });
  $('tpLog').onchange = e => { logVol = e.target.checked; try { localStorage.setItem(LS, logVol ? '1' : '0'); } catch (x) {} applyVolume(); };
  btn.onclick = () => {
    const open = pop.classList.toggle('open');
    if (open) { pop.style.setProperty('--tp-b', (document.querySelector('.player')?.offsetHeight || 92) + 'px'); ui(); }
  };
  document.addEventListener('pointerdown', e => { if (pop.classList.contains('open') && !pop.contains(e.target) && !btn.contains(e.target)) pop.classList.remove('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') pop.classList.remove('open'); });

  applyVolume(); ui();
  return { applyVolume, gain, setSleep, state: () => ({ A, B, sleepEnd, afterTrack, logVol }) };
})();
