// home.js — XSOUND: главный экран (приветствие, плейлисты, история, мини-панель).
//
// Экраны: #home-screen (оверлей, создаётся здесь) — главный экран;
// «караоке» — существующая раскладка #stage из index.html (обложка, контролы, текст).
// Переключение только CSS-классом body.karaoke-open: #widget-host не трогаем,
// виджет не удаляем и не пересоздаём.
//
// Хранилище (localStorage): xsound.playlists — [{url,title,addedAt,lastOpenedAt}],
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

  let playlists = loadJSON(LS_PLAYLISTS, []);
  let recent = loadJSON(LS_RECENT, []);
  let lastPlaylistUrl = '';
  let playIntent = 0;          // токен текущей попытки «заиграть трек из истории»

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

  // Обложка плейлиста: арты его треков из истории; если нет — плейсхолдер ♪.
  function playlistArtwork(url) {
    for (const entry of recent) {
      if (entry && entry.from === url && entry.artwork) return entry.artwork;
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

  function makeCard(opts) {
    const card = document.createElement('div');
    card.className = 'home-card';
    card.tabIndex = 0;
    card.title = opts.title || '';
    card.setAttribute('role', 'button');
    if (opts.artwork) {
      const img = document.createElement('img');
      img.src = opts.artwork;
      img.alt = '';
      img.loading = 'lazy';
      card.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'home-card-ph';
      ph.textContent = '♪';
      ph.setAttribute('aria-hidden', 'true');
      card.appendChild(ph);
    }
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

  function renderPlaylists() {
    els.playlistsRow.replaceChildren();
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

  function updateMiniPanel(detail) {
    if (!detail || detail.id == null) {
      els.miniTitle.textContent = 'Ничего не играет';
      els.miniArtist.textContent = 'Загрузите плейлист';
      els.miniArt.removeAttribute('src');
      els.miniArt.classList.remove('has-art');
      document.body.classList.remove('mini-playing');
      return;
    }
    els.miniTitle.textContent = detail.title || 'Без названия';
    els.miniArtist.textContent = detail.artist || '';
    if (detail.artwork) {
      els.miniArt.setAttribute('src', detail.artwork);
      els.miniArt.classList.add('has-art');
    } else {
      els.miniArt.removeAttribute('src');
      els.miniArt.classList.remove('has-art');
    }
  }

  // ---------- экраны ----------

  function openKaraoke() {
    document.body.classList.add('karaoke-open');
    if (els.back) els.back.focus();
  }

  function closeKaraoke() {
    document.body.classList.remove('karaoke-open');
    if (els.miniPanel) els.miniPanel.focus();
  }

  // ---------- воспроизведение из истории ----------

  function openPlaylist(url) {
    if (window.XSound && typeof window.XSound.loadPlaylist === 'function') {
      window.XSound.loadPlaylist(url);
    }
  }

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

    els.miniPanel.append(els.miniArt, miniTexts, eq);
    els.miniPanel.addEventListener('click', openKaraoke);

    els.screen = document.createElement('div');
    els.screen.id = 'home-screen';
    els.screen.append(
      els.greeting,
      playlistsTitle, els.playlistsRow,
      recentTitle, els.recentRow,
      els.miniPanel,
    );
    document.body.appendChild(els.screen);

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
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('karaoke-open')) closeKaraoke();
    });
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
