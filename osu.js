// osu.js — XSOUND: главный экран «Осу».
//
// Альтернативный вид главного экрана (выбор в настройках: «Вид главной» —
// «Карточки» или «Осу», сохраняется в localStorage xsound.mainView, см. settings.js).
// При body.main-osu скрыт #home-screen и показывается #osu-screen: треки
// текущего плейлиста вертикальной «лесенкой» в правой части окна (ширина 60%).
//
// Геометрия: pos — дробная позиция прокрутки. Колесо задаёт скорость
// прокрутки с инерцией: velocity += e.deltaY * 0.0022 (|velocity| <= 0.6).
// Каждый кадр: dt = время кадра / 16.7; pos += velocity * dt;
// velocity *= 0.92^dt. Когда |velocity| < 0.03 — плавно доводка pos
// до ближайшего трека: pos += (round(pos) - pos) * 0.12 * dt. pos в
// границах списка, на краю velocity = 0. Стрелки ↑/↓ двигают target
// ровно на один трек (та же плавная доводка). d = |i - pos| (дробное):
// высота строки интерполируется по таблице 170 (d=0), 144 (d=1),
// 122 (d=2), далее 104 px, все умноженные на k = clamp(innerHeight/900,
// 0.7, 1.2) (пересчитывается при resize); отступ слева 0, 32, 64, 96 px. top строки = центр лесенки + знаковое накопленное смещение S(|k|)
// (S — кумулятивная трапеция высот с зазором 2 px; при целых pos совпадает
// со старой раскладкой). Отрисовываются строки d <= 6 (+1 запас).
//
// Управление: колесо мыши (инерция velocity); стрелки вверх/вниз двигают
// ровно на один трек; клик по строке —
// playSoundById и плавная доводка pos до i. Вся отрисовка текста — через
// textContent. Логика плеера не меняется: только чтение window.XSound.
//
// Метка-кэш: title/автор/обложка сохраняются в localStorage по ссылке
// плейлиста (ключ xsound.trackMeta.<url>); после загрузки плейлиста
// показываем из кэша сразу и добираем данные виджета каждые 1.5 с
// (до 20 раз), пока у всех треков нет title. Объединение по id: пустые
// значения не затирают полученные; ответы от предыдущего плейлиста
// игнорируются.

(function () {
  'use strict';

  const WHEEL_VELOCITY = 0.0022;  // velocity += e.deltaY * WHEEL_VELOCITY
  const MAX_VELOCITY = 0.6;        // |velocity| не больше этого значения
  const SNAP_VELOCITY = 0.03;      // ниже — плавно доводим pos до трека
  const MAX_D = 6;                // рисуем строки, у которых d <= 6
  const GAP = 2;                  // зазор между строками, px
  const POLL_MS = 1500;           // опрос списка треков, пока вид активен
  const META_POLL_MAX = 20;       // максимум попыток добора метаданных (1.5 с)
  const META_PARALLEL = 2;        // не больше META_PARALLEL запросов /meta одновременно
  const META_429_WAIT = 30000;   // при 429 подождать 30 секунд
  const META_ERR_WAIT = 60000;   // при прочей ошибке не повторять сразу (60 с)
  const HEIGHTS = [170, 144, 122]; // высота строки по d (d >= 3 — HEIGHT_FAR)
  const LEFTS = [0, 32, 64];      // отступ слева по d (d >= 3 — 96)
  const HEIGHT_FAR = 104;
  const LEFT_FAR = 96;

  let sounds = [];      // список треков текущего плейлиста виджета
  let pos = 0;           // дробная позиция прокрутки
  let target = 0;        // целевая позиция (в треках) — прокрутка идёт к ней
  let rafId = null;      // id requestAnimationFrame-цикла (null — выключен)
  let listSig = '';     // подпись списка — перерисовка при смене треков
  let velocity = 0;       // скорость прокрутки (в треках за кадр 16.7 мс)
  let settling = false;   // идёт плавная доводка pos до целого трека
  let lastFrame = 0;      // момент предыдущего кадра rAF (для dt)
  let layoutK = 1;        // масштаб высот плиток: clamp(innerHeight/900, 0.7, 1.2)
  let pollTimer = null;
  let metaPollTimer = null;
  let playlistUrl = '';  // ссылка текущего плейлиста (для кэша метаданных)
  let metaCache = null;  // {id: {title, artist, cover}} — кэш по ссылке плейлиста
  let desiredId = null;  // id играющего трека виджета (ждёт загрузки списка)
  let lastTrackId = null; // id уже отцентрованного трека (не дёргать повторно)

  // Анимация: клик по строке → анимация → экран плеера
  let animating = false;        // анимация идёт (строки заблокированы)
  let lastClickedIndex = -1;    // индекс строки, по которой кликнули
  let clickAnimationTimer = null;

  // Добор названий через /meta?id= (oembed): очередь и защита от спама.
  const metaById = loadJsonLocal('xsound.meta.byId') || {}; // глобальный кэш по id
  const metaQueue = [];                 // id, ожидающие запроса (видимые — в начале)
  const metaQueued = new Set();         // id уже в очереди
  const metaInFlight = new Set();       // id с идущим запросом
  const metaBlockedUntil = {};           // id -> момент, до которого не повторять
  const metaRetryTimers = new Set();    // id с запланированным возвратом в очередь
  let metaActive = 0;                   // число идущих запросов
  const metaDone = loadJsonLocal('xsound.meta.done') || {}; // id уже опрошены /meta (успешный ответ)
  const metaListeners = new Set();      // подписчики на изменение метаданных (osu.js и carousel.js общие)

  function loadJsonLocal(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v && typeof v === 'object' ? v : null;
    } catch (_) { return null; }
  }

  const els = {};       // заполняется в buildDom()
  const rows = new Map(); // индекс трека → элемент строки
  let sideListSig = '';  // подпись списка сохранённых плейлистов (для отрисовки)
  let plListOpen = false; // полоса плейлистов: список открыт

  // Интерполяция по дробному d: таблица узлов [0,1,2,...], далее — дальнее
  // значение. heightAt(1) === HEIGHTS[1] — на целых совпадает со старой таблицей.
  function tableAt(table, far, t) {
    if (t <= 0) return table[0];
    const i = Math.floor(t);
    if (i >= table.length - 1) return far;
    const f = t - i;
    return table[i] + (table[i + 1] - table[i]) * f;
  }
  function heightOf(d) { return tableAt(HEIGHTS, HEIGHT_FAR, d) * layoutK; }
  function leftOf(d) { return tableAt(LEFTS, LEFT_FAR, d); }

  // S(k) — накопленное смещение k строк от центра: кумулятивная
  // трапеция (heightAt + GAP) по k. Пересчитывается при смене layoutK
  // (resize окна).
  let Snode = [0]; // Snode[k] = S(k) для целых k = 0..MAX_D+1
  function rebuildSnode() {
    Snode = [0];
    for (let k = 1; k <= MAX_D + 1; k++) {
      Snode[k] = Snode[k - 1] + (heightOf(k - 1) + heightOf(k)) / 2 + GAP;
    }
  }
  function Sfrac(t) {
    if (t <= 0) return 0;
    const i = Math.floor(t);
    if (i >= Snode.length - 1) {
      // За пределами таблицы высота постоянна (HEIGHT_FAR): S линейна.
      return Snode[Snode.length - 1] + (HEIGHT_FAR * layoutK + GAP) * (t - (Snode.length - 1));
    }
    const f = t - i;
    return Snode[i] + (heightOf(i) + heightOf(t)) / 2 * f + GAP * f;
  }

  // Класс body.view-osu: лесенка реально показана. Ставится/снимается
  // в watchBodyClass() — единственный источник для CSS (osu.css): при
  // body.view-osu панель .row.controls фиксируется по центру внизу окна.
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

  // Сведения о треке: виджет + метакэш localStorage (объединены).
  function metaFor(sound) {
    const m = (sound && sound.id != null && metaCache ? metaCache[sound.id] : null)
      || (sound && sound.id != null ? metaById[sound.id] : null);
    return {
      title: (sound && sound.title) || (m && m.title) || '',
      artist: (sound && sound.user && sound.user.username) || (m && m.artist) || '',
      cover: (m && m.cover) || '',
    };
  }

  // ---------- добор названий через /meta?id= ----------

  // Из oembed title часто выглядит как «Название by Автор»: убираем хвост.
  function stripByAuthor(title, author) {
    if (!title || !author) return title;
    const suffix = ' by ' + author;
    if (title.length > suffix.length &&
        title.toLowerCase().endsWith(suffix.toLowerCase())) {
      return title.slice(0, title.length - suffix.length).trim();
    }
    return title;
  }

  function hasTitle(id) {
    return Boolean((metaById[id] && metaById[id].title) ||
      (metaCache && metaCache[id] && metaCache[id].title));
  }

  // Условие «Осу»: трек ещё не опрошен /meta и нет названия в кэше.
  function needsTitle(sound) {
    return Boolean(sound && sound.id != null && !metaDone[sound.id] && !hasTitle(sound.id));
  }

  // Сохраняет ответ /meta: глобальный кэш по id + кэш текущего плейлиста.
  function saveMeta(id, data) {
    const title = stripByAuthor(String(data.title || ''), String(data.author_name || ''));
    const entry = metaById[id] || (metaById[id] = {});
    if (title && !entry.title) entry.title = title;
    if (data.author_name && !entry.artist) entry.artist = String(data.author_name);
    if (data.thumbnail_url && !entry.cover) entry.cover = String(data.thumbnail_url);
    try { localStorage.setItem('xsound.meta.byId', JSON.stringify(metaById)); } catch (_) {}
    if (playlistUrl && metaCache) {
      const m = metaCache[id] || (metaCache[id] = {});
      if (entry.title && !m.title) m.title = entry.title;
      if (entry.artist && !m.artist) m.artist = entry.artist;
      if (entry.cover && !m.cover) m.cover = entry.cover;
      try {
        localStorage.setItem(metaKey(playlistUrl), JSON.stringify(metaCache));
      } catch (_) {}
    }
    metaListeners.forEach((cb) => { try { cb(id, data); } catch (_) {} });
    refreshRows();
  }

  function metaRequest(id) {
    if (metaInFlight.has(id)) return;
    if (metaBlockedUntil[id] && metaBlockedUntil[id] > Date.now()) {
      // Заблокирован: после разблокировки возвращаем трек в очередь.
      scheduleMetaRetry(id, metaBlockedUntil[id] - Date.now() + 100);
      return;
    }
    metaInFlight.add(id);
    metaActive++;
    fetch('/meta?id=' + encodeURIComponent(id))
      .then((res) => {
        if (res.status === 429) {
          metaBlockedUntil[id] = Date.now() + META_429_WAIT;
          return null;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        metaDone[id] = 1;
        try { localStorage.setItem('xsound.meta.done', JSON.stringify(metaDone)); } catch (_) {}
        if (data.title || data.author_name || data.thumbnail_url) saveMeta(id, data);
      })
      .catch(() => {
        // Не повторяем сразу: пауза перед следующей попыткой.
        metaBlockedUntil[id] = Date.now() + META_ERR_WAIT;
      })
      .then(() => {
        metaInFlight.delete(id);
        metaActive--;
        pumpMeta();
      });
  }

  // Достаёт из очереди не больше META_PARALLEL запросов одновременно.
  function scheduleMetaRetry(id, delay) {
    if (metaRetryTimers.has(id)) return;
    metaRetryTimers.add(id);
    setTimeout(() => {
      metaRetryTimers.delete(id);
      delete metaBlockedUntil[id];
      queueMissingMeta();
    }, delay);
  }

  function pumpMeta() {
    while (metaActive < META_PARALLEL && metaQueue.length) {
      const id = metaQueue.shift();
      metaQueued.delete(id);
      metaRequest(id);
    }
  }

  // Ставит в очередь треки без метаданных: сначала ближайшие к центру
  // (target), затем остальные. list/center — параметры (карусель передаёт
  // свой список и позицию); need(sound) — условие добора (по умолчанию
  // needsTitle). Пустой ответ кэш не затирает. Не больше META_PARALLEL
  // запросов одновременно — общий счётчик metaActive.
  function queueMissingMeta(list, center, need) {
    const arr = Array.isArray(list) ? list : sounds;
    const c = center == null ? target : center;
    const needFn = typeof need === 'function' ? need : needsTitle;
    const missing = [];
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      if (!s || s.id == null || metaDone[s.id]) continue;
      if (!needFn(s)) continue;
      missing.push({ id: String(s.id), d: Math.abs(i - c) });
    }
    missing.sort((a, b) => a.d - b.d);
    for (const m of missing) {
      if (!metaQueued.has(m.id) && !metaInFlight.has(m.id)) {
        metaQueued.add(m.id);
        metaQueue.push(m.id);
      }
    }
    pumpMeta();
  }

  function buildRow(index) {
    const sound = sounds[index];
    const meta = metaFor(sound);
    const row = document.createElement('div');
    row.className = 'osu-row';
    row.tabIndex = -1;
    row.setAttribute('role', 'button');
    row.title = meta.title || (sound && sound.permalink_url) || '';

    // Фоновый слой: обложка этого трека, размытая и затемнённая.
    const bg = document.createElement('div');
    bg.className = 'osu-bg';
    bg.setAttribute('aria-hidden', 'true');
    let candidates = coverCandidates(sound);
    if (meta.cover) {
      // обложка из кэша /meta тоже проходит через bigArt → -t500x500
      const big = window.XSound && typeof window.XSound.bigArt === 'function'
        ? window.XSound.bigArt(String(meta.cover)) : String(meta.cover);
      if (candidates.indexOf(big) === -1) candidates = [big].concat(candidates);
    }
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
    title.textContent = meta.title || (sound && sound.permalink_url) || 'Без названия';
    const artist = document.createElement('div');
    artist.className = 'osu-artist';
    artist.textContent = meta.artist || '';
    texts.append(title, artist);

    row.append(bg, cover, texts);
    row.addEventListener('click', () => onRowClick(index));
    return row;
  }

  // Клик по строке: трек включается (плеер не трогаем), выбранная строка
  // чуть увеличивается, остальные уезжают вправо и гаснут за 0.35 с, затем
  // открывается экран плеера (body.karaoke-open). Лесенка доводится до
  // кликнутого трека (target = i), чтобы возврат возвращал на него же.
  function onRowClick(index) {
    if (!sounds[index]) return;

    // 1. Включить именно этот трек (публичный API плеера, логика не меняется)
    if (window.XSound && typeof window.XSound.playSoundById === 'function') {
      window.XSound.playSoundById(sounds[index].id, true);
    }

    // 2. Доводка лесенки к кликнутому треку (плавная, как при прокрутке)
    target = clampTarget(index);
    ensureLoop();

    // 3. Анимация исчезновения лесенки, затем экран плеера
    if (animating) return;
    animating = true;
    lastClickedIndex = index;
    animateLadderClick(index);
    clickAnimationTimer = setTimeout(() => {
      clickAnimationTimer = null;
      document.body.classList.add('karaoke-open');
    }, 350);
  }

  // Выбранная строка чуть увеличивается; остальные уезжают вправо и гаснут
  // (переходы 0.35 с — инлайн, чтобы не мешать обычным переходам строк).
  function animateLadderClick(index) {
    for (const [i, el] of rows) {
      el.style.transition = 'transform 0.35s ease-out, opacity 0.35s ease-out';
      if (i === index) {
        el.style.transform = 'scale(1.05)';
        el.style.opacity = '1';
      } else {
        el.style.transform = 'translateX(140px)';
        el.style.opacity = '0';
      }
    }
  }

  // Возврат лесенки: строки плавно возвращаются на место обратной анимацией.
  // Вызывается при снятии body.karaoke-open (кнопка «назад» или Esc).
  function resetAnimation() {
    if (clickAnimationTimer) {
      clearTimeout(clickAnimationTimer);
      clickAnimationTimer = null;
    }
    for (const el of rows.values()) {
      el.style.transition = 'transform 0.35s ease-out, opacity 0.35s ease-out';
      el.style.transform = '';
      el.style.opacity = '';
    }
    animating = false;
    lastClickedIndex = -1;
    setTimeout(() => {
      for (const el of rows.values()) el.style.transition = '';
    }, 350);
  }

  // ---------- геометрия ----------

  // Позиционирует строки вокруг дробного pos: создаёт недостающие, убирает
  // лишние, выставляет top/height/left/фильтр/размытие. Элементы строк не
  // пересоздаются каждый кадр — только их стили.
  function position() {
    const n = sounds.length;
    if (!n) { renderEmpty(); return; }
    hideEmpty();

    const lo = Math.max(0, Math.floor(pos) - MAX_D);
    const hi = Math.min(n - 1, Math.ceil(pos) + MAX_D);

    for (const [index, el] of rows) {
      if (index < lo || index > hi) { el.remove(); rows.delete(index); }
    }

    const mid = els.ladder.clientHeight / 2; // центр лесенки по высоте
    for (let i = lo; i <= hi; i++) {
      let el = rows.get(i);
      if (!el) { el = buildRow(i); rows.set(i, el); els.ladder.appendChild(el); }
      const k = i - pos;            // знаковое смещение от позиции (дробное)
      const d = Math.abs(k);        // расстояние до позиции
      const h = heightOf(d);
      const y = mid + Math.sign(k) * Sfrac(d); // центр строки
      el.style.top = (y - h / 2) + 'px';
      el.style.height = h + 'px';
      el.style.left = leftOf(d) + 'px';
      el.style.filter = 'brightness(' + Math.max(0.45, 1 - d * 0.15).toFixed(3) + ')';
      // Размытие дальних строк: выше центра — у верхнего края, ниже — у нижнего.
      // Псевдоэлемент ::after (osu.css) с backdrop-filter и mask-image.
      el.classList.toggle('osu-row--sel', d < 0.5);
      el.classList.toggle('osu-row--blur-top', k < -0.5);
      el.classList.toggle('osu-row--blur-bottom', k > 0.5);
    }
  }

  // ---------- добавление плейлиста (общая форма: панель слева и пустой экран) ----------

  // Форма «ссылка + кнопка Загрузить». Загрузка — существующая функция
  // window.XSPlaylists.load (home.js → window.XSound.loadPlaylist),
  // тот же localStorage xsound.playlists — логика не дублируется.
  function buildAddForm(onDone) {
    const form = document.createElement('div');
    form.className = 'osu-add-form';
    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'osu-url-input';
    input.placeholder = 'Ссылка на плейлист SoundCloud';
    input.setAttribute('aria-label', 'Ссылка на плейлист');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'glass-btn osu-load-btn';
    btn.textContent = 'Загрузить';
    const load = () => {
      const url = input.value.trim();
      if (!url) { input.focus(); return; }
      if (window.XSPlaylists && typeof window.XSPlaylists.load === 'function') {
        window.XSPlaylists.load(url);
      }
      input.value = '';
      if (onDone) onDone();
    };
    btn.addEventListener('click', load);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); load(); }
      if (e.key === 'Escape') { e.stopPropagation(); }
    });
    form.append(input, btn);
    return form;
  }

  // ---------- метакэш: title/автор/обложка по ссылке плейлиста ----------

  function metaKey(url) { return 'xsound.trackMeta.' + url; }

  function loadMeta(url) {
    try {
      const obj = JSON.parse(localStorage.getItem(metaKey(url)) || '{}');
      return obj && typeof obj === 'object' ? obj : {};
    } catch (_) { return {}; }
  }

  // Объединение по id: пустые значения не затирают уже полученные.
  function mergeMeta(url, list) {
    if (!url || !Array.isArray(list)) return false;
    const cache = loadMeta(url);
    let changed = false;
    for (const s of list) {
      if (!s || s.id == null) continue;
      const cur = cache[s.id] || (cache[s.id] = {});
      if (s.title && !cur.title) { cur.title = String(s.title); changed = true; }
      const artist = s.user && s.user.username;
      if (artist && !cur.artist) { cur.artist = String(artist); changed = true; }
      const art = s.artwork_url || (s.user && s.user.avatar_url);
      if (art && !cur.cover) { cur.cover = String(art); changed = true; }
    }
    if (changed) {
      try { localStorage.setItem(metaKey(url), JSON.stringify(cache)); } catch (_) {}
    }
    return changed;
  }

  function allHaveTitles(list) {
    return Array.isArray(list) && list.length > 0 && list.every((s) => s && s.title);
  }

  // Пересоздать строки (после обновления метакэша).
  function refreshRows() {
    for (const el of rows.values()) el.remove();
    rows.clear();
    position();
  }

  // После загрузки плейлиста: widget.getSounds каждые 1.5 с (до 20 раз),
  // пока у всех треков нет title. Ответы от предыдущего плейлиста игнорируем.
  function startMetaPolling() {
    stopMetaPolling();
    const url = playlistUrl;
    if (!url) return;
    let attempts = 0;
    const tickMeta = () => {
      attempts++;
      if (playlistUrl !== url) { stopMetaPolling(); return; }
      if (window.XSound && typeof window.XSound.getSounds === 'function') {
        window.XSound.getSounds((list) => {
          if (playlistUrl !== url) return; // ответ предыдущего плейлиста
          const changed = mergeMeta(url, list);
          if (changed) refreshRows();
          if (allHaveTitles(list) || attempts >= META_POLL_MAX) stopMetaPolling();
        });
      } else if (attempts >= META_POLL_MAX) {
        stopMetaPolling();
      }
    };
    tickMeta();
    metaPollTimer = setInterval(tickMeta, POLL_MS);
  }

  function stopMetaPolling() {
    if (metaPollTimer) { clearInterval(metaPollTimer); metaPollTimer = null; }
  }

  // Смена плейлиста (событие xsound:track от player.js): новый кэш, сброс
  // прокрутки, запуск добора названий. Обложка играющего трека обновляется
  // при каждом событии (playlistUrl может не меняться — трек другой).
  function onTrackEvent(e) {
    const d = e.detail;
    updateNowCover(d);
    if (!d || d.id == null) return;
    // Новый играющий трек (дальше/назад/конец песни): центрируем его.
    // Повторные события с тем же id позицию не трогаем — пока пользователь
    // сам листает, ничего не дёргаем.
    if (d.id !== lastTrackId) {
      lastTrackId = d.id;
      desiredId = d.id;
      centerOnCurrent();
    }
    if (!d.playlistUrl || d.playlistUrl === playlistUrl) return;
    playlistUrl = d.playlistUrl;
    metaCache = loadMeta(playlistUrl);
    // Подтягиваем уже известные названия по id (кэш переживает смену плейлиста).
    for (const id of Object.keys(metaById)) {
      const m = metaById[id];
      const cur = metaCache[id] || (metaCache[id] = {});
      if (m.title && !cur.title) cur.title = m.title;
      if (m.artist && !cur.artist) cur.artist = m.artist;
      if (m.cover && !cur.cover) cur.cover = m.cover;
    }
    velocity = 0;
    settling = false;
    refreshRows();
    centerOnCurrent();
    startMetaPolling();
  }

  // ---------- привязка позиции к играющему треку виджета ----------

  function indexOfId(id) {
    for (let i = 0; i < sounds.length; i++) {
      if (sounds[i] && sounds[i].id === id) return i;
    }
    return -1;
  }

  // Ставит pos и target сразу на трек с id (без прокрутки от начала).
  // Работает и на паузе. Если списка ещё нет — запоминает id и применит
  // его в syncList, когда трек появится; выбор на 0 не сбрасывается.
  function centerOnCurrent() {
    if (desiredId == null) return;
    const i = indexOfId(desiredId);
    if (i < 0) return;
    desiredId = null;
    velocity = 0;
    settling = false;
    pos = i;
    target = i;
    position();
  }

  // При показе вида спрашиваем плеер, какой трек играет, и ставим позицию
  // на него. Источник истины — XSound.getCurrentTrack (player.js): там
  // поиск по id, индекс — только запасной вариант.
  function alignToCurrent() {
    if (!window.XSound || typeof window.XSound.getCurrentTrack !== 'function') return;
    window.XSound.getCurrentTrack((cur) => {
      if (!cur) return;
      if (cur.id != null) {
        lastTrackId = cur.id;
        desiredId = cur.id;
        centerOnCurrent();
      } else if (cur.index >= 0 && cur.index < sounds.length) {
        // Запасной путь: id нет, но индекс известен — центрируем и запоминаем его.
        const id = sounds[cur.index] && sounds[cur.index].id;
        lastTrackId = id == null ? lastTrackId : id;
        desiredId = id == null ? null : id;
        velocity = 0;
        settling = false;
        pos = cur.index;
        target = cur.index;
        position();
      }
    });
  }

  // ---------- полоса плейлистов (над панелью плеера) ----------

  function savedPlaylists() {
    return window.XSPlaylists && typeof window.XSPlaylists.list === 'function'
      ? window.XSPlaylists.list() : [];
  }

  // Название текущего плейлиста: из сохранённых по ссылке, иначе — ссылка.
  function currentPlaylistName() {
    if (!playlistUrl) return 'Плейлисты';
    const entry = savedPlaylists().find((p) => p && p.url === playlistUrl);
    return (entry && entry.title) || playlistUrl;
  }

  function renderPlBar() {
    if (!els.plName) return;
    const name = currentPlaylistName();
    if (els.plName.textContent !== name) els.plName.textContent = name;
    const list = savedPlaylists();
    const sig = list.map((p) => p && p.url).join('|');
    if (sig === sideListSig && list.length) return;
    sideListSig = sig;
    els.plList.replaceChildren();
    for (const entry of list) {
      if (!entry || !entry.url) continue;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'osu-pl-item glass-btn';
      item.textContent = entry.title || entry.url;
      item.title = entry.url;
      item.addEventListener('click', () => {
        if (window.XSPlaylists && typeof window.XSPlaylists.load === 'function') {
          window.XSPlaylists.load(entry.url);
        }
        closePlList();
      });
      els.plList.appendChild(item);
    }
    // Последняя строка списка: «+ Добавить плейлист» → поле ссылки.
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'osu-pl-item glass-btn';
    add.textContent = '+ Добавить плейлист';
    add.addEventListener('click', (e) => {
      e.stopPropagation(); // клик вне списка закрывает его — этот не должен
      els.plAddForm.hidden = !els.plAddForm.hidden;
      if (!els.plAddForm.hidden) {
        const input = els.plAddForm.querySelector('input');
        if (input) input.focus();
      }
    });
    els.plList.appendChild(add);
    els.plList.appendChild(els.plAddForm);
  }

  function closePlList() {
    plListOpen = false;
    if (els.plList) els.plList.hidden = true;
    if (els.plArrow) els.plArrow.textContent = '▾';
    if (els.plAddForm) els.plAddForm.hidden = true;
  }

  function togglePlList() {
    plListOpen = !plListOpen;
    if (!els.plList) return;
    els.plList.hidden = !plListOpen;
    if (els.plArrow) els.plArrow.textContent = plListOpen ? '▴' : '▾';
    if (plListOpen) renderPlBar();
  }

  // ---------- обложка играющего трека (левый верхний угол) ----------

  // Обновляется событием xsound:track (player.js шлёт его при смене трека).
  // Нет обложки — заглушка ♪.
  function updateNowCover(d) {
    if (!els.nowCoverBox) return;
    const title = (d && d.title) || '';
    const artist = (d && d.artist) || '';
    if (els.nowTitle) els.nowTitle.textContent = title || 'Без названия';
    if (els.nowArtist) els.nowArtist.textContent = artist;
    const candidates = coverCandidates(d && d.artwork);
    const img = makeCoverImg(candidates, () => {
      els.nowCoverBox.replaceChildren(notePlaceholder('osu-ph'));
    });
    if (img) els.nowCoverBox.replaceChildren(img);
  }

  // ---------- пустой список ----------

  // Плейлистов нет — вместо надписи показываем по центру форму
  // «ссылка + Загрузить»; есть — короткая подсказка.
  function renderEmpty() {
    if (els.empty) return;
    els.empty = document.createElement('div');
    els.empty.className = 'osu-empty';
    if (!savedPlaylists().length) {
      els.empty.appendChild(buildAddForm(refreshEmpty));
    } else {
      els.empty.textContent = 'Выберите плейлист на полосе слева — треки появятся здесь лесенкой.';
    }
    els.ladder.appendChild(els.empty);
  }

  function hideEmpty() {
    if (els.empty) { els.empty.remove(); els.empty = null; }
  }

  function refreshEmpty() {
    hideEmpty();
    if (!sounds.length) renderEmpty();
  }

  // ---------- список треков ----------

  // Подпись списка: по id треков. Меняется — перерисовываем строки.
  function signature(list) {
    return list.map((s) => (s && s.id != null ? s.id : '?')).join(',');
  }

  function clampTarget(t) {
    return Math.max(0, Math.min(Math.max(0, sounds.length - 1), t));
  }

  function syncList(list) {
    const sig = signature(list);
    if (sig === listSig) return;
    listSig = sig;
    sounds = Array.isArray(list) ? list : [];
    for (const el of rows.values()) el.remove();
    rows.clear();
    // Список мог догрузиться: если ждали играющий трек — ставим на него
    // сейчас (пункт «если список ещё не загрузился»).
    if (desiredId != null && indexOfId(desiredId) >= 0) {
      lastTrackId = desiredId;
      desiredId = null;
      velocity = 0;
      settling = false;
      pos = indexOfId(lastTrackId);
      target = pos;
    }
    pos = Math.max(0, Math.min(sounds.length - 1, pos));
    target = clampTarget(target);
    position();
    queueMissingMeta();
  }

  // Опрос widget.getSounds, пока вид «Осу» активен: список приходит не сразу,
  // плейлист можно загрузить снова. Без таймеров в фоне — наблюдатель
  // останавливает опрос, когда вид скрыт.
  function startPolling() {
    stopPolling();
    renderPlBar();
    pollTimer = setInterval(() => {
      if (!isActive()) { stopPolling(); return; }
      renderPlBar();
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
    // Инерция: скорость растёт от deltaY, не больше MAX_VELOCITY по модулю.
    velocity += e.deltaY * WHEEL_VELOCITY;
    if (velocity > MAX_VELOCITY) velocity = MAX_VELOCITY;
    if (velocity < -MAX_VELOCITY) velocity = -MAX_VELOCITY;
    target = null; // колесо отменяет доводку к target (стрелки)
    settling = false;
    ensureLoop();
  }

  function onKeydown(e) {
    if (e.key === 'Escape' && plListOpen) { closePlList(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (!isActive()) return;
    // Не перехватываем стрелки в полях ввода и при открытой боковой панели.
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.body.classList.contains('panel-open')) return;
    e.preventDefault();
    // Стрелка двигает ровно на один трек — плавно, как и инерция.
    const base = target != null ? Math.round(target) : Math.round(pos);
    target = clampTarget(base + (e.key === 'ArrowDown' ? 1 : -1));
    velocity = 0;
    settling = false;
    ensureLoop();
  }

  // ---------- цикл requestAnimationFrame (инерция) ----------

  function ensureLoop() {
    if (rafId == null) rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = null;
    if (!isActive()) {
      pos = Math.max(0, Math.min(Math.max(0, sounds.length - 1), Math.round(pos)));
      target = null;
      velocity = 0;
      settling = false;
      lastFrame = 0;
      position();
      return;
    }

    // dt = время кадра / 16.7 (нормируем к 60 кадрам/с).
    const dt = lastFrame ? Math.min((now - lastFrame) / 16.7, 4) : 1;
    lastFrame = now;
    const maxPos = Math.max(0, sounds.length - 1);
    let keep = false;

    if (target != null) {
      // Доводка к целевому треку (стрелки): та же плавность 0.12/кадр.
      pos += (target - pos) * 0.12 * dt;
      if (Math.abs(target - pos) < 0.001) { pos = target; target = null; }
      else keep = true;
    } else if (velocity !== 0 || settling) {
      pos += velocity * dt;
      velocity *= Math.pow(0.92, dt);
      if (pos <= 0) { pos = 0; velocity = 0; settling = false; }
      else if (pos >= maxPos) { pos = maxPos; velocity = 0; settling = false; }
      if (Math.abs(velocity) < SNAP_VELOCITY) settling = true;
      if (settling) {
        // Плавно доводим pos до ближайшего трека.
        const r = Math.max(0, Math.min(maxPos, Math.round(pos)));
        pos += (r - pos) * 0.12 * dt;
        if (Math.abs(r - pos) < 0.001) { pos = r; velocity = 0; settling = false; }
        else keep = true;
      } else if (velocity !== 0) {
        keep = true;
      }
    }
    position();
    if (keep) ensureLoop();
    else lastFrame = 0;
  }

  // Смена вида (body.main-osu) запускает/останавливает опрос списка;
  // снятие body.karaoke-open (кнопка «назад» или Esc) запускает обратную
  // анимацию лесенки — возврат на тот же трек.
  function watchBodyClass() {
    let wasKaraoke = false;
    let wasActive = false;
    const sync = () => {
      const kar = document.body.classList.contains('karaoke-open');
      if (kar !== wasKaraoke) {
        wasKaraoke = kar;
        if (!kar && animating) resetAnimation();
      }
      // body.view-osu — только когда лесенка показана: ставится при
      //isActive(), снимается при переходе в плеер/другие виды.
      document.body.classList.toggle('view-osu', isActive());
      if (isActive()) {
        if (!wasActive) alignToCurrent(); // каждый показ вида — на играющий трек
        wasActive = true;
        startPolling();
      } else {
        wasActive = false;
        stopPolling();
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // ---------- сборка DOM ----------

  function buildDom() {
    els.screen = document.createElement('div');
    els.screen.id = 'osu-screen';
    els.screen.setAttribute('aria-label', 'Вид главная «Осу»');

    // Обложка играющего трека: левый верхний угол (стили — osu.css,
    // только при body.view-osu). Название и автор — в одну строку.
    els.nowCover = document.createElement('div');
    els.nowCover.id = 'osu-now';
    els.nowCoverBox = document.createElement('div');
    els.nowCoverBox.className = 'osu-now-cover';
    els.nowCoverBox.appendChild(notePlaceholder('osu-ph'));
    const nowInfo = document.createElement('div');
    nowInfo.className = 'osu-now-info';
    els.nowTitle = document.createElement('span');
    els.nowTitle.className = 'osu-now-title';
    els.nowArtist = document.createElement('span');
    els.nowArtist.className = 'osu-now-artist';
    nowInfo.append(els.nowTitle, els.nowArtist);
    els.nowCover.append(els.nowCoverBox, nowInfo);

    // Полоса плейлистов над панелью плеера: название + стрелка; список
    // открывается вверх, последняя строка — «+ Добавить плейлист».
    els.plBar = document.createElement('div');
    els.plBar.id = 'osu-plbar';
    els.plBtn = document.createElement('button');
    els.plBtn.type = 'button';
    els.plBtn.className = 'osu-plbar-btn';
    els.plName = document.createElement('span');
    els.plName.className = 'osu-plbar-name';
    els.plName.textContent = 'Плейлисты';
    els.plArrow = document.createElement('span');
    els.plArrow.className = 'osu-plbar-arrow';
    els.plArrow.textContent = '▾';
    els.plBtn.append(els.plName, els.plArrow);
    els.plList = document.createElement('div');
    els.plList.id = 'osu-pllist';
    els.plList.hidden = true;
    els.plAddForm = document.createElement('div');
    els.plAddForm.className = 'osu-add-form';
    els.plAddForm.hidden = true;
    els.plAddForm.appendChild(buildAddForm(() => {
      closePlList();
      renderPlBar();
      refreshEmpty();
    }));
    els.plBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePlList(); });
    els.plList.addEventListener('click', (e) => e.stopPropagation());
    els.plBar.append(els.plBtn, els.plList);

    els.ladder = document.createElement('div');
    els.ladder.id = 'osu-ladder';
    els.screen.append(els.ladder);
    document.body.append(els.nowCover, els.plBar);
    // Клик вне списка плейлистов закрывает его.
    document.addEventListener('click', () => { if (plListOpen) closePlList(); });

    document.body.appendChild(els.screen);
  }

  // Resize окна: пересчёт масштаба плиток k = clamp(innerHeight/900,
  // 0.7, 1.2), таблицы высот S и CSS-переменной --osu-k (шрифты).
  function onResize() {
    const k = Math.min(1.2, Math.max(0.7, window.innerHeight / 900));
    if (k !== layoutK) {
      layoutK = k;
      rebuildSnode();
      document.documentElement.style.setProperty('--osu-k', String(k));
    }
    if (isActive()) position();
  }

  function init() {
    buildDom();
    els.screen.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeydown);
    document.addEventListener('xsound:track', onTrackEvent);
    window.addEventListener('resize', onResize);
    onResize(); // начальный масштаб плиток и --osu-k
    watchBodyClass();
    if (isActive()) startPolling();
  }

  // Публичный API для других видов (carousel.js): общая очередь /meta и
  // общий кэш localStorage (xsound.meta.byId + xsound.trackMeta.<url>).
  window.XSMeta = {
    ensure: function (list, center, need) { queueMissingMeta(list, center, need); },
    lookup: function (id) {
      if (id == null) return null;
      return (metaCache && metaCache[id]) || metaById[id] || null;
    },
    onChange: function (cb) { if (typeof cb === 'function') metaListeners.add(cb); },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();