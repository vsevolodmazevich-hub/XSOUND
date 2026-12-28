// home.js — XSOUND: главный экран (приветствие, плейлисты, история, мини-панель).
//
// Экраны: #home-screen (оверлей, создаётся здесь) — главный экран;
// «караоке» — существующая раскладка #stage из index.html (обложка, контролы, текст).
// Переключение только CSS-классом body.karaoke-open: #widget-host не трогаем,
// виджет не удаляем и не пересоздаём.
//
// Хранилище (localStorage): xsound.playlists — [{url,title,addedAt,lastOpenedAt,cover}],
//   где cover — обложка плейлиста (artwork_url первого трека, берётся через widget.getSounds),
// xsound.recent — [{id,title,artist,artwork,permalink,from,playedAt}] (не больше 24).
//
// Связь с player.js:
//   события  xsound:track   {id,title,artist,artwork,duration,permalink,playlistUrl}
//            xsound:playing  {playing}
//   API      window.XSound.loadPlaylist(url), window.XSound.playSoundById(id)

(function () {
  'use strict';

  const LS_PLAYLISTS = 'xsound.playlists';
  const LS_RECENT = 'xsound.recent';
  const RECENT_MAX = 24;
  const PLAY_POLL_MS = 500;    // опрос списка при попытке заиграть трек из истории
  const PLAY_POLL_MAX = 40;    // ~20 секунд — дальше сдаёмся
  const COVER_POLL_MS = 1500;  // пауза между попытками достать обложку плейлиста
  const COVER_POLL_MAX = 5;    // попыток достать обложку, если данные ещё не пришли

  let playlists = loadJSON(LS_PLAYLISTS, []);
  let recent = loadJSON(LS_RECENT, []);
  let lastPlaylistUrl = '';
  let playIntent = 0;          // токен текущей попытки «заиграть трек из истории»
  let coverToken = 0;          // токен текущей просьбы об обложке: гасит попытки старого плейлиста

  const els = {};              // заполняется в buildDom()

  // ---------- localStorage ----------

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      const value = raw ? JSON.parse(raw) : fallback;
      return Array.isArray(value) ? value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* приватный режим и т.п. */ }
  }

  // ---------- приветствие по времени суток ----------

  function greetingText(date) {
    const h = (date || new Date()).getHours();
    if (h >= 5 && h < 12) return 'Доброе утро';
    if (h >= 12 && h < 17) return 'Добрый день';
    if (h >= 17 && h < 23) return 'Добрый вечер';
    return 'Доброй ночи';
  }

  // ---------- карточки ----------

  // Обложка плейлиста: сначала сохранённая для него (fetchPlaylistCover),
  // как запасной вариант — арты его треков из истории; если нет — плейсхолдер ♪.
  function playlistArtwork(url) {
    const entry = playlists.find((p) => p && p.url === url);
    if (entry && entry.cover) return entry.cover;
    for (const item of recent) {
      if (item && item.from === url && item.artwork) return item.artwork;
    }
    return '';
  }

  function playlistTitle(url) {
    try {
      const u = new URL(url);
      const segments = u.pathname.split('/').filter(Boolean);
      const last = segments.length ? decodeURIComponent(segments[segments.length - 1]) : u.hostname;
      return last.replace(/[-_]+/g, ' ') || url;
    } catch (_) {
      return url;
    }
  }

  // Кандидаты обложки — общая функция из player.js (window.XSound.pickCover):
  // artwork_url, иначе user.avatar_url, иначе пусто (значит «нота»);
  // вариант -t500x500 первым, при img.onerror — исходный URL.
  function coverCandidates(src) {
    return window.XSound && typeof window.XSound.pickCover === 'function'
      ? window.XSound.pickCover(src)
      : [];
  }

  function notePlaceholder() {
    const ph = document.createElement('div');
    ph.className = 'home-card-ph';
    ph.textContent = '♪';
    ph.setAttribute('aria-hidden', 'true');
    return ph;
  }

  // Изображение обложки с запасными вариантами: -t500x500 → исходный URL →
  // заглушка с нотой. Значка «битой картинки» быть не должно.
  function makeCover(artwork) {
    const candidates = coverCandidates(artwork);
    if (!candidates.length) return notePlaceholder();
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    let index = 0;
    img.onerror = () => {
      index++;
      if (index < candidates.length) img.src = candidates[index];
      else img.replaceWith(notePlaceholder());
    };
    img.src = candidates[0];
    return img;
  }

  function makeCard(opts) {
    const card = document.createElement('div');
    card.className = 'home-card';
    card.tabIndex = 0;
    card.title = opts.title || '';
    card.setAttribute('role', 'button');
    card.appendChild(makeCover(opts.artwork));
    const label = document.createElement('div');
    label.className = 'home-card-label';
    label.textContent = opts.title || '';
    card.appendChild(label);
    const activate = () => { if (opts.onClick) opts.onClick(); };
    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
    return card;
  }

  function emptyHint(text) {
    const hint = document.createElement('div');
    hint.className = 'home-empty';
    hint.textContent = text;
    return hint;
  }

  // Выбор сохранённых плейлистов в панели (вкладка «Треки»): тот же
  // список, что и на главной. Синхронизируется из renderPlaylists().
  function syncDrawerPlaylists() {
    const sel = document.getElementById('drawer-playlists');
    const row = document.getElementById('drawer-playlists-row');
    if (!sel || !row) return;
    row.hidden = playlists.length === 0;
    sel.replaceChildren();
    for (const entry of playlists) {
      if (!entry || !entry.url) continue;
      const opt = document.createElement('option');
      opt.value = entry.url;
      opt.textContent = entry.title || playlistTitle(entry.url);
      sel.appendChild(opt);
    }
    if (lastPlaylistUrl) sel.value = lastPlaylistUrl;
  }

  function renderPlaylists() {
    els.playlistsRow.replaceChildren();
    syncDrawerPlaylists();
    if (!playlists.length) {
      els.playlistsRow.appendChild(emptyHint('Плейлисты появятся здесь, как только вы загрузите первый.'));
      return;
    }
    for (const entry of playlists) {
      if (!entry || !entry.url) continue;
      els.playlistsRow.appendChild(makeCard({
        title: entry.title || playlistTitle(entry.url),
        artwork: playlistArtwork(entry.url),
        onClick: () => openPlaylist(entry.url),
      }));
    }
  }

  function renderRecent() {
    els.recentRow.replaceChildren();
    if (!recent.length) {
      els.recentRow.appendChild(emptyHint('История появится, как только что-нибудь заиграет.'));
      return;
    }
    for (const entry of recent) {
      if (!entry) continue;
      els.recentRow.appendChild(makeCard({
        title: entry.title || 'Без названия',
        artwork: entry.artwork || '',
        onClick: () => playRecent(entry),
      }));
    }
  }

  // ---------- данные ----------

  function rememberPlaylist(url) {
    if (!url) return;
    const existing = playlists.find((p) => p && p.url === url);
    if (existing) {
      existing.lastOpenedAt = Date.now();
      if (!existing.title) existing.title = playlistTitle(url);
    } else {
      playlists.unshift({ url: url, title: playlistTitle(url), addedAt: Date.now(), lastOpenedAt: Date.now() });
      if (playlists.length > 24) playlists.length = 24;
      saveJSON(LS_PLAYLISTS, playlists);
      renderPlaylists();
    }
    fetchPlaylistCover(url); // обложка: спрашиваем у виджета список треков (с повторами)
  }

  // ---------- обложки «Мои плейлисты» ----------

  // Первый трек с artwork_url; если такого нет — user.avatar_url любого трека.
  function findCoverInSounds(list) {
    if (!Array.isArray(list)) return '';
    let avatar = '';
    for (const sound of list) {
      if (!sound) continue;
      if (sound.artwork_url) return String(sound.artwork_url);
      if (!avatar && sound.user && sound.user.avatar_url) avatar = String(sound.user.avatar_url);
    }
    return avatar;
  }

  // Запрашиваем список треков у виджета. Если ответа не будет за 4 с —
  // считаем, что данные ещё не пришли, и возвращаем пустой список.
  function requestSounds(callback) {
    let settled = false;
    const done = (list) => { if (!settled) { settled = true; callback(list); } };
    setTimeout(() => done([]), 4000);
    try {
      if (window.XSound && typeof window.XSound.getSounds === 'function') window.XSound.getSounds(done);
      else done([]);
    } catch (_) { done([]); }
  }

  // Когда плейлист загрузился, достаём его обложку: widget.getSounds →
  // artwork_url первого трека (если нет — user.avatar_url). Если данные ещё
  // не пришли, повторяем несколько раз с паузой 1.5 с. Перед записью проверяем,
  // что ссылка текущего плейлиста не сменилась — чужую обложку не записываем.
  function fetchPlaylistCover(url) {
    if (!url) return;
    const token = ++coverToken;
    let attempt = 0;
    const tick = () => {
      if (token !== coverToken) return;          // просьбу заменила новая
      if (lastPlaylistUrl !== url) return;       // текущий плейлист сменился
      attempt++;
      requestSounds((list) => {
        if (token !== coverToken || lastPlaylistUrl !== url) return;
        const cover = findCoverInSounds(list);
        if (cover) {
          savePlaylistCover(url, cover);
          return;
        }
        if (attempt < COVER_POLL_MAX) setTimeout(tick, COVER_POLL_MS);
      });
    };
    tick();
  }

  // Сохраняем обложку в localStorage этого плейлиста и перерисовываем главную.
  function savePlaylistCover(url, cover) {
    const entry = playlists.find((p) => p && p.url === url);
    if (!entry || entry.cover === cover) return;
    entry.cover = cover;
    saveJSON(LS_PLAYLISTS, playlists);
    renderPlaylists();
  }

  function rememberTrack(detail) {
    if (!detail || detail.id == null) return;
    recent = recent.filter((entry) => entry && entry.id !== detail.id);
    recent.unshift({
      id: detail.id,
      title: detail.title || '',
      artist: detail.artist || '',
      artwork: detail.artwork || '',
      permalink: detail.permalink || '',
      from: detail.playlistUrl || '',
      playedAt: Date.now(),
    });
    if (recent.length > RECENT_MAX) recent.length = RECENT_MAX;
    saveJSON(LS_RECENT, recent);
  }

  // ---------- мини-панель текущего трека ----------

  // Обновление блока «что играет». Пока виден главный экран с карточками
  // (body.view-home), блок живёт в начале панели контролов (.row.controls) —
  // элементы переезжают без копий. Вне главной (view-home нет) блок возвращается
  // в мини-панель, а сама мини-панель скрыта (другие виды выглядят как раньше).
  function updateMiniPanel(detail) {
    const onHome = document.body.classList.contains('view-home');
    if (!detail || detail.id == null) {
      els.miniTitle.textContent = 'Ничего не играет';
      els.miniArtist.textContent = 'Загрузите плейлист';
      els.miniArt.removeAttribute('src');
      els.miniArt.classList.remove('has-art');
      document.body.classList.remove('mini-playing');
    } else {
      els.miniTitle.textContent = detail.title || 'Без названия';
      els.miniArtist.textContent = detail.artist || '';
      if (detail.artwork) {
        // большая обложка: единая bigArt из player.js (суффикс → -t500x500)
        const big = window.XSound && typeof window.XSound.bigArt === 'function'
          ? window.XSound.bigArt(detail.artwork) : detail.artwork;
        els.miniArt.onerror = function () {
          els.miniArt.onerror = null;
          els.miniArt.setAttribute('src', detail.artwork);
        };
        els.miniArt.setAttribute('src', big);
        els.miniArt.classList.add('has-art');
      } else {
        els.miniArt.removeAttribute('src');
        els.miniArt.classList.remove('has-art');
      }
    }
    placeMiniTexts();
  }

  // Блок с названием/автором: на главной — в начале панели плеера, иначе — в мини-панели.
  function placeMiniTexts() {
    const onHome = document.body.classList.contains('view-home');
    const playerControls = els.miniPanel.closest('.row.controls');
    const target = onHome && playerControls ? playerControls : els.miniPanel;
    if (els.miniTexts.parentElement !== target) target.prepend(els.miniTexts);
  }

  // ---------- экраны ----------

  function openKaraoke() {
    document.body.classList.add('karaoke-open');
    if (els.back) els.back.focus();
  }

  function closeKaraoke() {
    document.body.classList.remove('karaoke-open');
    placeMiniTexts();
  }

  // ---------- воспроизведение из истории ----------

  function openPlaylist(url) {
    if (window.XSound && typeof window.XSound.loadPlaylist === 'function') {
      window.XSound.loadPlaylist(url);
    }
  }

  // Публичный API для других модулей (osu.js): список сохранённых плейлистов
  // и загрузка по ссылке. Тот же localStorage (xsound.playlists) и та же
  // функция добавления — логика не дублируется.
  window.XSPlaylists = {
    list: function () { return playlists.slice(); },
    load: openPlaylist,
  };

  // Клик по карточке истории: играем, если трек уже в списке виджета;
  // иначе загружаем исходный плейлист и повторяем попытку, пока список не догрузится.
  function playRecent(entry) {
    if (!entry) return;
    if (entry.id != null && tryPlayById(entry.id)) return;
    if (entry.from) {
      openPlaylist(entry.from);
      schedulePlayById(entry.id);
    }
  }

  function tryPlayById(id) {
    // autoplay=true: клик по карточке истории должен сразу запустить трек.
    return Boolean(window.XSound && typeof window.XSound.playSoundById === 'function' && window.XSound.playSoundById(id, true));
  }

  function schedulePlayById(id) {
    if (id == null) return;
    const token = ++playIntent;
    let attempts = 0;
    const tick = () => {
      if (token !== playIntent) return; // попытку отменили новая загрузкой или успехом
      attempts++;
      if (tryPlayById(id)) return;
      if (attempts >= PLAY_POLL_MAX) return;
      setTimeout(tick, PLAY_POLL_MS);
    };
    tick();
  }

  // ---------- сборка DOM ----------

  function buildDom() {
    els.greeting = document.createElement('h1');
    els.greeting.className = 'home-greeting';
    els.greeting.textContent = greetingText(new Date());

    const playlistsTitle = document.createElement('h2');
    playlistsTitle.className = 'home-section-title';
    playlistsTitle.textContent = 'Мои плейлисты';
    els.playlistsRow = document.createElement('div');
    els.playlistsRow.className = 'home-row';

    const recentTitle = document.createElement('h2');
    recentTitle.className = 'home-section-title';
    recentTitle.textContent = 'Недавно слушал';
    els.recentRow = document.createElement('div');
    els.recentRow.className = 'home-row';

    els.miniPanel = document.createElement('button');
    els.miniPanel.id = 'mini-panel';
    els.miniPanel.type = 'button';
    els.miniPanel.title = 'Открыть экран караоке';
    els.miniPanel.setAttribute('aria-label', 'Открыть экран караоке');
    els.miniArt = document.createElement('img');
    els.miniArt.id = 'mini-art';
    els.miniArt.alt = '';
    const miniTexts = document.createElement('span');
    miniTexts.className = 'mini-texts';
    els.miniTitle = document.createElement('span');
    els.miniTitle.id = 'mini-title';
    els.miniArtist = document.createElement('span');
    els.miniArtist.id = 'mini-artist';
    miniTexts.append(els.miniTitle, els.miniArtist);
    const eq = document.createElement('span');
    eq.className = 'mini-eq';
    eq.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) eq.appendChild(document.createElement('i'));

    els.miniTexts = miniTexts;
    els.miniPanel.append(els.miniArt, miniTexts, eq);
    els.miniPanel.addEventListener('click', openKaraoke);
    els.playerControls = document.querySelector('#stage .row.controls');

    // В вид «Осу» у главной нет кнопки «назад» (view-home снимается,
    // панель обычная), поэтому клик по блоку названия/автора в панели
    // контролов открывает экран плеера — как раньше у мини-панели.
    if (els.playerControls) els.playerControls.addEventListener('click', (e) => {
      if (e.target.closest('.mini-texts')) openKaraoke();
    });

    els.screen = document.createElement('div');
    els.screen.id = 'home-screen';
    els.screen.append(
      els.greeting,
      playlistsTitle, els.playlistsRow,
      recentTitle, els.recentRow,
      els.miniPanel,
    );
    document.body.appendChild(els.screen);

    // Главный экран виден: класс на body — CSS фиксирует панель контролов
    // внизу и прячет пустую мини-панель; блок названия переезжает в панель.
    document.body.classList.add('view-home');
    placeMiniTexts();

    // Кнопка «назад» на экране караоке (возврат на главный).
    els.back = document.createElement('button');
    els.back.id = 'home-back-btn';
    els.back.type = 'button';
    els.back.className = 'glass-btn';
    els.back.title = 'На главный экран';
    els.back.setAttribute('aria-label', 'На главный экран');
    const backSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    backSvg.setAttribute('width', '20');
    backSvg.setAttribute('height', '20');
    backSvg.setAttribute('viewBox', '0 0 24 24');
    backSvg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z');
    backSvg.appendChild(path);
    els.back.appendChild(backSvg);
    els.back.addEventListener('click', closeKaraoke);
    document.body.appendChild(els.back);
  }

  // ---------- события плеера ----------

  function onTrackEvent(event) {
    const detail = event.detail || null;
    updateMiniPanel(detail);
    if (!detail || detail.id == null) return;
    rememberTrack(detail);
    if (detail.playlistUrl && detail.playlistUrl !== lastPlaylistUrl) {
      lastPlaylistUrl = detail.playlistUrl;
      rememberPlaylist(detail.playlistUrl);
    }
    renderRecent();
    renderPlaylists();
  }

  function onPlayingEvent(event) {
    const playing = Boolean(event.detail && event.detail.playing);
    document.body.classList.toggle('mini-playing', playing);
  }

  function wireEvents() {
    document.addEventListener('xsound:track', onTrackEvent);
    document.addEventListener('xsound:playing', onPlayingEvent);

    // Выбор сохранённого плейлиста в панели («Треки») — открывает его,
    // карусель/osu подхватят через свой опрос widget.getSounds.
    const drawerSel = document.getElementById('drawer-playlists');
    if (drawerSel) {
      drawerSel.addEventListener('change', function () {
        if (drawerSel.value) openPlaylist(drawerSel.value);
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('karaoke-open')) closeKaraoke();
    });

    // body.view-home: пока показана главная с карточками — класс на body;
    // при уходе (открыт экран плеера/караоке) снимается, блок названия
    // возвращается в мини-панель (другие виды выглядят как раньше).
    const syncViewHome = () => {
      const away = document.body.classList.contains('karaoke-open');
      document.body.classList.toggle('view-home', !away);
      placeMiniTexts();
    };
    syncViewHome();
    const observer = new MutationObserver(syncViewHome);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  function init() {
    buildDom();
    wireEvents();
    renderPlaylists();
    renderRecent();
    updateMiniPanel(null);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
