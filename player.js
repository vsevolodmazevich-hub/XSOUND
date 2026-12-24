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
    track: $('track-info'),
    prev: $('btn-prev'),
    play: $('btn-play'),
    next: $('btn-next'),
    seek: $('seek'),
    time: $('time'),
    volume: $('volume'),
  };

  let widget = null;      // экземпляр SC.Widget
  let durationMs = 0;     // длительность текущего трека
  let isPlaying = false;
  let scrubbing = false;  // пользователь тянет ползунок перемотки

  // ---------- служебные ----------

  function setStatus(text, kind) {
    els.status.textContent = text || '';
    els.status.className = 'status' + (kind ? ' status--' + kind : '');
  }

  function fmtTime(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '--:--';
    const total = Math.floor(ms / 1000);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function resetTrackView() {
    durationMs = 0;
    els.track.textContent = '';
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
      color: '#ff5500',
      auto_play: 'false',
      show_comments: 'false',
      show_user: 'true',
      show_reposts: 'false',
      show_teaser: 'false',
      visual: 'false',
    });
    return WIDGET_BASE + '?' + params.toString();
  }

  // ---------- состояние UI ----------

  function setPlaying(playing) {
    isPlaying = playing;
    els.play.textContent = playing ? '⏸' : '▶';
    els.play.title = playing ? 'Пауза' : 'Играть';
    els.play.setAttribute('aria-label', els.play.title);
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
      if (!sound) { resetTrackView(); return; }
      durationMs = sound.duration || 0;
      els.track.textContent = 'Сейчас играет: ' + (sound.title || sound.permalink_url || '');
    });
  }

  // ---------- события виджета ----------

  function bindEvents(w) {
    const E = window.SC.Widget.Events;
    w.bind(E.READY, onReady);
    w.bind(E.PLAY, () => setPlaying(true));
    w.bind(E.PAUSE, () => setPlaying(false));
    w.bind(E.FINISH, refreshCurrentSound); // виджет сам переходит к следующему треку
    if (E.SEEK !== undefined) {
      w.bind(E.SEEK, (data) => {
        if (!scrubbing && data && typeof data.currentPosition === 'number') updateSeek(data.currentPosition);
      });
    }
    if (E.PLAY_PROGRESS !== undefined) {
      w.bind(E.PLAY_PROGRESS, (data) => {
        if (!scrubbing && data && typeof data.currentPosition === 'number') updateSeek(data.currentPosition);
      });
    }
  }

  function onReady() {
    setStatus('Виджет загружен. Вставьте ссылку и нажмите «Загрузить».', 'ok');
    widget.setVolume(Number(els.volume.value));
    refreshCurrentSound();
  }

  // ---------- загрузка плейлиста ----------

  function mountWidget(src) {
    els.host.replaceChildren(); // пересоздаём iframe — виджет перезагрузится
    const iframe = document.createElement('iframe');
    iframe.title = 'SoundCloud widget';
    iframe.width = '100%';
    iframe.height = '400';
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
    els.prev.addEventListener('click', () => { if (requireWidget()) widget.previous(); });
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