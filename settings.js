// settings.js — XSOUND: темы оформления, акцентные цвета из обложки и
// вид главной («Карточки», «Осу» или «Карусель», xsound.mainView).
//
// Теммы (сохраняются в localStorage xsound.theme):
//   cover  — «Обложка» (исходный тёмный вид, как было раньше),
//   black  — «Чёрная»,
//   light  — «Светлая»,
//   neon   — «Неон».
// Все цвета тем — CSS-переменные в style.css (body[data-theme="..."]).
//
// Переключатель «Цвета из обложки» (xsound.artColors, по умолчанию включён):
// при смене трека (событие xsound:track от player.js) artwork грузится в
// скрытое изображение с crossOrigin="anonymous", уменьшается на canvas до
// 32x32, из пикселей отбираются два самых заметных насыщенных цвета, они
// ставятся в переменные акцента (--accent/--accent-rgb/--accent-2/--on-accent).
// Если переключатель выключен, обложки нет, обложка чёрно-белая или canvas
// выдал ошибку — акцент темы #ff5500 (CSS-значения по умолчанию).

(function () {
  'use strict';

  const THEME_KEY = 'xsound.theme';
  const ART_KEY = 'xsound.artColors';
  const VIEW_KEY = 'xsound.mainView';
  const FALLBACK_ACCENT = '#ff5500';
  const FALLBACK_RGB = '255, 85, 0';
  const THEMES = ['cover', 'black', 'light', 'neon'];
  const VIEWS = ['cards', 'osu', 'carousel'];

  const root = document.documentElement;

  let theme = loadTheme();
  let artColorsOn = loadArtColors();
  let mainView = loadMainView();
  let lastArtwork = '';       // artwork последнего трека — для повторного применения
  let lastColors = null;      // [{h,s,l}, {h,s,l}] — последние найденные цвета
  let extractEpoch = 0;       // гасит результаты extraction для старых треков
  let hiddenImg = null;       // скрытое изображение, на котором грузим artwork

  function loadTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return THEMES.indexOf(t) !== -1 ? t : 'cover';
    } catch (_) { return 'cover'; }
  }

  function loadArtColors() {
    try { return localStorage.getItem(ART_KEY) !== '0'; } catch (_) { return true; }
  }

  function loadMainView() {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      return VIEWS.indexOf(v) !== -1 ? v : 'cards';
    } catch (_) { return 'cards'; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, value); } catch (_) { /* приватный режим — не сохраняем */ }
  }

  // ---------- цвета ----------

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l: l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h * 60, s: s, l: l };
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return {
      r: Math.round((r + m) * 255),
      g: Math.round((g + m) * 255),
      b: Math.round((b + m) * 255),
    };
  }

  function luminance(r, g, b) {
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  // Слишком тёмные цвета осветляем; в «Светлой» теме слишком светлые — затемняем.
  function adjustForTheme(hsl, themeName) {
    const out = { h: hsl.h, s: hsl.s, l: hsl.l };
    if (out.l < 0.22) out.l = 0.45; // слишком тёмный — осветлить
    if (themeName === 'light' && out.l > 0.72) out.l = 0.42;
    return out;
  }

  function hueDist(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  }

  // Из 32x32 canvas-кадра: два самых заметных насыщенных цвета (по частоте
  // пикселей). Чёрно-белая обложка (насыщенных нет) → null.
  function pickColors(data) {
    const buckets = new Map(); // ключ из квантованных rgb → {count, hsl}
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue; // прозрачные пиксели пропускаем
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const hsl = rgbToHsl(r, g, b);
      if (hsl.s < 0.35) continue; // только насыщенные
      const key = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
      const entry = buckets.get(key);
      if (entry) entry.count++;
      else buckets.set(key, { count: 1, hsl: hsl });
    }
    if (!buckets.size) return null; // чёрно-белая обложка
    const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
    const primary = sorted[0].hsl;
    // Второй цвет ищем среди остальных с заметным расхождением оттенка.
    let secondary = null;
    for (let i = 1; i < sorted.length; i++) {
      const h = sorted[i].hsl;
      if (hueDist(h.h, primary.h) >= 30) { secondary = h; break; }
    }
    if (!secondary) secondary = primary; // палитра однообразная — повторим акцент
    return [primary, secondary];
  }

  // Ставит акцентные переменные на :root. colors === null → сброс к
  // значениям темы (#ff5500 задаётся в style.css).
  function applyAccentVars(colors) {
    if (!colors) {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-rgb');
      root.style.removeProperty('--accent-2');
      root.style.removeProperty('--on-accent');
      return;
    }
    const [c1, c2] = colors;
    const adj1 = adjustForTheme(c1, theme);
    const adj2 = adjustForTheme(c2, theme);
    const rgb1 = hslToRgb(adj1.h, adj1.s, adj1.l);
    const rgb2 = hslToRgb(adj2.h, adj2.s, adj2.l);
    const hex = (c) => '#' + [c.r, c.g, c.b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
    root.style.setProperty('--accent', hex(rgb1));
    root.style.setProperty('--accent-rgb', rgb1.r + ', ' + rgb1.g + ', ' + rgb1.b);
    root.style.setProperty('--accent-2', hex(rgb2));
    // Цвет значков на акцентной кнопке — чёрный или белый по яркости фона.
    root.style.setProperty('--on-accent', luminance(rgb1.r, rgb1.g, rgb1.b) > 0.55 ? '#101014' : '#ffffff');
  }

  function setAccentFromArtwork(url) {
    const epoch = ++extractEpoch;
    if (!artColorsOn || !url) { applyAccentVars(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    hiddenImg = img; // держим ссылку, пока идёт загрузка
    img.onload = function () {
      if (epoch !== extractEpoch) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 32, 32);
        const colors = pickColors(ctx.getImageData(0, 0, 32, 32).data);
        lastColors = colors; // null, если обложка чёрно-белая
        applyAccentVars(colors);
      } catch (_) {
        // canvas выдал ошибку (tainted и т.п.) — акцент темы.
        lastColors = null;
        applyAccentVars(null);
      }
    };
    img.onerror = function () {
      if (epoch !== extractEpoch) return;
      lastColors = null;
      applyAccentVars(null);
    };
    img.src = url;
  }

  // ---------- темы ----------

  function applyTheme(name) {
    theme = THEMES.indexOf(name) !== -1 ? name : 'cover';
    if (theme === 'cover') document.body.removeAttribute('data-theme');
    else document.body.setAttribute('data-theme', theme);
    save(THEME_KEY, theme);
    syncThemeButtons();
    // Коррекция светлоты акцента зависит от темы — пересчитываем.
    if (lastColors) applyAccentVars(lastColors);
  }

  function syncThemeButtons() {
    document.querySelectorAll('.theme-btn[data-theme-value]').forEach((btn) => {
      const active = btn.getAttribute('data-theme-value') === theme;
      btn.classList.toggle('theme-btn--active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  // ---------- вид главной ----------

  // Вид ставит класс на body: «Осу» — main-osu (лесенка в osu.js),
  // «Карусель» — main-carousel (обложки в carousel.js); #home-screen
  // скрывается CSS-ом соответствующего вида. Выбор — в localStorage.
  function applyMainView(name) {
    mainView = VIEWS.indexOf(name) !== -1 ? name : 'cards';
    document.body.classList.toggle('main-osu', mainView === 'osu');
    document.body.classList.toggle('main-carousel', mainView === 'carousel');
    save(VIEW_KEY, mainView);
    syncViewButtons();
  }

  function syncViewButtons() {
    document.querySelectorAll('.theme-btn[data-view-value]').forEach((btn) => {
      const active = btn.getAttribute('data-view-value') === mainView;
      btn.classList.toggle('theme-btn--active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  // ---------- кнопка «Манта» ----------

  // Силуэт манта (один путь) — для SVG-фолбэка иконки, если нет assets/manta.png.
  const MANTA_PATH = 'M12 6c3-3 8-3 10 0-2 1-4 2-5 4l-5 8-5-8c-1-2-3-3-5-4 2-3 7-3 10 0z';

  function mantaSvgDataUri() {
    // SVG в <img> изолирован от CSS страницы, цвет вшиваем прямо в разметку.
    let fill = '#ff5500';
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      if (v) fill = v;
    } catch (_) { /* фолбэк */ }
    const shapes = [0, 1, 2].map((i) =>
      '<path d="' + MANTA_PATH + '" fill="' + fill + '" transform="translate(' + (i * 10) + ',0) scale(0.62)"/>').join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 24">' + shapes + '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function initManta() {
    const section = document.getElementById('manta-section');
    const btn = document.getElementById('manta-btn');
    const icon = document.getElementById('manta-icon');
    if (!section || !btn) return;
    section.hidden = false;
    if (icon) {
      // Если assets/manta.png нет — подставляем свою SVG-иконку (три силуэта).
      icon.addEventListener('error', function () {
        icon.src = mantaSvgDataUri();
        icon.hidden = false;
      });
      icon.addEventListener('load', function () { icon.hidden = false; });
    }
    btn.addEventListener('click', function () {
      playManta();
      // Боковые копии окна (main.js: «Манта») — если preload подключён.
      if (window.xsound && typeof window.xsound.toggleManta === 'function') {
        window.xsound.toggleManta();
      }
    });
  }

  // Отдельный Audio для /assets/manta.mp3; при ошибке загрузки — короткий
  // звук Web Audio. Два звука одновременно не играют.
  let mantaAudio = null;
  let mantaCtx = null;

  function playMantaWebAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!mantaCtx) mantaCtx = new Ctx();
      const ctx = mantaCtx;
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.12);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    } catch (_) { /* аудио недоступно */ }
  }

  function playManta() {
    // Каждый клик — заново с начала:currentTime = 0 перед play().
    if (!mantaAudio) {
      mantaAudio = new Audio('/assets/manta.mp3');
      mantaAudio.addEventListener('error', function () {
        const err = mantaAudio && mantaAudio.error;
        console.error('[XSOUND] manta.mp3 загрузить не удалось:',
          err ? 'code=' + err.code + ' ' + err.message : 'неизвестная ошибка');
        mantaAudio = null;
        playMantaWebAudio();
      });
    }
    mantaAudio.currentTime = 0;
    const p = mantaAudio.play();
    if (p && p.catch) p.catch(function (err) {
      console.error('[XSOUND] manta.mp3 не проиграть:', err && err.message);
      playMantaWebAudio();
    });
  }

  // ---------- боковая панель: вкладки «Треки» и «Настройки» ----------

  const PANEL_TAB_KEY = 'xsound.panelTab';

  function loadPanelTab() {
    try {
      return localStorage.getItem(PANEL_TAB_KEY) === 'settings' ? 'settings' : 'tracks';
    } catch (_) { return 'tracks'; }
  }

  let panelTab = loadPanelTab(); // последняя использованная вкладка

  function isPanelOpen() {
    return document.body.classList.contains('panel-open');
  }

  function selectPanelTab(name) {
    panelTab = name === 'settings' ? 'settings' : 'tracks';
    save(PANEL_TAB_KEY, panelTab);
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      const active = btn.getAttribute('data-panel-tab') === panelTab;
      btn.classList.toggle('drawer-tab--active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const tracksPane = document.getElementById('panel-tracks');
    const settingsPane = document.getElementById('panel-settings');
    if (tracksPane) tracksPane.hidden = panelTab !== 'tracks';
    if (settingsPane) settingsPane.hidden = panelTab !== 'settings';
  }

  function openPanel() {
    document.body.classList.add('panel-open');
    const drawer = document.getElementById('drawer');
    if (drawer) drawer.removeAttribute('aria-hidden');
    const gear = document.getElementById('settings-btn');
    if (gear) gear.setAttribute('aria-expanded', 'true');
    selectPanelTab(panelTab); // открывается последняя использованная вкладка
    syncThemeButtons();
    syncViewButtons();
    const toggle = document.getElementById('art-colors-toggle');
    if (toggle) toggle.checked = artColorsOn;
    const closeBtn = document.getElementById('settings-close');
    if (closeBtn) closeBtn.focus();
  }

  function closePanel() {
    document.body.classList.remove('panel-open');
    const drawer = document.getElementById('drawer');
    if (drawer) drawer.setAttribute('aria-hidden', 'true');
    const gear = document.getElementById('settings-btn');
    if (gear) gear.setAttribute('aria-expanded', 'false');
  }

  function setArtColors(on) {
    artColorsOn = Boolean(on);
    save(ART_KEY, artColorsOn ? '1' : '0');
    if (artColorsOn) {
      setAccentFromArtwork(lastArtwork);
    } else {
      extractEpoch++;
      lastColors = null;
      applyAccentVars(null);
    }
  }

  function wire() {
    const gear = document.getElementById('settings-btn');
    const closeBtn = document.getElementById('settings-close');
    const toggle = document.getElementById('art-colors-toggle');

    if (gear) gear.addEventListener('click', function () {
      if (isPanelOpen()) closePanel(); else openPanel();
    });
    if (closeBtn) closeBtn.addEventListener('click', closePanel);

    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.addEventListener('click', function () {
        selectPanelTab(btn.getAttribute('data-panel-tab'));
      });
    });

    // Клик вне панели закрывает её. Клик по самой шестерёнке обрабатывает
    // её собственный обработчик (переключение), его здесь пропускаем.
    document.addEventListener('click', function (e) {
      if (!isPanelOpen()) return;
      const drawer = document.getElementById('drawer');
      if (drawer && drawer.contains(e.target)) return;
      if (e.target.closest && e.target.closest('#settings-btn')) return;
      closePanel();
    });

    document.querySelectorAll('.theme-btn[data-theme-value]').forEach((btn) => {
      btn.addEventListener('click', function () {
        applyTheme(btn.getAttribute('data-theme-value'));
      });
    });

    document.querySelectorAll('.theme-btn[data-view-value]').forEach((btn) => {
      btn.addEventListener('click', function () {
        applyMainView(btn.getAttribute('data-view-value'));
      });
    });

    if (toggle) toggle.addEventListener('change', function () {
      setArtColors(toggle.checked);
    });

    // Esc закрывает панель; stopImmediatePropagation гасит и оставшийся
    // Escape, чтобы не возвращаться в лесенку/на главную (home.js).
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isPanelOpen()) {
        e.stopImmediatePropagation();
        closePanel();
      }
    }, true);

    // Смена трека от player.js: обновляем акцент из новой обложки.
    document.addEventListener('xsound:track', function (e) {
      const d = e.detail;
      lastArtwork = (d && d.artwork) ? d.artwork : '';
      setAccentFromArtwork(lastArtwork);
    });
  }

  function init() {
    if (theme !== 'cover') document.body.setAttribute('data-theme', theme);
    document.body.classList.toggle('main-osu', mainView === 'osu');
    document.body.classList.toggle('main-carousel', mainView === 'carousel');
    wire();
    initManta();
    syncThemeButtons();
    syncViewButtons();
    const toggle = document.getElementById('art-colors-toggle');
    if (toggle) toggle.checked = artColorsOn;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
