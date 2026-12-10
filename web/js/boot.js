// ===== AMBIENT PET CONTROLLER =====
// The cat roams occasionally in a non-interactive overlay. It never blocks
// the player, playlist controls, links, or text inputs.
const ambientPet = (() => {
  const layer = $('ambientPetLayer');
  const pet = $('ambientPet');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const poses = ['pet-looking', 'pet-hopping', 'pet-resting', 'pet-dashing'];
  let timer = null;
  let runId = 0;
  let running = false;

  const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const wait = ms => new Promise(resolve => window.setTimeout(resolve, ms));
  const isAppReady = () => !document.hidden && !$('app').classList.contains('hide');

  function clearTimer() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  }

  function setPose(name) {
    pet.classList.remove('pet-walking', ...poses);
    pet.classList.add(name);
  }

  function stop() {
    runId++;
    running = false;
    clearTimer();
    layer.classList.remove('active');
    pet.className = 'ambient-pet';
    pet.style.transition = 'none';
    pet.style.opacity = '0';
    pet.style.left = '-110px';
  }

  function schedule(firstAppearance = false) {
    clearTimer();
    if (reducedMotion.matches || !isAppReady() || running) return;
    const delay = firstAppearance ? random(9000, 17000) : random(52000, 105000);
    timer = window.setTimeout(show, delay);
  }

  async function moveTo(token, x, y, duration) {
    if (token !== runId) return false;
    pet.style.transition = `left ${duration}ms linear, top ${Math.round(duration * .72)}ms ease-in-out, opacity .42s ease`;
    pet.style.left = `${Math.round(x)}px`;
    pet.style.top = `${Math.round(y)}px`;
    await wait(duration);
    return token === runId;
  }

  async function show() {
    if (!isAppReady() || reducedMotion.matches) {
      schedule(false);
      return;
    }

    clearTimer();
    running = true;
    const token = ++runId;
    const bounds = layer.getBoundingClientRect();
    const width = Math.max(240, bounds.width);
    const height = Math.max(120, bounds.height);
    const size = window.innerWidth <= 760 ? 61 : 78;
    const direction = Math.random() < .5 ? 1 : -1;
    const startX = direction > 0 ? -size - 12 : width + 12;
    const exitX = direction > 0 ? width + 12 : -size - 12;
    const minY = 14;
    const maxY = Math.max(minY + 8, height - size - 18);
    const y1 = random(minY, maxY);
    const y2 = Math.max(minY, Math.min(maxY, y1 + random(-52, 52)));
    const y3 = random(minY, maxY);
    const x1 = width * (direction > 0 ? random(27, 43) / 100 : random(57, 73) / 100);
    const x2 = width * (direction > 0 ? random(61, 79) / 100 : random(21, 39) / 100);

    pet.style.width = `${size}px`;
    pet.style.height = `${size}px`;
    pet.style.transition = 'none';
    pet.style.left = `${startX}px`;
    pet.style.top = `${y1}px`;
    pet.style.opacity = '0';
    pet.className = 'ambient-pet' + (direction < 0 ? ' facing-left' : '');
    layer.classList.add('active');
    setPose('pet-walking');

    await wait(70);
    if (token !== runId) return;
    pet.classList.add('visible');
    await moveTo(token, x1, y1, random(2600, 3900));
    if (token !== runId) return;

    // Stop to inspect something, then do a little hop or wiggle.
    setPose('pet-looking');
    await wait(random(850, 1550));
    if (token !== runId) return;

    setPose(Math.random() < .55 ? 'pet-hopping' : 'pet-resting');
    await wait(random(750, 1350));
    if (token !== runId) return;

    setPose('pet-walking');
    await moveTo(token, x2, y2, random(2100, 3300));
    if (token !== runId) return;

    // A brief pause and one final dash out of view.
    setPose(Math.random() < .5 ? 'pet-looking' : 'pet-resting');
    await wait(random(650, 1250));
    if (token !== runId) return;

    setPose(Math.random() < .35 ? 'pet-dashing' : 'pet-walking');
    await moveTo(token, exitX, y3, random(1700, 2700));
    if (token !== runId) return;

    pet.classList.remove('visible');
    await wait(460);
    if (token !== runId) return;
    layer.classList.remove('active');
    pet.className = 'ambient-pet';
    running = false;
    schedule(false);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (isAppReady()) schedule(true);
  });
  window.addEventListener('resize', () => {
    if (running) stop();
    if (isAppReady()) schedule(true);
  }, { passive: true });

  return {
    startSoon() { if (!running) schedule(true); },
    stop
  };
})();
// ===== END AMBIENT PET CONTROLLER =====

sb.auth.onAuthStateChange((_event, session) => setAuthenticated(session));

// Restore the existing session automatically when the page opens.
sb.auth.getSession().then(({ data, error }) => {
  if (error) {
    console.error('SESSION ERROR:', error);
    $('err').textContent = 'Không kiểm tra được phiên đăng nhập: ' + error.message;
    return;
  }
  setAuthenticated(data.session);
}).catch(error => {
  console.error('SESSION ERROR:', error);
  $('err').textContent = 'Không thể kết nối Supabase. Vui lòng tải lại trang.';
});

// Gắn sự kiện bằng data-click thay cho thuộc tính onclick viết thẳng trong HTML,
// để chạy được với chính sách bảo mật CSP chặt của app desktop (script-src 'self').
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('[data-click]');
  if (t) { const el = document.getElementById(t.dataset.click); if (el) el.click(); }
});
