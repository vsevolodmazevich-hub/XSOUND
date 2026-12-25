// osu.js — XSOUND: вид главной «Осу».
//
// Альтернативный вид главного экрана (выбор в настройках: «Вид главной» —
// «Карточки» или «Осу», сохраняется в localStorage xsound.mainView, см. settings.js).
// При body.main-osu скрыт #home-screen и показывается #osu-screen: треки
// текущего плейлиста вертикальной «лесенкой» в правой части окна (ширина 60%).
//
// Геометрия: sel — номер выбранного трека, он всегда по центру по высоте.
// d = |i - sel|: высота строки 130 (d=0), 112 (d=1), 94 (d=2), далее 80 px;
// отступ слева 0, 32, 64, 96 px. top считается суммой высот от центральной
// строки вверх и вниз, между строками 2 px. Отрисовываются строки d <= 6.
//
// Управление: колесо мыши (не чаще раза в 80 мс) и стрелки вверх/вниз меняют
// sel на 1; клик по строке — sel = i и включить трек (window.XSound.playSoundById).
// Вся отрисовка текста — через textContent. Логика плеера не меняется:
// только чтение window.XSound.getSounds / playSoundById и событий документа.

(function () {
  'use strict';

  const WHEEL_THROTTLE_MS = 80;   // колесо — не чаще раза в 80 мс
  const MAX_D = 6;                // рисуем строки, у которых d <= 6
  const GAP = 2;                  // зазор между строками, px
  const POLL_MS = 1500;           // опрос списка треков, пока вид активен
  const HEIGHTS = [130, 112, 94]; // высота строки по d (d >= 3 — 80)
  const LEFTS = [0, 32, 64];      // отступ слева по d (d >= 3 — 96)
  const HEIGHT_FAR = 80;
  const LEFT_FAR = 96;

  let sounds = [];      // список треков текущего плейлиста виджета
  let sel = 0;          // номер выбранного трека — всегда по центру по высоте
  let listSig = '';     // подпись списка — перерисовка при смене треков
  let lastWheel = 0;    // момент последнего изменения sel колесом (троттлинг)
  let pollTimer = null;

  const els = {};       // заполняется в buildDom()
  const rows = new Map(); // индекс трека → элемент строки

  function heightOf(d) { return d < HEIGHTS.length ? HEIGHTS[d] : HEIGHT_FAR; }
  function leftOf(d) { return d < LEFTS.length ? LEFTS[d] : LEFT_FAR; }

  function isActive() {
    return document.body.classList.contains('main-osu') &&
      !document.body.classList.contains('karaoke-open');
  }

  // ---------- обложки ----------

  function notePlaceholder(cls) {
    const ph = document.createElement('div');
    ph.className = cls;
    ph.textContent = '♪';
    ph.setAttribute('aria-hidden', 'true');
    return ph;
  }

  // Кандидаты обложки — общая функция из player.js (window.XSound.pickCover).
  function coverCandidates(src) {
    return window.XSound && typeof window.XSound.pickCover === 'function'
      ? window.XSound.pickCover(src)
      : [];
  }

  // Изображение обложки с запасными вариантами; при полной неудаче — заглушка ♪.
  function makeCoverImg(candidates, onFail) {
    if (!candidates.length) { onFail(); return null; }
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    let index = 0;
    img.onerror = () => {
      index++;
      if (index < candidates.length) img.src = candidates[index];
      else onFail();
    };
    img.src = candidates[0];
    return img;
  }

  // ---------- строка ----------

  function buildRow(index) {
    const sound = sounds[index];
    const row = document.createElement('div');
    row.className = 'osu-row';
    row.tabIndex = -1;
    row.setAttribute('role', 'button');
    row.title = (sound && (sound.title || sound.permalink_url)) || '';

    // Фоновый слой: обложка этого трека, размытая и затемнённая.
    const bg = document.createElement('div');
    bg.className = 'osu-bg';
    bg.setAttribute('aria-hidden', 'true');
    const candidates = coverCandidates(sound);
    const bgImg = makeCoverImg(candidates, () => {
      bg.replaceChildren(notePlaceholder('osu-bg-ph'));
    });
    if (bgImg) bg.appendChild(bgImg);

    // Квадратная обложка слева: сторона = высота строки минус 20 px (см. osu.css).
    const cover = document.createElement('div');
    cover.className = 'osu-cover';
    cover.setAttribute('aria-hidden', 'true');
    const coverImg = makeCoverImg(candidates, () => {
      cover.replaceChildren(notePlaceholder('osu-ph'));
    });
    if (coverImg) cover.appendChild(coverImg);

    // Справа: название крупно, автор мельче; длинный текст — многоточие (osu.css).
    const texts = document.createElement('div');
    texts.className = 'osu-texts';
    const title = document.createElement('div');
    title.className = 'osu-title';
    title.textContent = (sound && sound.title) || (sound && sound.permalink_url) || 'Без названия';
    const artist = document.createElement('div');
    artist.className = 'osu-artist';
    artist.textContent = (sound && sound.user && sound.user.username) || '';
    texts.append(title, artist);

    row.append(bg, cover, texts);
    row.addEventListener('click', () => onRowClick(index));
    return row;
  }

  function onRowClick(index) {
    if (!sounds[index]) return;
    setSel(index); // sel = i
    // Включить трек — существующий публичный API плеера (не трогаем player.js).
    if (window.XSound && typeof window.XSound.playSoundById === 'function') {
      window.XSound.playSoundById(sounds[index].id, true);
    }
  }

  // ---------- геометрия ----------

  // T[k] — top строки со смещением k = i - sel от выбранной (T[0] — центральная).
  // Считается суммой высот: вниз T[k] = T[k-1] + высота(T[k-1]) + зазор,
  // вверх T[-k] = T[-(k-1)] - высота(-k) - зазор.
  function computeTops() {
    const T = new Map();
    const center = (els.ladder.clientHeight - HEIGHTS[0]) / 2;
    T.set(0, center);
    let downTop = center; // top строки смещения +(k-1)
    let upTop = center;   // top строки смещения -(k-1)
    for (let k = 1; k <= MAX_D; k++) {
      downTop = downTop + heightOf(k - 1) + GAP; // вниз: + высота предыдущей + зазор
      upTop = upTop - heightOf(k) - GAP;         // вверх: - высота текущей - зазор
      T.set(k, downTop);
      T.set(-k, upTop);
    }
    return T;
  }

  // Позиционирует строки в окне [sel-MAX_D, sel+MAX_D]: создаёт недостающие,
  // убирает лишние, выставляет top/height/left (переходы — в osu.css).
  function position() {
    const n = sounds.length;
    const lo = Math.max(0, sel - MAX_D);
    const hi = Math.min(n - 1, sel + MAX_D);

    for (const [index, el] of rows) {
      if (index < lo || index > hi) { el.remove(); rows.delete(index); }
    }
    if (!n) { renderEmpty(); return; }
    hideEmpty();

    const tops = computeTops();
    for (let i = lo; i <= hi; i++) {
      let el = rows.get(i);
      if (!el) { el = buildRow(i); rows.set(i, el); els.ladder.appendChild(el); }
      const d = Math.abs(i - sel);
      el.style.top = tops.get(i - sel) + 'px';
      el.style.height = heightOf(d) + 'px';
      el.style.left = leftOf(d) + 'px';
      el.classList.toggle('osu-row--sel', i === sel);
    }
  }

  function setSel(next) {
    const n = sounds.length;
    if (!n) return;
    const clamped = Math.max(0, Math.min(n - 1, next));
    if (clamped === sel) return;
    sel = clamped;
    position();
  }

  // ---------- пустой список ----------

  function renderEmpty() {
    if (els.empty) return;
    els.empty = document.createElement('div');
    els.empty.className = 'osu-empty';
    els.empty.textContent = 'Загрузите плейлист — треки появятся здесь лесенкой.';
    els.ladder.appendChild(els.empty);
  }

  function hideEmpty() {
    if (els.empty) { els.empty.remove(); els.empty = null; }
  }

  // ---------- список треков ----------

  // Подпись списка: по id треков. Меняется — перерисовываем строки.
  function signature(list) {
    return list.map((s) => (s && s.id != null ? s.id : '?')).join(',');
  }

  function syncList(list) {
    const sig = signature(list);
    if (sig === listSig) return;
    listSig = sig;
    sounds = Array.isArray(list) ? list : [];
    for (const el of rows.values()) el.remove();
    rows.clear();
    if (sel >= sounds.length) sel = Math.max(0, sounds.length - 1);
    position();
  }

  // Опрос widget.getSounds, пока вид «Осу» активен: список приходит не сразу,
  // плейлист можно загрузить снова. Без таймеров в фоне — наблюдатель
  // останавливает опрос, когда вид скрыт.
  function startPolling() {
    stopPolling();
    pollTimer = setInterval(() => {
      if (!isActive()) { stopPolling(); return; }
      if (window.XSound && typeof window.XSound.getSounds === 'function') {
        window.XSound.getSounds((list) => syncList(list));
      } else {
        syncList([]);
      }
    }, POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  // ---------- управление ----------

  function onWheel(e) {
    if (!isActive()) return;
    e.preventDefault(); // страница не прокручивается
    if (e.deltaY === 0) return;
    const now = Date.now();
    if (now - lastWheel < WHEEL_THROTTLE_MS) return; // не чаще раза в 80 мс
    lastWheel = now;
    setSel(sel + (e.deltaY > 0 ? 1 : -1));
  }

  function onKeydown(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (!isActive()) return;
    // Не перехватываем стрелки в полях ввода и при открытых настройках.
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const modal = document.getElementById('settings-modal');
    if (modal && modal.classList.contains('open')) return;
    e.preventDefault();
    setSel(sel + (e.key === 'ArrowDown' ? 1 : -1));
  }

  // Смена вида (body.main-osu) запускает/останавливает опрос списка.
  function watchBodyClass() {
    const observer = new MutationObserver(() => {
      if (isActive()) startPolling();
      else stopPolling();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // ---------- сборка DOM ----------

  function buildDom() {
    els.screen = document.createElement('div');
    els.screen.id = 'osu-screen';
    els.screen.setAttribute('aria-label', 'Вид главная «Осу»');

    els.ladder = document.createElement('div');
    els.ladder.id = 'osu-ladder';
    els.screen.appendChild(els.ladder);

    document.body.appendChild(els.screen);
  }

  function init() {
    buildDom();
    els.screen.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeydown);
    window.addEventListener('resize', () => { if (isActive()) position(); });
    watchBodyClass();
    if (isActive()) startPolling();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();