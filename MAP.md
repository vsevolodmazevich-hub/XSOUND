# MAP.md — XSOUND: карта проекта

Electron-приложение: проигрыватель SoundCloud-плейлистов, своих MP3 и караоке.
Запуск: `npm start` (Electron-оболочка + локальный сервер 127.0.0.1:47831).

## Оболочка и сервер

- **main.js** — Electron: BrowserWindow 1000×700 + http-сервер на
  127.0.0.1:47831, отдаёт любой файл из корня проекта (MIME_TYPES:
  .html/.css/.js/.json/.svg/.png/.jpg/.ico). Сервер статический — новые
  файлы (osu.js/osu.css и т.п.) подключаются через index.html без правок
  main.js.
- **index.html** — разметка: #settings-modal (темы, «Вид главной»,
  «Цвета из обложки»), #drawer (ввод плейлиста, #track-list, «Мои файлы»),
  #stage (левая колонка: обложка, название/автор, контролы, #widget-host;
  правая колонка #lyrics — караоке). Порядок скриптов: settings.js,
  lyrics.js, player.js, local.js, home.js, osu.js.

## Логика

- **player.js** — SoundCloud Widget API: загрузка плейлиста, текущий трек,
  события документа `xsound:track` (id, title, artist, artwork, duration,
  permalink, playlistUrl) и `xsound:playing` ({playing}). Публичный API
  `window.XSound`: loadPlaylist(url), playSoundById(id, autoplay),
  getSounds(cb), pauseWidget(), pickCover(src). Логику воспроизведения не
  трогать — другие файлы используют только этот API.
- **home.js / home.css** — главный экран «Карточки» (#home-screen,
  z-index 10): карточки сохранённых плейлистов (localStorage
  xsound.playlists, поле cover — обложка плейлиста) и история, обложки
  с запасными вариантами и заглушкой ♪.
- **osu.js / osu.css** — главный экран «Осу» (включение: класс
  body.main-osu): треки текущего плейлиста вертикальной лесенкой в правой
  части окна (ширина 60%). sel — выбранный трек, всегда по центру; высота
  и отступ строк зависят от d = |i − sel| (130/112/94/80 px; 0/32/64/96 px;
  зазор 2 px; рисуются d ≤ 6). Колесо (троттлинг 80 мс) и стрелки ↑/↓
  меняют sel; клик — sel = i и проигрывание. Текст — textContent.
- **settings.js** — настройки: темы (xsound.theme: cover/black/light/neon,
  через body[data-theme] + CSS-переменные в style.css), акцентные цвета из
  обложки (xsound.artColors: canvas 32×32 → два насыщенных цвета →
  --accent/--accent-rgb/--accent-2/--on-accent), «Вид главной»
  (xsound.mainView: cards/osu → body.main-osu).
- **lyrics.js** — правая колонка #lyrics: текст караоке (строчная
  подсветка текущего трека); при открытии ставится body.karaoke-open
  (главный экран скрывается).
- **local.js** — раздел «Мои файлы» в #drawer: свои MP3 через
  HTMLAudioElement; переключатель «8D» — Web Audio (StereoPannerNode +
  LFO 1/8 Гц). Взаимное исключение со SoundCloud через pauseWidget()
  и xsound:playing.

## Стили

- **style.css** — базовые переменные тем (body[data-theme]: cover/black/
  light/neon), .glass-btn, .theme-btn, .track-row, контролы (#stage).
- **home.css** — карточки главной (#home-screen: z-index 10).
- **osu.css** — вид «Осу» (#osu-screen: z-index 10, скрыт при
  body:not(.main-osu) и body.karaoke-open; #osu-ladder width:60%
  margin-left:auto; .osu-row position:absolute right:0, transition
  top/height/left 0.2s, фоновый слой blur(14px) brightness(0.45)).

## Документация

- **STATUS.md** — журнал готовых заходов (новые секции сверху).
- **PLAN.md** — прежний план развития.
- **MAP.md** — этот файл: карта файлов и точек расширения.