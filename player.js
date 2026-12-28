// player.js — XSOUND: состояние плеера и контролы через SoundCloud Widget API.
//
// Формат URL виджета (зафиксирован по T04, не менять без причины):
//   https://w.soundcloud.com/player/?url=<закодированный URL страницы>&...
// Где <URL страницы> — ссылка на трек, плейлист или сет SoundCloud.
// Виджет встраивается в iframe и остаётся видимым; свои контролы дёргают
// методы SC.Widget, а состояние UI приходит из событий виджета.

(function () {
  'use strict';

  const API_JS = 'https://w.soundcloud.com/player/api.js';
  const WIDGET_BASE = 'https://w.soundcloud.com/player/';

  const $ = (id) => document.getElementById(id);
  const els = {
    url: $('playlist-url'),
    load: $('load-btn'),
    status: $('status'),
    host: $('widget-host'),
    list: $('track-list'),
    track: $('track-info'),
    scLink: $('sc-link'),
    prev: $('btn-prev'),
    play: $('btn-play'),
    next: $('btn-next'),
    seek: $('seek'),
    time: $('time'),
    volume: $('volume'),
    bg: $('bg'),
    cover: $('cover'),
    artist: $('artist'),
  };

  let widget = null;      // экземпляр SC.Widget
  let durationMs = 0;     // длительность текущего трека
  let isPlaying = false;
  let scrubbing = false;  // пользователь тянет ползунок перемотки
  let sounds = [];            // список треков виджета (widget.getSounds)
  let currentSoundId = null;  // id играющего трека — для подсветки в своём списке
  let listTimer = null;       // таймер повторных запросов getSounds
  let listEpoch = 0;          // поколение списка: гасит коллбэки старого виджета
  let lastPlaylistUrl = '';   // адрес последнего загруженного источника — для home.js

  // ---------- служебные ----------

  function setStatus(text, kind) {
    els.status.textContent = text || '';
    els.status.className = 'status' + (kind ? ' status--' + kind : '');
  }

  // События для home.js (главный экран): смена трека и смена состояния воспроизведения.
  function emitTrack(detail) {
    document.dispatchEvent(new CustomEvent('xsound:track', { detail: detail }));
  }

  function emitPlaying(playing) {
    document.dispatchEvent(new CustomEvent('xsound:playing', { detail: { playing: Boolean(playing) } }));
  }

  function fmtTime(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '--:--';
    const total = Math.floor(ms / 1000);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  // lyrics.js: сброс текста при смене/загрузке трека.
  function lyricsReset() {
    if (window.Lyrics) window.Lyrics.reset();
  }

  // lyrics.js: поиск текста нового трека (текст ищется по автору и названию).
  // trackId = id из getCurrentSound: lyrics.js ищет текст ОДИН раз на трек и
  // игнорирует повторные вызовы для того же id (PLAY, READY, skip, таймер).
  function lyricsTrackChanged(sound) {
    if (!window.Lyrics) return;
    window.Lyrics.setSeek((posMs) => { if (widget) widget.seekTo(Math.round(posMs)); });
    window.Lyrics.handleTrack({
      trackId: sound && sound.id != null ? sound.id : null,
      artist: (sound.user && sound.user.username) ? sound.user.username : '',
      title: sound.title || '',
      durationMs: sound.duration || 0,
    });
  }

  function resetTrackView() {
    durationMs = 0;
    lyricsReset();
    els.track.textContent = '';
    els.artist.textContent = '';
    els.scLink.replaceChildren();
    els.cover.classList.remove('has-art');
    els.cover.removeAttribute('src');
    els.seek.value = '0';
    els.time.textContent = fmtTime(0) + ' / --:--';
  }

  // Валидация ссылки (T09): принимаем только https на soundcloud.com.
  function isSoundCloudUrl(raw) {
    try {
      const u = new URL(String(raw).trim());
      return u.protocol === 'https:' &&
        (u.hostname === 'soundcloud.com' || u.hostname.endsWith('.soundcloud.com'));
    } catch (_) {
      return false;
    }
  }

  // Догружаем api.js виджета один раз; при офлайне — внятная ошибка.
  function loadApiScript() {
    return new Promise((resolve, reject) => {
      if (window.SC && window.SC.Widget) { resolve(); return; }
      const s = document.createElement('script');
      s.src = API_JS;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Не удалось загрузить Widget API SoundCloud — проверьте интернет.'));
      document.head.appendChild(s);
    });
  }

  function widgetSrc(pageUrl) {
    const params = new URLSearchParams({
      url: pageUrl,
      color: '#ff5500', // в URL кодируется как %23ff5500
      auto_play: 'false',
      show_artwork: 'false',
      show_comments: 'false',
      show_user: 'true',
      show_reposts: 'false',
      show_teaser: 'false',
      visual: 'false',
    });
    return WIDGET_BASE + '?' + params.toString();
  }

  // ---------- состояние UI ----------

  // Одна функция большой обложки: в ссылках sndcdn.com заменяет суффикс
  // перед расширением (-large, -t67x67, -t120x120, -t300x300, -badge,
  // -small, -tiny, -crop, -mini) на -t500x500. Не-sndcdn и пустые — как есть.
  // Старые ссылки из localStorage тоже проходят через неё.
  function bigArt(url) {
    if (typeof url !== 'string') return '';
    const base = url.trim();
    if (!base || !/sndcdn\.com/i.test(base)) return base;
    const replaced = base.replace(
      /-(large|badge|small|tiny|crop|mini|t\d+x\d+)(\.[a-z0-9]+)(\?.*)?$/i,
      '-t500x500$2$3'
    );
    return replaced || base;
  }

  // Единый выбор обложки (используется и в home.js через window.XSound.pickCover):
  // artwork_url трека, иначе user.avatar_url автора, иначе пусто (значит «нота»).
  // Возвращает кандидатов: вариант -t500x500 первым, затем исходный URL
  // (img.onerror идёт по цепочке — исходный URL — запасной).
  // Принимает объект sound или готовую строку-ссылку.
  function coverCandidates(src) {
    let base = '';
    if (typeof src === 'string') {
      base = src.trim();
    } else if (src) {
      if (src.artwork_url) base = String(src.artwork_url).trim();
      else if (src.user && src.user.avatar_url) base = String(src.user.avatar_url).trim();
    }
    if (!base) return [];
    const big = bigArt(base);
    const list = [];
    if (big !== base) list.push(big);
    list.push(base);
    return list;
  }

  const ICON_PLAY = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_PAUSE = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';

  function setPlaying(playing) {
    isPlaying = playing;
    els.play.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    els.play.title = playing ? 'Пауза' : 'Играть';
    els.play.setAttribute('aria-label', els.play.title);
    emitPlaying(playing);
  }

  function updateSeek(posMs) {
    if (durationMs > 0) {
      els.seek.value = String(Math.min(1000, Math.round((posMs / durationMs) * 1000)));
    }
    els.time.textContent = fmtTime(posMs) + ' / ' + fmtTime(durationMs);
  }

  // Текущий трек виджета: название + длительность (для перемотки).
  function refreshCurrentSound() {
    if (!widget) return;
    widget.getCurrentSound((sound) => {
      if (!sound) {
        resetTrackView();
        currentSoundId = null;
        markCurrentRow();
        emitTrack(null);
        return;
      }
      lyricsTrackChanged(sound);
      durationMs = sound.duration || 0;
      currentSoundId = sound.id != null ? sound.id : null;
      els.track.textContent = 'Сейчас играет: ' + (sound.title || sound.permalink_url || '');
      els.artist.textContent = (sound.user && sound.user.username) ? sound.user.username : '';
      // Ссылка «Слушать на SoundCloud» на permalink_url текущего трека.
      els.scLink.replaceChildren();
      if (sound.permalink_url) {
        const a = document.createElement('a');
        a.href = sound.permalink_url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = 'Слушать на SoundCloud';
        els.scLink.appendChild(a);
      }
      const candidates = coverCandidates(sound);
      if (candidates.length) {
        const art = candidates[0];
        if (els.cover.getAttribute('src') !== art) {
          // при img.onerror — исходный URL (кандидат №2)
          els.cover.onerror = () => { if (candidates.length > 1) els.cover.src = candidates[1]; };
          els.cover.setAttribute('src', art);
        }
        // Диагностика играющего трека: итоговый URL и натуральная ширина.
        console.log('[XSOUND] cover URL:', art);
        if (els.cover.complete && els.cover.naturalWidth) {
          console.log('[XSOUND] naturalWidth:', els.cover.naturalWidth);
        } else {
          els.cover.addEventListener('load', function onCoverLoad() {
            els.cover.removeEventListener('load', onCoverLoad);
            console.log('[XSOUND] naturalWidth:', els.cover.naturalWidth);
          });
          els.cover.addEventListener('error', function onCoverErr() {
            els.cover.removeEventListener('error', onCoverErr);
            console.warn('[XSOUND] cover load error:', els.cover.src);
          });
        }
        els.cover.classList.add('has-art');
        // Фон: сначала вариант -t500x500, если не грузится — исходный URL.
        els.bg.style.backgroundImage = 'url("' + art + '")';
        if (candidates.length > 1) {
          const probe = new Image();
          probe.onerror = () => {
            els.bg.style.backgroundImage = 'url("' + candidates[1] + '")';
          };
          probe.src = art;
        }
      } else {
        els.cover.onerror = null;
        els.cover.classList.remove('has-art');
        els.cover.removeAttribute('src');
      }
      markCurrentRow();
      emitTrack({
        id: sound.id != null ? sound.id : null,
        title: sound.title || '',
        artist: (sound.user && sound.user.username) ? sound.user.username : '',
        artwork: candidates.length ? candidates[0] : '',
        duration: sound.duration || 0,
        permalink: sound.permalink_url || '',
        playlistUrl: lastPlaylistUrl,
      });
    });
  }

  // ---------- свой список треков ----------

  const LIST_POLL_MS = 400;   // период повторного запроса
  const LIST_POLL_MAX = 30;   // максимум попыток, пока названия не придут

  function stopListPolling() {
    if (listTimer) { clearInterval(listTimer); listTimer = null; }
  }

  // Подсветка играющего трека: сверяем id со списком.
  function markCurrentRow() {
    const rows = els.list.children;
    for (let i = 0; i < rows.length; i++) {
      const sound = sounds[i];
      const isCurrent = Boolean(sound) && currentSoundId != null && sound.id === currentSoundId;
      rows[i].classList.toggle('track-row--current', isCurrent);
    }
  }

  function renderTrackList() {
    els.list.replaceChildren();
    if (!sounds.length) {
      const hint = document.createElement('div');
      hint.className = 'track-row track-row--empty';
      hint.textContent = 'Загрузка списка треков…';
      els.list.appendChild(hint);
      return;
    }
    sounds.forEach((sound, index) => {
      const row = document.createElement('div');
      row.className = 'track-row';
      row.tabIndex = 0;
      row.title = sound.title || sound.permalink_url || '';
      const label = document.createElement('span');
      label.textContent = sound.title || sound.permalink_url || 'Без названия';
      row.appendChild(label);
      row.addEventListener('click', () => selectTrack(index));
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectTrack(index); }
      });
      els.list.appendChild(row);
    });
    markCurrentRow();
  }

  function selectTrack(index) {
    if (!widget) return;
    const sound = sounds[index];
    if (sound && sound.id != null) {
      currentSoundId = sound.id; // подсветка сразу, не дожидаясь событий виджета
      markCurrentRow();
    }
    widget.skip(index);
    // Запасной вариант: если виджет не пришлёт событие, текст всё равно обновим.
    setTimeout(() => { if (widget) refreshCurrentSound(); }, 1200);
  }

  // Названия приходят не сразу: повторяем getSounds, пока список не заполнится.
  function pollSounds(epoch) {
    if (epoch !== listEpoch || !widget) { stopListPolling(); return; }
    widget.getSounds((list) => {
      if (epoch !== listEpoch || !widget) return;
      if (Array.isArray(list) && list.length) {
        sounds = list;
        renderTrackList();
        if (list.every((s) => s && s.title)) stopListPolling();
      }
    });
  }

  function startListPolling() {
    stopListPolling();
    const epoch = ++listEpoch;
    sounds = [];
    currentSoundId = null;
    renderTrackList();
    let attempts = 0;
    const tick = () => {
      attempts++;
      pollSounds(epoch);
      if (attempts >= LIST_POLL_MAX) stopListPolling();
    };
    tick();
    listTimer = setInterval(tick, LIST_POLL_MS);
  }

  // ---------- события виджета ----------

  function bindEvents(w) {
    const E = window.SC.Widget.Events;
    w.bind(E.READY, onReady);
    w.bind(E.PLAY, () => { setPlaying(true); refreshCurrentSound(); });
    w.bind(E.PAUSE, () => setPlaying(false));
    w.bind(E.FINISH, refreshCurrentSound); // виджет сам переходит к следующему треку
    if (E.SEEK !== undefined) {
      w.bind(E.SEEK, (data) => {
        if (!scrubbing && data && typeof data.currentPosition === 'number') updateSeek(data.currentPosition);
      });
    }
    if (E.PLAY_PROGRESS !== undefined) {
      w.bind(E.PLAY_PROGRESS, (data) => {
        if (!scrubbing && data && typeof data.currentPosition === 'number') {
          updateSeek(data.currentPosition);
          if (window.Lyrics) window.Lyrics.progress(data.currentPosition);
        }
      });
    }
  }

  function onReady() {
    setStatus('Виджет загружен. Вставьте ссылку и нажмите «Загрузить».', 'ok');
    widget.setVolume(Number(els.volume.value));
    refreshCurrentSound();
    startListPolling();
  }

  // ---------- загрузка плейлиста ----------

  function mountWidget(src) {
    els.host.replaceChildren(); // пересоздаём iframe — виджет перезагрузится
    sounds = [];
    currentSoundId = null;
    renderTrackList();
    const iframe = document.createElement('iframe');
    iframe.title = 'SoundCloud widget';
    iframe.width = '100%';
    iframe.height = '166';
    iframe.scrolling = 'no';
    iframe.frameBorder = 'no';
    iframe.allow = 'autoplay';
    iframe.src = src;
    els.host.appendChild(iframe);

    widget = new window.SC.Widget(iframe);
    bindEvents(widget);
  }


  async function onLoadClicked() {
    const raw = els.url.value.trim();
    if (!raw) { setStatus('Введите ссылку на плейлист SoundCloud.', 'err'); return; }
    if (!isSoundCloudUrl(raw)) {
      setStatus('Некорректная ссылка: ожидается адрес soundcloud.com.', 'err');
      return;
    }

    setStatus('Загрузка…');
    setPlaying(false);
    resetTrackView();
    lastPlaylistUrl = raw;

    try {
      await loadApiScript();
    } catch (err) {
      setStatus(err.message, 'err');
      return;
    }
    mountWidget(widgetSrc(raw));
  }

  function requireWidget() {
    if (widget) return true;
    setStatus('Плейлист ещё не загружен — вставьте ссылку и нажмите «Загрузить».', 'err');
    return false;
  }

  // ---------- контролы ----------

  function wireControls() {
    els.load.addEventListener('click', onLoadClicked);
    els.url.addEventListener('keydown', (e) => { if (e.key === 'Enter') onLoadClicked(); });

    els.play.addEventListener('click', () => {
      if (!requireWidget()) return;
      if (isPlaying) widget.pause(); else widget.play();
    });
    els.prev.addEventListener('click', () => {
      if (!requireWidget()) return;
      // widget.previous() не используем: сами определяем индекс текущего
      // трека и переключаемся на предыдущий; на первом — в начало.
      widget.getCurrentSoundIndex((index) => {
        if (!widget) return;
        if (typeof index === 'number' && index > 0) widget.skip(index - 1);
        else widget.seekTo(0);
      });
    });
    els.next.addEventListener('click', () => { if (requireWidget()) widget.next(); });

    els.seek.addEventListener('pointerdown', () => { scrubbing = true; });
    window.addEventListener('pointerup', () => { scrubbing = false; });
    els.seek.addEventListener('input', () => {
      // Во время перетаскивания показываем только время, не трогая ползунок из виджета.
      els.time.textContent = fmtTime((Number(els.seek.value) / 1000) * durationMs) + ' / ' + fmtTime(durationMs);
    });
    els.seek.addEventListener('change', () => {
      scrubbing = false;
      if (requireWidget() && durationMs > 0) {
        widget.seekTo(Math.round((Number(els.seek.value) / 1000) * durationMs));
      }
    });

    els.volume.addEventListener('input', () => {
      if (widget) widget.setVolume(Number(els.volume.value));
    });
  }

  // ---------- публичный API для home.js (главный экран) ----------

  // Загрузить источник по ссылке — то же, что ввести адрес в панель и нажать «Загрузить».
  function loadPlaylist(url) {
    els.url.value = String(url || '').trim();
    onLoadClicked();
  }

  // Индекс трека в текущем кэше списка виджета (-1 если нет).
  function findSoundIndex(id) {
    for (let i = 0; i < sounds.length; i++) {
      const sound = sounds[i];
      if (sound && sound.id === id) return i;
    }
    return -1;
  }

  // Переключение виджета на трек с индексом i (функция переключения треков).
  function startSoundAt(i, autoplay) {
    currentSoundId = sounds[i] && sounds[i].id;
    markCurrentRow();
    widget.skip(i);
    // Всегда play() при autoplay: флаг isPlaying может устареть (например,
    // после FINISH, когда виджет не перешёл к следующему треку), и условный
    // вызов play() оставлял трек загруженным, но без звука — «клик не работал».
    if (autoplay) widget.play();
    // Запасной вариант: если виджет не пришлёт событие, обновим состояние сами.
    setTimeout(() => { if (widget) refreshCurrentSound(); }, 1200);
  }

  // Заиграть трек по id, если он есть в списке виджета. autoplay — начать сразу.
  // Возвращает true, если трек найден в кэше и переключение отправлено.
  function playSoundById(id, autoplay) {
    if (!widget || id == null) return false;
    const i = findSoundIndex(id);
    if (i >= 0) { startSoundAt(i, autoplay); return true; }
    // Трека нет в кэше: список мог устареть (виджет знает его лучше нас).
    // Актуализируем список у виджета и один раз повторяем переключение —
    // клик по строке «Осу» обязан включить именно этот трек.
    widget.getSounds((list) => {
      if (!widget) return;
      if (Array.isArray(list) && list.length) {
        sounds = list;
        renderTrackList();
      }
      const j = findSoundIndex(id);
      if (j >= 0) startSoundAt(j, autoplay);
    });
    return false;
  }

  // Список треков текущего виджета (widget.getSounds) — для home.js: обложка плейлиста.
  // Вызывает callback массивом треков; если виджет ещё не загружен — пустым массивом.
  function getSounds(callback) {
    if (typeof callback !== 'function') return;
    if (!widget) { callback([]); return; }
    widget.getSounds((list) => callback(Array.isArray(list) ? list : []));
  }

  // Пауза виджета SoundCloud — для local.js («Мои файлы»: при игре своего
  // MP3 виджет ставится на паузу, воспроизведение не перекрывается).
  function pauseWidget() {
    if (widget && isPlaying) widget.pause();
  }

  // Единая точка для других видов (osu.js, carousel.js): текущий трек
  // виджета. Основной путь — widget.getCurrentSound: ищем трек по id в кэше
  // списка (findSoundIndex). Запасной вариант — widget.getCurrentSoundIndex
  // (если виджет не отдал сам трек или id не найден в списке). callback
  // получает {id, index}: index = -1, если posición определить не удалось;
  // вид сам повторит попытку, когда список загрузится.
  function getCurrentTrack(callback) {
    if (typeof callback !== 'function') return;
    if (!widget) { callback({ id: null, index: -1 }); return; }
    let answered = false;
    const deliver = (id, index) => {
      if (answered) return;
      answered = true;
      callback({ id: id == null ? null : id, index: index == null ? -1 : index });
    };
    try {
      widget.getCurrentSound((sound) => {
        if (sound && sound.id != null) deliver(sound.id, findSoundIndex(sound.id));
        else deliver(null, -1);
      });
    } catch (_) { /* ниже — запасной путь */ }
    // Если getCurrentSound промолчал — индекс из widget.getCurrentSoundIndex.
    setTimeout(() => {
      if (answered) return;
      try {
        widget.getCurrentSoundIndex((index) => deliver(null, typeof index === 'number' ? index : -1));
      } catch (_) { deliver(null, -1); }
    }, 300);
  }

  window.XSound = { loadPlaylist: loadPlaylist, playSoundById: playSoundById, getSounds: getSounds, pauseWidget: pauseWidget, pickCover: coverCandidates, bigArt: bigArt, getCurrentTrack: getCurrentTrack };

  function init() {
    wireControls();
    setPlaying(false);
    resetTrackView();
    setStatus('Вставьте ссылку на плейлист SoundCloud и нажмите «Загрузить».');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();