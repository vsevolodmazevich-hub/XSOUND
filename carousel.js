// carousel.js — XSOUND: главный экран «Карусель».
//
// Активация: класс body.main-carousel (ставит settings.js, настройка
// «Вид главной»). Треки текущего плейлиста — крупные обложки по центру
// в ряд, поворотом вдоль оси Y (perspective контейнера 1200px).
//
// Геометрия: d = i - pos; translateX(d*stepPx) scale(1 - min(|d|,3)*0.12)
// rotateY(-35deg * sign(d)); рисуются только |d| <= 4. Центральная
// ровная и ярче, дальние темнее. stepPx читается из CSS-переменной
// --car-step (carousel.css). Карусель всегда по центру всего окна;
// окно караоке #lyrics (тот же блок и логика lyrics.js, копия не
// создаётся) — стеклянная панель сверху по центру: при наличии текста
// carousel.css поднимает --car-top и уменьшает --car-row через min(),
// чтобы карточки не налезали на панель. Колесо над текстом листает
// только текст: обработчик wheel висит на #carousel-stage.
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
  let stepPx = 220;           // шаг translateX; читается из --car-step
                              // (carousel.css: значение прежнее во всех
                              // случаях, кэш синхронизирует refreshStep)
  const SCALE_DROP = 0.12;    // scale = 1 - min(|d|,3)*0.12
  const ROT_DEG = 35;         // rotateY(-35deg * sign(d))
  const EASE = 0.12;          // pos += (target - pos) * 0.12

  let sounds = [];            // список треков текущего плейлиста
  let target = 0;             // цель (целое, индекс в sounds)
  let pos = 0;                // плавная позиция
  let pollTimer = null;
  let rafId = null;
  let rowEls = [];            // DOM-обложки, индекс = индекс трека
  let desiredId = null;       // id играющего трека виджета (ждёт список)
  let lastTrackId = null;     // id уже отцентрованного трека (не дёргать)

  // Строка выбора плейлиста (над панелью плеера):
  // visible при body.view-carousel и пока плейлист не загружен (sounds пусто).
  const PICKER_TIMEOUT = 15000; // 15 с на загрузку треков
  let pickerState = 'none';     // none | loading | failed
  let pickerTimer = null;
  let pickerKey = '';            // ключ ряда: состояние + сохранённые плейлисты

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
      syncPicker();
      queueMeta();
      return;
    }
    sounds = next;
    rebuildRows();
    // Список мог догрузиться: ставим позицию на играющий трек виджета,
    // если он ещё не найден в списке (без сброса на 0).
    if (desiredId != null) {
      const di = indexOfId(desiredId);
      if (di >= 0) applyCurrent(di);
    }
    updateEmpty();
    updateNow();
    syncPicker();
    queueMeta();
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

  // Кандидаты обложки: общая window.XSound.pickCover (player.js) —
  // вариант -t500x500 первым, затем исходный URL; плюс обложка из
  // кэша /meta (window.XSMeta.lookup), если она уже есть.
  function coverCandidates(sound) {
    const list = (window.XSound && typeof window.XSound.pickCover === 'function')
      ? window.XSound.pickCover(sound) : [];
    const m = (window.XSMeta && typeof window.XSMeta.lookup === 'function')
      ? window.XSMeta.lookup(sound && sound.id) : null;
    if (m && m.cover) {
      // обложка из кэша /meta тоже проходит через bigArt → -t500x500
      const big = window.XSound && typeof window.XSound.bigArt === 'function'
        ? window.XSound.bigArt(String(m.cover)) : String(m.cover);
      if (list.indexOf(big) === -1) list.unshift(big);
    }
    return list;
  }

  function makeRow(i) {
    const row = document.createElement('div');
    row.className = 'carousel-row';
    row.dataset.index = String(i);
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'eager';
    img.draggable = false;
    const cands = coverCandidates(sounds[i]);
    if (cands.length) {
      // При ошибке пробуем следующий кандидат; все не сработали — заглушка ♪.
      row.addEventListener('error', function (e) {
        if (!e.target || e.target.tagName !== 'IMG') return;
        row._cIdx++;
        if (row._cIdx < row._cands.length) e.target.src = row._cands[row._cIdx];
        else { e.target.removeAttribute('src'); row.classList.add('carousel-row--noart'); }
      }, true);
      row._cands = cands;
      row._cIdx = 0;
      img.src = cands[0];
    } else {
      row.classList.add('carousel-row--noart');
    }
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
        'translateX(' + (d * stepPx) + 'px) scale(' + scale + ') rotateY(' + rot + 'deg)';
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

  // Кэш шага рядов: синхронизируется с CSS-переменной --car-step
  // (carousel.css), которая меняется при появлении/снятии body.no-lyrics.
  function refreshStep() {
    if (!els.screen) return;
    const v = parseFloat(getComputedStyle(els.screen).getPropertyValue('--car-step'));
    if (Number.isFinite(v) && v > 0) stepPx = v;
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
      const m = (window.XSMeta && typeof window.XSMeta.lookup === 'function')
        ? window.XSMeta.lookup(s.id) : null;
      els.nowTitle.textContent = s.title || (m && m.title) || 'Без названия';
      const author = (s.user && s.user.username) ? String(s.user.username)
        : (m && m.artist ? String(m.artist) : '');
      els.nowArtist.textContent = author;
      els.now.hidden = false;
      const cands = coverCandidates(s);
      setBg(cands.length ? cands[0] : '');
    } else {
      els.now.hidden = true;
    }
  }

  // ---------- добор метаданных: общая очередь window.XSMeta (osu.js) ----------
  // Треку нужен /meta, если нет названия или нет обложки (с учётом кэша).
  // Не больше 2 запросов одновременно — общий META_PARALLEL из osu.js;
  // очередь сортируется «ближайшие к центру» (pos) при каждом вызове.

  function needsMeta(sound) {
    if (!sound || sound.id == null) return false;
    const m = (window.XSMeta && typeof window.XSMeta.lookup === 'function')
      ? window.XSMeta.lookup(sound.id) : null;
    const hasTitle = Boolean(sound.title || (m && m.title));
    const hasCover = Boolean(sound.artwork_url ||
      (sound.user && sound.user.avatar_url) || (m && m.cover));
    return !(hasTitle && hasCover);
  }

  function queueMeta() {
    if (!sounds.length) return;
    if (window.XSMeta && typeof window.XSMeta.ensure === 'function') {
      window.XSMeta.ensure(sounds, Math.round(pos), needsMeta);
    }
  }

  // Ответ /meta пришёл — сразу обновляем обложки affected-рядов и центр.
  // saveMeta может передать несколько id подряд; на каждый — полный проход
  // (список невелик, зато карточка обновляется немедленно).
  function onMetaChanged() {
    if (!isActive()) return;
    for (let i = 0; i < rowEls.length; i++) refreshRowCover(rowEls[i], sounds[i]);
    updateNow();
  }

  function refreshRowCover(row, sound) {
    if (!row) return;
    const img = row.querySelector('img');
    if (!img) return;
    const cands = coverCandidates(sound);
    if (!cands.length) return;
    if ((img.getAttribute('src') || '') === cands[0]) return;
    row._cands = cands;
    row._cIdx = 0;
    row.classList.remove('carousel-row--noart');
    img.removeAttribute('src');
    img.src = cands[0];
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
    queueMeta();
  }

  // Смена играющего трека (в т.ч. кнопки «назад/дальше» панели
  // плеера) — карусель сама центрирует играющий трек.
  function onTrackEvent(event) {
    if (!isActive()) return;
    const id = event.detail && event.detail.id;
    // Центрируем только новый трек (дальше/назад/конец песни); повторные
    // события с тем же id позицию не трогают — пока пользователь листает
    // сам, ничего не дёргаем.
    if (id == null || id === lastTrackId) return;
    lastTrackId = id;
    desiredId = id;
    const i = indexOfId(id);
    if (i >= 0) applyCurrent(i);
  }

  // ---------- привязка позиции к играющему треку виджета ----------

  function indexOfId(id) {
    for (let i = 0; i < sounds.length; i++) {
      if (sounds[i] && sounds[i].id === id) return i;
    }
    return -1;
  }

  // Ставит pos и target сразу на трек с индексом i (без прокрутки от
  // начала). Работает и на паузе; если списка ещё нет — desiredId
  // сохраняется и применяется в syncList, когда трек появится.
  function applyCurrent(i) {
    if (i < 0 || i >= sounds.length) return;
    desiredId = null;
    target = i;
    clampTarget();
    pos = i;
    layout();
    ensureLoop();
    queueMeta();
  }

  // При показе вида спрашиваем плеер, какой трек играет (единый источник —
  // XSound.getCurrentTrack в player.js: поиск по id, индекс — запасной).
  function alignToCurrent() {
    if (!window.XSound || typeof window.XSound.getCurrentTrack !== 'function') return;
    window.XSound.getCurrentTrack((cur) => {
      if (!cur) return;
      if (cur.id != null) {
        lastTrackId = cur.id;
        desiredId = cur.id;
        const i = indexOfId(cur.id);
        if (i >= 0) applyCurrent(i);
      } else if (cur.index >= 0 && cur.index < sounds.length) {
        // Запасной путь: id нет, но индекс известен — запоминаем и центрируем.
        const id = sounds[cur.index] && sounds[cur.index].id;
        if (id != null) lastTrackId = id;
        desiredId = id == null ? null : id;
        applyCurrent(cur.index);
      }
    });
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

  // ---------- строка выбора плейлиста ----------
  // Показывается при body.view-carousel, пока плейлист не загружен
  // (sounds пусто). Класс body.carousel-picker включает её в CSS.

  function savedPlaylists() {
    return (window.XSPlaylists && typeof window.XSPlaylists.list === 'function')
      ? window.XSPlaylists.list() : [];
  }

  function syncPicker() {
    const show = isActive() && sounds.length === 0;
    document.body.classList.toggle('carousel-picker', show);
    if (show) {
      positionPicker();
      // Не пересобирать ряд на каждом опросе getSounds (иначе поле
      // ссылки теряет фокус): только при смене состояния или списка.
      const key = pickerState + '|' + savedPlaylists().length + '|' +
        savedPlaylists().map(function (p) { return p && p.url; }).join(',');
      if (key !== pickerKey) {
        pickerKey = key;
        renderPicker();
      }
    } else {
      if (pickerTimer) { clearTimeout(pickerTimer); pickerTimer = null; }
      pickerState = 'none';
      pickerKey = '';
    }
  }

  // Строка на 16px выше панели плеера (.row.controls, bottom:24px).
  function positionPicker() {
    const controls = document.querySelector('.row.controls');
    const h = controls ? controls.getBoundingClientRect().height : 56;
    els.picker.style.bottom = Math.round(24 + h + 16) + 'px';
  }

  function renderPicker() {
    els.pickerStatus.textContent = pickerState === 'loading' ? 'Загружаю…'
      : pickerState === 'failed' ? 'Не удалось загрузить' : '';
    els.pickerStatus.hidden = pickerState === 'none';
    // Кнопки скрыты только пока грузится; при ошибке выбор возвращается.
    els.pickerRow.hidden = pickerState === 'loading';
    if (pickerState !== 'none') {
      const addBtn = els.pickerRow.querySelector('.carousel-pl-btn--add');
      if (addBtn) els.pickerAddForm.hidden = addBtn.hidden;
      return;
    }
    els.pickerRow.replaceChildren();
    const saved = savedPlaylists();
    for (let i = 0; i < saved.length; i++) {
      const pl = saved[i] || {};
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'carousel-pl-btn';
      btn.textContent = pl.title ? String(pl.title) : String(pl.url || '');
      btn.addEventListener('click', function () { startLoad(pl.url); });
      els.pickerRow.appendChild(btn);
    }
    // «+ Добавить» — показывает поле ссылки; если плейлистов нет — видно сразу.
    els.pickerAddForm.hidden = saved.length !== 0;
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'carousel-pl-btn carousel-pl-btn--add';
    addBtn.textContent = '+ Добавить';
    addBtn.addEventListener('click', function () {
      els.pickerAddForm.hidden = !els.pickerAddForm.hidden;
      const input = els.pickerAddForm.querySelector('input');
      if (input && !els.pickerAddForm.hidden) input.focus();
    });
    els.pickerRow.appendChild(addBtn);
    els.pickerRow.appendChild(els.pickerAddForm);
  }

  // Загрузка плейлиста существующей функцией (XSPlaylists.load — без
  // автопроизведения). 15 с на треки; по таймауту — «Не удалось загрузить».
  function startLoad(url) {
    if (!url || pickerState === 'loading') return;
    pickerState = 'loading';
    renderPicker();
    if (pickerTimer) clearTimeout(pickerTimer);
    pickerTimer = setTimeout(function () {
      pickerTimer = null;
      if (!isActive() || sounds.length !== 0) { pickerState = 'none'; return; }
      pickerState = 'failed';
      renderPicker();
    }, PICKER_TIMEOUT);
    if (window.XSPlaylists && typeof window.XSPlaylists.load === 'function') {
      window.XSPlaylists.load(url);
    }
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
      input.value = '';
      startLoad(url);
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

    // Строка выбора плейлиста: кнопки в ряд с горизонтальной прокруткой,
    // статус («Загружаю…» / «Не удалось загрузить») и форма ссылки.
    els.picker = document.createElement('div');
    els.picker.id = 'carousel-pickerbar';
    els.pickerStatus = document.createElement('div');
    els.pickerStatus.className = 'carousel-picker-status';
    els.pickerStatus.hidden = true;
    els.pickerRow = document.createElement('div');
    els.pickerRow.className = 'carousel-picker-row';
    els.pickerRow.addEventListener('wheel', function (e) {
      e.preventDefault();
      els.pickerRow.scrollLeft += e.deltaY;
    }, { passive: false });
    els.pickerAddForm = buildAddForm();
    els.pickerAddForm.classList.add('carousel-picker-addform');
    els.pickerAddForm.hidden = true;
    els.picker.append(els.pickerStatus, els.pickerRow);
    document.body.appendChild(els.picker);
  }

  let lastActive = null;

  function watchBodyClass() {
    // На любое изменение классов body синхронизируем кэш шага рядов
    // (зависит от body.no-lyrics через --car-step в carousel.css).
    // Включение/выключение опроса — только при смене main-carousel.
    const check = function () {
      refreshStep();
      if (isActive() === lastActive) return; // реакция только на смену состояния
      lastActive = isActive();
      if (isActive()) {
        document.body.classList.add('view-carousel');
        alignToCurrent(); // каждый показ вида — на играющий трек виджета
        startPolling();
        ensureLoop();
      } else {
        document.body.classList.remove('view-carousel');
        document.body.classList.remove('carousel-picker');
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
    if (window.XSMeta && typeof window.XSMeta.onChange === 'function') {
      window.XSMeta.onChange(onMetaChanged);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
