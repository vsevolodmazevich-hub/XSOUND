// lyrics.js — XSOUND: текст трека из lrclib.net.
//
// При смене трека player.js зовёт Lyrics.handleTrack({trackId, artist, title, durationMs}).
// Поиск текста выполняется ОДИН раз на трек: handleTrack запоминает trackId
// (id из widget.getCurrentSound) и игнорирует повторные вызовы для того же id,
// пока трек не сменится. Найденный текст не убирается до смены трека.
// Ищем синхронизированный текст: https://lrclib.net/api/search?q=<автор> <название>,
// из результатов берём syncedLyrics с ближайшей к треку длительностью.
// LRC разбирается в строки; активная строка заливается слева направо по
// PLAY_PROGRESS, клик по строке перематывает трек. Если текста нет —
// body получает класс no-lyrics (раскладку
// и содержимое меняет style.css). Ответы для другого трека игнорируются.

(function () {
  'use strict';

  const lyricsEl = document.getElementById('lyrics');

  let epoch = 0;        // поколение запроса: гасит ответы для уже переключённого трека
  let currentTrackId = null; // id трека, для которого уже ищем текст: поиск один раз на трек
  let lines = [];       // [{ t: мс, text, el }] — отсортированы по времени
  let activeIndex = -1;
  let lastPosMs = 0;    // последняя позиция из PLAY_PROGRESS
  let seekFn = null;    // перемотка, которую ставит player.js

  // ---------- запрос текста ----------

  function setNoLyrics(on) {
    document.body.classList.toggle('no-lyrics', on);
  }

  async function fetchSyncedLyrics(artist, title) {
    const q = [artist, title].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
    if (!q) return null;
    const res = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q));
    if (!res.ok) throw new Error('lrclib: ' + res.status);
    const list = await res.json();
    if (!Array.isArray(list)) return null;
    // Берём запись с ближайшей к длительности трека; без длительности — первую с текстом.
    let best = null;
    let bestDiff = Infinity;
    for (const item of list) {
      if (!item || typeof item.syncedLyrics !== 'string' || !item.syncedLyrics.trim()) continue;
      const dur = Number(item.duration);
      let diff = Infinity;
      if (durationMs > 0 && Number.isFinite(dur)) diff = Math.abs(dur * 1000 - durationMs);
      if (diff < bestDiff) { bestDiff = diff; best = item; }
    }
    return best;
  }

  let durationMs = 0;

  // ---------- разбор LRC ----------

  const TIME_RE = /\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]/g;

  function parseLRC(text) {
    const out = [];
    for (const rawLine of String(text).split(/\r?\n/)) {
      const times = [];
      let m;
      TIME_RE.lastIndex = 0;
      while ((m = TIME_RE.exec(rawLine)) !== null) {
        times.push((Number(m[1]) * 60 + Number(m[2])) * 1000);
      }
      if (!times.length) continue; // метаданные [ar:], [length:] и прочий мусор
      const textLine = rawLine.replace(TIME_RE, '').trim();
      for (const t of times) out.push({ t, text: textLine });
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  // ---------- отрисовка ----------

  function renderLines() {
    if (!lyricsEl) return;
    lyricsEl.replaceChildren();
    activeIndex = -1;
    for (const line of lines) {
      const div = document.createElement('div');
      div.className = 'ly-line';
      div.textContent = line.text || '\u00a0'; // только textContent
      div.title = 'Перематить на это место';
      div.addEventListener('click', () => {
        if (seekFn) seekFn(Math.max(0, line.t));
      });
      line.el = div;
      lyricsEl.appendChild(div);
    }
  }

  // Активная строка: яркая, заливается слева направо; остальные полупрозрачные.
  function renderProgress(posMs) {
    lastPosMs = posMs;
    if (!lines.length) return;
    const eff = posMs;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].t <= eff) idx = i; else break;
    }
    if (idx === activeIndex) return;
    if (activeIndex >= 0 && lines[activeIndex] && lines[activeIndex].el) {
      lines[activeIndex].el.classList.remove('ly-line--current');
      lines[activeIndex].el.style.background = '';
    }
    activeIndex = idx;
    if (idx >= 0 && lines[idx].el) {
      const el = lines[idx].el;
      el.classList.add('ly-line--current');
      // Заливка строки слева направо: от её времени до начала следующей строки.
      const start = lines[idx].t;
      const end = (idx + 1 < lines.length) ? lines[idx + 1].t : start + 4000;
      const span = Math.max(1, end - start);
      const p = Math.min(1, Math.max(0, (eff - start) / span));
      el.style.background = 'linear-gradient(90deg, rgba(var(--accent-rgb, 255, 85, 0), 0.55) ' +
        (p * 100).toFixed(1) + '%, rgba(255, 255, 255, 0.04) ' + (p * 100).toFixed(1) + '%)';
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function resetState() {
    lines = [];
    activeIndex = -1;
    lastPosMs = 0;
    durationMs = 0;
    if (lyricsEl) lyricsEl.replaceChildren();
    setNoLyrics(true);
  }

  // ---------- публичный API (вызывает player.js) ----------

  function handleTrack(info) {
    const trackId = info && info.trackId != null ? String(info.trackId) : null;
    // Текст ищем один раз на трек: повторные вызовы для того же id (PLAY,
    // READY, skip, запасной таймер) ничего не делают — найденный текст не трогаем.
    if (trackId !== null && trackId === currentTrackId) return;
    currentTrackId = trackId;
    const myEpoch = ++epoch; // ответ для уже переключённого трека будет проигнорирован
    lines = [];
    activeIndex = -1;
    lastPosMs = 0;
    durationMs = (info && Number.isFinite(info.durationMs)) ? info.durationMs : 0;
    if (lyricsEl) lyricsEl.replaceChildren();
    // Пока текст ищется, раскладку не трогаем (класс no-lyrics не ставим).
    fetchSyncedLyrics(info && info.artist, info && info.title)
      .then((item) => {
        if (myEpoch !== epoch) return; // трек уже сменился — игнорируем
        if (!item) { setNoLyrics(true); return; }
        const parsed = parseLRC(item.syncedLyrics);
        if (!parsed.length) { setNoLyrics(true); return; }
        lines = parsed;
        renderLines();
        setNoLyrics(false); // текст есть — две колонки
        renderProgress(lastPosMs);
      })
      .catch(() => {
        if (myEpoch !== epoch) return;
        setNoLyrics(true);
      });
  }

  function progress(posMs) {
    if (!lines.length) return;
    renderProgress(posMs);
  }

  function setSeek(fn) {
    seekFn = typeof fn === 'function' ? fn : null;
  }

  function reset() {
    epoch++;
    currentTrackId = null; // новая загрузка — следующий трек ищем заново
    resetState();
  }

  window.Lyrics = { handleTrack, progress, setSeek, reset };
})();
