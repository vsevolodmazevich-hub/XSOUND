// carousel.js — XSOUND: главный экран «Карусель».
//
// Активация: класс body.main-carousel (ставит settings.js, настройка
// «Вид главной»). Треки текущего плейлиста — крупные обложки по центру
// в ряд, поворотом вдоль оси Y (perspective контейнера 1200px).
//
// Геометрия: d = i - pos; translateX(d*220px) scale(1 - min(|d|,3)*0.12)
// rotateY(-35deg * sign(d)); рисуются только |d| <= 4. Центральная
// ровная и ярче, дальние темнее.
//
// Управление: колесо мыши и стрелки ←/→ меняют target на 1; в rAF
// pos += (target - pos) * 0.12. Клик по боковой обложке центрирует её,
// по центральной — включает трек (window.XSound.playSoundById). Под
// центральной обложкой — название и автор. Кнопки «назад/дальше» панели
// плеера меняют играющий трек (событие xsound:track) — карусель сама
// центрирует играющий трек. Стрелки в полях ввода не перехватываются.
//
// Фон: размытая обложка центрального трека (два слоя #carousel-bg,
// кроссфейд 0.8 с через класс carousel-bg-layer--on). Сверху по центру
// — дата и крупные часы #carousel-clock (обновление раз в секунду).
//
// Данные: window.XSound.getSounds(cb) (как в osu.js) — опрос каждые
// 1,5 с, пока вид активен. Форма «ссылка + Загрузить» в центре
// показывается только когда сохранённых плейлистов нет совсем. Выбор
// сохранённых плейлистов — в панели #drawer (вкладка «Треки»,
// #drawer-playlists; синхронизирует home.js), выбор плейлиста
// подхватывается каруселью через опрос getSounds.

(function () {
  'use strict';

  const POLL_MS = 1500;       // опрос widget.getSounds
  const VISIBLE_R = 4;        // рисовать только |d| <= 4
  const STEP_PX = 220;        // шаг translateX
  const SCALE_DROP = 0.12;    // scale = 1 - min(|d|,3)*0.12
  const ROT_DEG = 35;         // rotateY(-35deg * sign(d))
  const EASE = 0.12;          // pos += (target - pos) * 0.12

  let sounds = [];            // список треков текущего плейлиста
  let target = 0;             // цель (целое, индекс в sounds)
  let pos = 0;                // плавная позиция
  let pollTimer = null;
  let rafId = null;
  let rowEls = [];            // DOM-обложки, индекс = индекс трека

  const els = {};

  // ---------- активация вида ----------

  function isActive() {
    return document.body.classList.contains('main-carousel');
  }

  // ---------- список треков ----------

  function syncList(list) {
    const next = Array.isArray(list) ? list.filter(Boolean) : [];
    if (sameIds(sounds, next)) {
      updateEmpty();
      return;
    }
    sounds = next;
    rebuildRows();
    updateEmpty();
    updateNow();
  }

  function sameIds(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!a[i] || !b[i] || a[i].id !== b[i].id) return false;
    }
    return true;
  }

  function clampTarget() {
    const max = Math.max(0, sounds.length - 1);
    if (target > max) target = max;
    if (target < 0) target = 0;
  }

  function pollTick() {
    if (!isActive()) { stopPolling(); return; }
    if (window.XSound && typeof window.XSound.getSounds === 'function') {
      window.XSound.getSounds(function (list) {
        if (!isActive()) return;
        syncList(list);
      });
    } else {
      syncList([]);
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(pollTick, POLL_MS);
    pollTick();
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  // ---------- обложки-ряды ----------

  function coverUrl(sound) {
    if (!sound) return '';
    if (sound.artwork_url) return String(sound.artwork_url);
    if (sound.user && sound.user.avatar_url) return String(sound.user.avatar_url);
    return '';
  }

  function makeRow(i) {
    const row = document.createElement('div');
    row.className = 'carousel-row';
    row.dataset.index = String(i);
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'eager';
    img.draggable = false;
    img.addEventListener('error', function () {
      img.removeAttribute('src');
      row.classList.add('carousel-row--noart');
    });
    const src = coverUrl(sounds[i]);
    if (src) img.src = src;
    row.appendChild(img);
    // Индекс берётся из sounds в момент клика (pos мог уехать).
    row.addEventListener('click', function () { onRowClick(rowEls.indexOf(row)); });
    return row;
  }

  function rebuildRows() {
    els.stage.replaceChildren();
    rowEls = [];
    // Создаём все ряды сразу — скрытие |d| > 4 делает layout().
    for (let i = 0; i < sounds.length; i++) {
      const row = makeRow(i);
      rowEls.push(row);
      els.stage.appendChild(row);
    }
    layout();
  }

  // Позиционирование рядов: только |d| <= VISIBLE_R видны.
  function layout() {
    for (let i = 0; i < rowEls.length; i++) {
      const row = rowEls[i];
      const d = i - pos;
      const ad = Math.abs(d);
      if (ad > VISIBLE_R + 0.5) {
        row.style.display = 'none';
        row.classList.remove('carousel-row--center');
        continue;
      }
      row.style.display = '';
      const scale = 1 - Math.min(ad, 3) * SCALE_DROP;
      const rot = -ROT_DEG * Math.sign(d);
      row.style.transform =
        'translateX(' + (d * STEP_PX) + 'px) scale(' + scale + ') rotateY(' + rot + 'deg)';
      // Дальние темнее, центральная — самая яркая.
      const dim = Math.min(ad, VISIBLE_R);
      row.style.filter = 'brightness(' + (1 - dim * 0.14) + ')';
      row.style.opacity = String(1 - dim * 0.1);
      row.classList.toggle('carousel-row--center', ad < 0.5);
      row.style.zIndex = String(100 - Math.round(ad * 10));
    }
    updateNow();
    updateEmpty();
  }

  function animate() {
    if (!isActive()) { rafId = null; return; }
    pos += (target - pos) * EASE;
    if (Math.abs(target - pos) < 0.001) pos = target;
    layout();
    rafId = requestAnimationFrame(animate);
  }

  function ensureLoop() {
    if (rafId == null) rafId = requestAnimationFrame(animate);
  }

  // ---------- фон из обложки центрального трека ----------

  // Два слоя для кроссфейда: новый проявляется поверх старого.
  let bgLayers = [];
  let bgOn = 0;
  let lastBgUrl = null;

  function ensureBgLayers() {
    if (bgLayers.length) return;
    els.bg = document.createElement('div');
    els.bg.id = 'carousel-bg';
    for (let k = 0; k < 2; k++) {
      const layer = document.createElement('div');
      layer.className = 'carousel-bg-layer';
      els.bg.appendChild(layer);
      bgLayers.push(layer);
    }
    els.screen.insertBefore(els.bg, els.screen.firstChild);
  }

  function setBg(url) {
    if (!url || url === lastBgUrl) return;
    lastBgUrl = url;
    const next = bgOn ^ 1;
    bgLayers[next].style.backgroundImage = 'url("' + url + '")';
    bgLayers[next].classList.add('carousel-bg-layer--on');
    bgLayers[bgOn].classList.remove('carousel-bg-layer--on');
    bgOn = next;
  }

  // ---------- «что играет под центральной» ----------

  function updateNow() {
    const i = Math.round(pos);
    const s = sounds[i];
    if (s) {
      els.nowTitle.textContent = s.title || 'Без названия';
      const author = s.user && s.user.username ? String(s.user.username) : '';
      els.nowArtist.textContent = author;
      els.now.hidden = false;
      setBg(coverUrl(s));
    } else {
      els.now.hidden = true;
    }
  }

  // ---------- клики и клавиши ----------

  function onRowClick(i) {
    if (i < 0 || i >= sounds.length) return;
    const d = Math.abs(i - Math.round(pos));
    if (d <= 0) {
      // Центральная — включаем трек (тот же путь, что в osu.js).
      if (window.XSound && typeof window.XSound.playSoundById === 'function') {
        window.XSound.playSoundById(sounds[i].id, true);
      }
    } else {
      // Боковая — центрируем.
      target = i;
      clampTarget();
      ensureLoop();
    }
  }

  function step(delta) {
    if (!sounds.length) return;
    target = Math.max(0, Math.min(sounds.length - 1, target + delta));
    ensureLoop();
  }

  // Смена играющего трека (в т.ч. кнопки «назад/дальше» панели
  // плеера) — карусель сама центрирует играющий трек.
  function onTrackEvent(event) {
    if (!isActive()) return;
    const id = event.detail && event.detail.id;
    if (id == null) return;
    for (let i = 0; i < sounds.length; i++) {
      if (sounds[i] && sounds[i].id === id) {
        target = i;
        clampTarget();
        ensureLoop();
        return;
      }
    }
  }

  function onWheel(e) {
    if (!isActive()) return;
    e.preventDefault();
    // Каждые ~100 ед deltaY = 1 щелчок (накопление, как в osu.js).
    wheelAcc += e.deltaY;
    while (wheelAcc >= 100) { wheelAcc -= 100; step(1); }
    while (wheelAcc <= -100) { wheelAcc += 100; step(-1); }
  }

  let wheelAcc = 0;

  function onKeydown(e) {
    if (!isActive()) return;
    // Стрелки в полях ввода не перехватываем.
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
  }

  // ---------- пустое состояние: форма ссылки ----------
  // Показывается только когда сохранённых плейлистов нет совсем.

  function updateEmpty() {
    const saved = (window.XSPlaylists && typeof window.XSPlaylists.list === 'function')
      ? window.XSPlaylists.list().length : 0;
    els.empty.hidden = saved !== 0;
  }

  function buildAddForm() {
    const form = document.createElement('div');
    form.className = 'carousel-add-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Ссылка на плейлист SoundCloud';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'glass-btn';
    btn.textContent = 'Загрузить';
    const load = function () {
      const url = input.value.trim();
      if (!url) return;
      if (window.XSPlaylists && typeof window.XSPlaylists.load === 'function') {
        window.XSPlaylists.load(url);
      }
    };
    btn.addEventListener('click', load);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); load(); }
    });
    form.append(input, btn);
    return form;
  }

  // ---------- часы и дата сверху ----------

  function tickClock() {
    const now = new Date();
    els.clockTime.textContent = now.toLocaleTimeString('ru-RU', {
      hour: '2-digit', minute: '2-digit',
    });
    els.clockDate.textContent = now.toLocaleDateString('ru-RU', {
      weekday: 'long', day: 'numeric', month: 'long',
    });
  }

  // ---------- сборка DOM ----------

  function buildDom() {
    els.screen = document.createElement('div');
    els.screen.id = 'carousel-screen';

    ensureBgLayers();

    els.clock = document.createElement('div');
    els.clock.id = 'carousel-clock';
    els.clockDate = document.createElement('div');
    els.clockDate.id = 'carousel-clock-date';
    els.clockTime = document.createElement('div');
    els.clockTime.id = 'carousel-clock-time';
    els.clock.append(els.clockDate, els.clockTime);
    tickClock();
    setInterval(tickClock, 1000);

    els.stage = document.createElement('div');
    els.stage.id = 'carousel-stage';
    els.stage.addEventListener('wheel', onWheel, { passive: false });

    els.now = document.createElement('div');
    els.now.id = 'carousel-now';
    els.now.hidden = true;
    els.nowTitle = document.createElement('div');
    els.nowTitle.className = 'carousel-now-title';
    els.nowArtist = document.createElement('div');
    els.nowArtist.className = 'carousel-now-artist';
    els.now.append(els.nowTitle, els.nowArtist);

    els.empty = document.createElement('div');
    els.empty.id = 'carousel-empty';
    els.empty.hidden = true;
    els.empty.appendChild(buildAddForm());

    els.emptyTitle = document.createElement('div');
    els.emptyTitle.className = 'carousel-empty-title';
    els.emptyTitle.textContent = 'Плейлистов пока нет — добавьте ссылку';
    els.empty.appendChild(els.emptyTitle);

    els.screen.append(els.stage, els.now, els.empty);
    document.body.appendChild(els.screen);
  }

  let lastActive = null;

  function watchBodyClass() {
    // Когда main-carousel появляется/исчезает — включаем/выключаем опрос.
    const check = function () {
      if (isActive() === lastActive) return; // реакция только на смену состояния
      lastActive = isActive();
      if (isActive()) {
        document.body.classList.add('view-carousel');
        startPolling();
        ensureLoop();
      } else {
        document.body.classList.remove('view-carousel');
        stopPolling();
        if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
        pos = 0; target = 0;
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    check();
  }

  function init() {
    buildDom();
    watchBodyClass();
    window.addEventListener('keydown', onKeydown);
    document.addEventListener('xsound:track', onTrackEvent);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
