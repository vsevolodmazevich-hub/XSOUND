# MAP.md — XSOUND: карта проекта

Electron-приложение: проигрыватель SoundCloud-плейлистов, своих MP3 и караоке.
Запуск: `npm start` (Electron-оболочка + локальный сервер 127.0.0.1:47831).

## Оболочка и сервер

- **main.js** — Electron: BrowserWindow 1000×700 + http-сервер на
  127.0.0.1:47831, отдаёт любой файл из корня проекта (MIME_TYPES:
  .html/.css/.js/.json/.svg/.png/.jpg/.ico). Сервер статический — новые
  файлы (osu.js/osu.css и т.п.) подключаются через index.html без правок
  main.js. Исключение — маршрут `/meta?id=ЧИСЛО` (handleMeta): прокси
  SoundCloud oembed (https://soundcloud.com/oembed?format=json&url=...),
  принимает только цифры, отдаёт {title, author_name, thumbnail_url};
  429 проксируется как 429, ошибки сети — 502.
- **index.html** — разметка: #drawer — единая боковая панель (z-index 60,
  выше всех слоёв) с вкладками .drawer-tab «Треки»/«Настройки»:
  #panel-tracks (ввод плейлиста #playlist-url, #load-btn, #track-list,
  «Мои файлы») и #panel-settings (темы, «Вид главной», «Цвета из
  обложки»); #drawer-toggle и #settings-modal удалены. Панель
  открывается кнопкой-шестерёнкой #settings-btn в .row.controls
  (margin-left:auto, в потоке).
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
  с запасными вариантами и заглушкой ♪. Публичный API `window.XSPlaylists`:
  list() — копия массива сохранённых плейлистов, load(url) — загрузка
  (тот же localStorage и та же функция добавления, используется osu.js).
- **osu.js / osu.css** — главный экран «Осу» (включение: класс
  body.main-osu): треки текущего плейлиста вертикальной лесенкой в правой
  части окна (ширина 60%). sel — выбранный трек, всегда по центру; высота
  и отступ строк зависят от d = |i − sel| (130/112/94/80 px; 0/32/64/96 px;
  зазор 2 px; рисуются d ≤ 6). Прокрутка: e.deltaY суммируется, каждые 100
  ед = 1 щелчок = target ±1; щелчки чаще 80 мс копят boost, через 150 мс
  после последнего добавляет 1–4 трека в ту же сторону; в rAF
  pos += (target − pos) × 0.12; target в границах списка. Стрелки ↑/↓ —
  target ±1; клик — sel = i и проигрывание. Текст — textContent.
  Метаданные: кэш localStorage (ключ xsound.trackMeta.<ссылка плейлиста>) —
  title/автор/обложка по id; при смене плейлиста показывается из кэша сразу,
  затем widget.getSounds каждые 1,5 с (до 20 раз), пока у всех есть title;
  пустые значения не затирают, ответы старого плейлиста игнорируются.
  Добор названий: для треков без title osu.js шлёт /meta?id= не более 2
  одновременно, в очередь сначала видимые в лесенке (|i − target|); из title
  убирается хвост « by автор»; ответ кэшируется в localStorage
  (xsound.meta.byId — глобально по id + xsound.trackMeta.<url> — по
  плейлисту), сразу refreshRows(); при 429 блок 30 с, при иной ошибке 60 с,
  затем id сам возвращается в очередь (scheduleMetaRetry).
  Слева панель #osu-side: кнопка «Добавить плейлист» (открывает форму
  «ссылка + Загрузить» через window.XSPlaylists.load) и список сохранённых
  плейлистов (клик — загрузка; перерисовка на polling-тике). Если
  плейлистов нет — по центру вместо надписи показывается та же форма.
  #osu-screen имеет непрозрачную подложку var(--panel); шестерёнка
  #settings-btn поднята над оверлеем z-index'ом .row.controls (11).
  Клик по строке: включение трека, доводка target к кликнутому, анимация
  0.35 с (выбранная scale 1.05, остальные translateX 140px + opacity 0),
  затем body.karaoke-open; MutationObserver при снятии karaoke-open
  (кнопка «назад»/Esc) вызывает resetAnimation — возврат на тот же трек.
- **settings.js** — настройки: темы (xsound.theme: cover/black/light/neon,
  через body[data-theme] + CSS-переменные в style.css), акцентные цвета из
  обложки (xsound.artColors: canvas 32×32 → два насыщенных цвета →
  --accent/--accent-rgb/--accent-2/--on-accent), «Вид главной»
  (xsound.mainView: cards/osu → body.main-osu). Управляет единой
  боковой панелью #drawer (body.panel-open): вкладки «Треки»/«Настройки»
  (последняя использованная — xsound.panelTab), открытие/закрытие
  шестерёнкой, Esc (capture + stopImmediatePropagation — не даёт
  home.js закрыть караоке), клик вне панели.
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
  .row.controls поднята position:relative z-index 11 (шестерёнка видна
  и кликабельна в обоих видах главной без position-хаков); #drawer —
  z-index 60, выше всех слоёв; стили вкладок .drawer-tabs/.drawer-tab.
- **home.css** — карточки главной (#home-screen: z-index 10).
- **osu.css** — вид «Осу» (#osu-screen: z-index 10, непрозрачная
  подложка var(--panel), скрыт при body:not(.main-osu) и
  body.karaoke-open; #osu-side — левая панель плейлистов; #osu-ladder
  flex-остаток справа; .osu-row position:absolute right:0, transition
  top/height/left 0.2s, фоновый слой blur(14px) brightness(0.45)).
  Класс body.view-osu ставится на body при показанной лесенке и снимается
  в плеере/других видах (osu.js, watchBodyClass). При нём osu.css
  фиксирует .row.controls по центру внизу (fixed, bottom:110px,
  width min(1320px, calc(100vw - 48px)), z-index 12), #seek flex:1.

## Документация

- **STATUS.md** — журнал готовых заходов (новые секции сверху).
- **PLAN.md** — прежний план развития.
- **MAP.md** — этот файл: карта файлов и точек расширения.