// local.js — XSOUND: «Мои файлы» — проигрывание своих MP3 и режим «8D».
//
// Свои MP3 играют через HTMLAudioElement. Переключатель «8D» пропускает звук
// через Web Audio API: MediaElementAudioSourceNode → StereoPannerNode →
// destination. Панорама модулируется LFO — OscillatorNode с частотой 1/8 Гц
// (период 8 секунд): плавное движение слева направо и обратно.
//
// Взаимное исключение со SoundCloud:
//   - играет локальный MP3 → виджет SoundCloud ставится на паузу
//     (window.XSound.pauseWidget(), добавлен в player.js);
//   - играет трек SoundCloud (событие документа xsound:playing) →
//     локальный трек ставится на паузу.
// Когда играет трек SoundCloud, переключатель «8D» неактивен и показывается
// подпись «только для своих файлов».

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const els = {
    input: $('local-files-input'),
    pick: $('local-pick-btn'),
    list: $('local-list'),
    status: $('local-status'),
    d8: $('d8-toggle'),
    d8Caption: $('d8-caption'),
  };

  const D8_PERIOD_SEC = 8; // период LFO: плавное движение за 8 секунд

  let tracks = [];          // { id, name, url } — выбранные MP3 (object URL)
  let nextId = 1;
  let currentId = null;     // id играющего локального трека
  let audio = null;         // HTMLAudioElement (создаётся при первом проигрывании)
  let scPlaying = false;    // играет ли трек SoundCloud

  // Граф Web Audio (создаётся лениво, при первом включении «8D»).
  let ctx = null;
  let sourceNode = null;
  let panner = null;
  let lfo = null;
  let lfoGain = null;

  // ---------- статус ----------

  function setStatus(text, kind) {
    els.status.textContent = text || '';
    els.status.className = kind ? 'status status--' + kind : 'status';
  }

  // ---------- выбор файлов ----------

  function isMp3(file) {
    return file.type === 'audio/mpeg' || file.type === 'audio/mp3' || /\.mp3$/i.test(file.name);
  }

  function onFilesPicked() {
    const picked = Array.from(els.input.files || []);
    els.input.value = ''; // чтобы повторный выбор того же файла снова дал change
    let added = 0;
    for (const file of picked) {
      if (!isMp3(file)) continue;
      tracks.push({ id: nextId++, name: file.name, url: URL.createObjectURL(file) });
      added++;
    }
    if (!added) {
      setStatus('MP3 не выбраны.', 'err');
      return;
    }
    renderList();
    updateD8State();
    setStatus('Своих файлов: ' + tracks.length, 'ok');
  }

  // ---------- список своих треков ----------

  function renderList() {
    els.list.replaceChildren();
    if (!tracks.length) {
      const hint = document.createElement('div');
      hint.className = 'track-row track-row--empty';
      hint.textContent = 'Нажмите «Выбрать MP3», чтобы добавить свои файлы.';
      els.list.appendChild(hint);
      return;
    }
    tracks.forEach((track) => {
      const row = document.createElement('div');
      row.className = 'track-row';
      row.tabIndex = 0;
      row.title = track.name;
      row.dataset.trackId = String(track.id);
      const label = document.createElement('span');
      label.textContent = track.name;
      row.appendChild(label);
      row.addEventListener('click', () => playTrack(track.id));
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playTrack(track.id); }
      });
      els.list.appendChild(row);
    });
    markCurrentRow();
  }

  function markCurrentRow() {
    const rows = els.list.children;
    for (let i = 0; i < rows.length; i++) {
      const isCurrent = currentId != null && rows[i].dataset.trackId === String(currentId);
      rows[i].classList.toggle('track-row--current', isCurrent);
    }
  }

  // ---------- проигрывание ----------

  function getAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('play', onLocalPlay);
    audio.addEventListener('ended', () => { currentId = null; markCurrentRow(); });
    audio.addEventListener('error', () => {
      setStatus('Не удалось воспроизвести файл.', 'err');
      currentId = null;
      markCurrentRow();
    });
    return audio;
  }

  function playTrack(id) {
    const track = tracks.find((t) => t.id === id);
    if (!track) return;
    const a = getAudio();

    if (currentId === id) {
      // Повторный клик по играющему треку — пауза/продолжение.
      if (a.paused) { a.play().catch(onPlayError); } else { a.pause(); }
      return;
    }

    currentId = id;
    markCurrentRow();
    a.src = track.url;
    a.play().catch(onPlayError);
  }

  function onPlayError() {
    setStatus('Браузер не запустил воспроизведение — попробуйте ещё раз.', 'err');
  }

  // play у AudioElement не блокируется, пока SoundCloud играет только формально:
  // при старте своего MP3 ставим виджет SoundCloud на паузу.
  function onLocalPlay() {
    if (window.XSound && typeof window.XSound.pauseWidget === 'function') {
      window.XSound.pauseWidget();
    }
  }

  // ---------- Web Audio: режим «8D» ----------

  function audioContextSupported() {
    return Boolean(window.AudioContext || window.webkitAudioContext);
  }

  // Граф строится один раз: источник → панорама → выход.
  // MediaElementAudioSourceNode можно создать только для одного элемента,
  // поэтому создаём лениво и больше не пересоздаём.
  function ensureGraph() {
    if (ctx) return true;
    if (!audioContextSupported()) return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    sourceNode = ctx.createMediaElementSource(getAudio());
    panner = ctx.createStereoPanner();
    sourceNode.connect(panner);
    panner.connect(ctx.destination);
    return true;
  }

  function resumeContext() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  // LFO: синусоидальный осциллятор с частотой 1/8 Гц модулирует pan
  // (период 8 секунд — плавное движение слева направо и обратно).
  function startLfo() {
    stopLfo();
    lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1 / D8_PERIOD_SEC;
    lfoGain = ctx.createGain();
    lfoGain.gain.value = 1; // размах панорамы ±1 (от левого края до правого)
    lfo.connect(lfoGain);
    lfoGain.connect(panner.pan);
    lfo.start();
  }

  function stopLfo() {
    if (!lfo) return;
    try { lfo.stop(); } catch (_) { /* уже остановлен */ }
    lfo.disconnect();
    if (lfoGain) lfoGain.disconnect();
    lfo = null;
    lfoGain = null;
  }

  function apply8D() {
    const on = Boolean(els.d8.checked) && els.d8.disabled === false;
    if (!on) {
      stopLfo();
      if (panner && ctx) panner.pan.setValueAtTime(0, ctx.currentTime);
      return;
    }
    if (!ensureGraph()) {
      els.d8.checked = false;
      setStatus('8D недоступен: нет поддержки Web Audio API.', 'err');
      return;
    }
    resumeContext();
    startLfo();
  }

  // ---------- состояние переключателя «8D» ----------

  function updateD8State() {
    const hasFiles = tracks.length > 0;
    // Неактивен, пока играет SoundCloud или пока вообще нет своих файлов.
    els.d8.disabled = scPlaying || !hasFiles;
    // Подпись «только для своих файлов» — когда играет трек SoundCloud.
    els.d8Caption.hidden = !scPlaying;
  }

  // ---------- взаимное исключение со SoundCloud ----------

  document.addEventListener('xsound:playing', (e) => {
    const playing = Boolean(e.detail && e.detail.playing);
    scPlaying = playing;
    // SoundCloud начал играть — ставим свой трек на паузу.
    if (playing && audio && !audio.paused) audio.pause();
    updateD8State();
  });

  // ---------- инициализация ----------

  function init() {
    els.pick.addEventListener('click', () => els.input.click());
    els.input.addEventListener('change', onFilesPicked);
    els.d8.addEventListener('change', apply8D);
    renderList();
    updateD8State();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();