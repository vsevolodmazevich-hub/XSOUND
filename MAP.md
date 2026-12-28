# MAP.md — XSOUND: карта проекта

Electron-приложение: проигрыватель SoundCloud-плейлистов, своих MP3 и караоке.
Запуск: `npm start` (Electron-оболочка + локальный сервер 127.0.0.1:47831).

## Оболочка и сервер

- **preload.js** — мост renderer↔main (contextIsolation): единственная
  функция window.xsound.toggleManta() → ipcRenderer.send('manta:toggle').
  Подключён к главному окну. Боковые копии окна («Манта», main.js):
  два безрамочных окна по 280px слева/справа от главного, focusable:false
  + setIgnoreMouseEvents(true); кадры из capturePage() 5 раз/с →
  manta-copy.html (синий оттенок CSS filter, opacity 0.85); если нет места
  по бокам — временный выход из полного экрана и уменьшение главного окна;
  выключение — через 20 с, повторным нажатием или закрытием главного окна
  (возврат прежнего размера/полного экрана).
- **manta-copy.html** — страница копии окна: img на весь экран, CSS filter
  (sepia + hue-rotate) синий оттенок, opacity 0.85; window.__mantaFrame(url)
  ставит data-URL кадра (вызывается из main через executeJavaScript).
- **main.js** — Electron: BrowserWindow 1000×700 + http-сервер на
  127.0.0.1:47831, отдаёт любой файл из корня проекта (MIME_TYPES:
  .html/.css/.js/.json/.svg/.png/.jpg/.ico). Сервер статический — новые
  файлы (osu.js/osu.css и т.п.) подключаются через index.html без правок
  main.js. Исключение — маршрут `/meta?id=ЧИСЛО` (handleMeta): прокси
  SoundCloud oembed (https://soundcloud.com/oembed?format=json&url=...),
  принимает только цифры, отдаёт {title, author_name, thumbnail_url};
  429 проксируется как 429, ошибки сети — 502. MIME_TYPES дополнен
  '.mp3': 'audio/mpeg'. Из /assets/ отдаются только manta.png и
  manta.mp3 (белый список ASSETS_ALLOWED), прочие пути /assets/* — 403.
- **index.html** — разметка: #drawer — единая боковая панель (z-index 60,
  выше всех слоёв) с вкладками .drawer-tab «Треки»/«Настройки»:
  #panel-tracks (select сохранённых плейлистов #drawer-playlists,
  ввод плейлиста #playlist-url, #load-btn, #track-list,
  «Мои файлы») и #panel-settings (темы, «Вид главной», «Цвета из
  обложки»), кнопка «Манта» #manta-btn (#manta-section: иконка
  assets/manta.png с SVG-фолбэком из трёх силуэтов, звук
  /assets/manta.mp3 — settings.js initManta; при каждом клике
  currentTime=0, Web Audio-фолбэк только при ошибке загрузки);
  #drawer-toggle и #settings-modal удалены. Панель
  открывается кнопкой-шестерёнкой #settings-btn в .row.controls
  (margin-left:auto, в потоке). В «Виде главной» три кнопки: карточки,
  осy, карусель (data-view-value="carousel"). Порядок скриптов дополнен
  carousel.js после osu.js; carousel.css подключён в <head>.
  #stage (левая колонка: обложка, название/автор, контролы, #widget-host;
  правая колонка #lyrics — караоке). Порядок скриптов: settings.js,
  lyrics.js, player.js, local.js, home.js, osu.js.

## Логика

- **player.js** — SoundCloud Widget API: загрузка плейлиста, текущий трек.
  bigArt(url): в ссылках sndcdn.com заменяет суффикс перед расширением
  (-large, -badge, -small, -tiny, -crop, -mini, -tNNNxNNN) на -t500x500;
  экспортируется как XSound.bigArt; coverCandidates строит кандидатов
  через него (первым -t500x500, затем исходный URL — фолбэк onerror).
  Диагностика: console.log '[XSOUND] cover URL' + naturalWidth.
  события документа `xsound:track` (id, title, artist, artwork, duration,
  permalink, playlistUrl) и `xsound:playing` ({playing}). Публичный API
  `window.XSound`: loadPlaylist(url), playSoundById(id, autoplay),
  getSounds(cb), pauseWidget(), pickCover(src), bigArt(url), getCurrentTrack(cb) —
  единый источник текущего трека для видов: cb({id, index}); основной
  путь widget.getCurrentSound + поиск в списке по id, запасной —
  widget.getCurrentSoundIndex, cb(null) нет виджета. Логику
  воспроизведения не трогать — другие файлы используют только этот API.
- **home.js / home.css** — главный экран «Карточки» (#home-screen,
  z-index 10): карточки сохранённых плейлистов (localStorage
  xsound.playlists, поле cover — обложка плейлиста) и история, обложки
  с запасными вариантами и заглушкой ♪. Публичный API `window.XSPlaylists`:
  list() — копия массива сохранённых плейлистов, load(url) — загрузка
  (тот же localStorage и та же функция добавления, используется osu.js).
- **osu.js / osu.css** — главный экран «Осу» (включение: класс
  body.main-osu): при каждом показе вида (watchBodyClass →
  alignToCurrent) позиция ставится сразу на играющий трек виджета
  (XSound.getCurrentTrack; pos=target=индекс, без прокрутки от 0, работает
  на паузе); если список не загрузился — id запоминается (desiredId) и
  применяется в syncList; xsound:track с новым id центрирует трек
  (lastTrackId — повторные события позицию не трогают). Треки текущего
  плейлиста вертикальной лесенкой в правой
  части окна (ширина 60%). sel — выбранный трек, всегда по центру; высота
  и отступ строк зависят от d = |i − pos| (170/144/122/104 px; 0/32/64/96 px;
  зазор 2 px; рисуются d ≤ 6); все высоты × k = clamp(innerHeight/900,
  0.7, 1.2), k пересчитывается при resize (CSS-переменная --osu-k
  масштабирует шрифты в osu.css; обложка следует за высотой строки).
  Прокрутка — инерция: wheel: velocity += e.deltaY × 0.0022 (|velocity|
  ≤ 0.6); каждый кадр dt = время кадра/16.7, pos += velocity×dt,
  velocity ×= 0.92^dt; при |velocity| < 0.03 — плавно доводка
  pos += (round(pos)−pos)×0.12×dt; pos в границах списка, на краю
  velocity = 0. Стрелки ↑/↓ — target ±1 трек (та же плавная доводка);
  клик — sel = i и проигрывание. Текст — textContent.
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
  Публичный API `window.XSMeta = { ensure(list, center, need), lookup(id),
  onChange(cb) }` — общая очередь /meta и общий кэш для других видов
  (использует carousel.js). Новый кэш xsound.meta.done — id с уже
  полученным ответом не запрашиваются повторно.
  Левые 40% ширины (только при body.view-osu): #osu-now — обложка
  играющего трека (fixed, квадрат min(100%, 100vh - 390px), скругление
  24px; под ней название/автор в одну строку с многоточием; нет обложки —
  нота; обновляется на xsound:track); #osu-plbar — полоса плейлистов
  (bottom:202px, высота 48px) с названием текущего плейлиста и стрелкой;
  клик открывает список вверх (#osu-pllist, max-height:40vh): сохранённые
  плейлисты (клик — XSPlaylists.load и закрытие) и последняя строка
  «+ Добавить плейлист» → поле ссылки (buildAddForm). Закрытие также по
  клику вне и Esc. Панель плеера — существующая .row.controls,
  переопределена при body.view-osu (fixed, left:16px, bottom:110px,
  width:calc(40vw - 32px)); #seek flex:1 min-width:60px, #volume 80px.
  #osu-ladder получает margin-left:40% (лесенка — правые 60%).
  Если плейлистов нет — по центру вместо надписи показывается форма
  «ссылка + Загрузить».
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
  (xsound.mainView: cards/osu/carousel → body.main-osu или
  body.main-carousel). Управляет единой
  боковой панелью #drawer (body.panel-open): вкладки «Треки»/«Настройки»
  (последняя использованная — xsound.panelTab), открытие/закрытие
  шестерёнкой, Esc (capture + stopImmediatePropagation — не даёт
  home.js закрыть караоке), клик вне панели. Кнопка «Манта»
  (initManta): иконка assets/manta.png, при отсутствующем файле —
  SVG-фолбэк (три силуэта манта, цвет --accent); клик — отдельный
  Audio assets/manta.mp3, при ошибке — короткий звук Web Audio.
- **lyrics.js** — правая колонка #lyrics: текст караоке (строчная
  подсветка текущего трека); при открытии ставится body.karaoke-open
  (главный экран скрывается).
- **local.js** — раздел «Мои файлы» в #drawer: свои MP3 через
  HTMLAudioElement; переключатель «8D» — Web Audio (StereoPannerNode +
  LFO 1/8 Гц). Взаимное исключение со SoundCloud через pauseWidget()
  и xsound:playing.

## Стили

- **style.css** — базовые переменные тем (body[data-theme]: cover/black/
  light/neon), .glass-btn, .theme-btn, .track-row, .manta-btn (кнопка «Манта»),
  контролы (#stage).
  .row.controls поднята position:relative z-index 11 (шестерёнка видна
  и кликабельна в обоих видах главной без position-хаков); #drawer —
  z-index 60, выше всех слоёв; стили вкладок .drawer-tabs/.drawer-tab.
- **home.css** — карточки главной (#home-screen: z-index 10).
  При body.view-home (класс ставит home.js, пока видна главная с
  карточками): .row.controls зафиксирована внизу (fixed, left/right:38px,
  bottom:24px, width:auto, z-index 12), блок .mini-texts перенесён в начало
  панели (width:240px; flex-shrink:0; многоточие; клик — openKaraoke),
  #seek flex:1, #mini-panel скрыта, #home-screen padding-bottom:140px.
- **osu.css** — вид «Осу» (#osu-screen: z-index 10, непрозрачная
  подложка var(--panel), скрыт при body:not(.main-osu) и
  body.karaoke-open; #osu-ladder с margin-left:40%; .osu-row
  position:absolute right:0, transition top/height/left 0.2s, фоновый
  слой blur(14px) brightness(0.45)). Класс body.view-osu ставится на
  body при показанной лесенке и снимается в плеере/других видах (osu.js,
  watchBodyClass). Под ним — левые 40%: #osu-now (обложка играющего
  трека, square min(100%, 100vh - 390px), radius 24px, object-fit
  cover), #osu-plbar + #osu-pllist (полоса плейлистов, список вверх,
  max-height 40vh), переопределённая .row.controls (fixed, left:16px,
  bottom:110px, width calc(40vw - 32px), gap:8px), #seek flex:1
  min-width:60px, #volume width:80px; всё скрыто при body:not(.view-osu).
  @media (max-width:1250px) для body.view-osu: панель плеера во всю
  ширину (left/right:16px, bottom:16px, width:auto), #seek flex:1
  min-width:60px, #volume 80px, кнопки flex-shrink:0; #osu-plbar
  bottom:108px, min-width:220px; обложка ограничена calc(100vh - 220px),
  #osu-ladder bottom:100px (лесенка выше панели). При max-height:600px
  скрыта подпись .osu-now-info.

- **carousel.js / carousel.css** — главный экран «Карусель» (включение:
  класс body.main-carousel, вид активен — body.view-carousel): обложки
  треков текущего плейлиста в ряд с поворотом вдоль Y. d = i - pos;
  translateX(d*stepPx) scale(1 - min(|d|,3)*0.12) rotateY(-35deg*sign(d))
  (stepPx — кэш CSS-переменной --car-step, читается в refreshStep при
  смене классов body; ряд 340px → var(--car-row), при
  body.view-carousel:not(.no-lyrics) --car-row: min(340px,
  calc(100vh - --car-top - --car-bottom)) — карточки уменьшаются,
  а не сдвигаются вбок);
  #carousel-stage с perspective:1200px; рисуются только |d| <= 4;
  центральная ровная и ярче, дальние темнее. Колесо (100 ед deltaY = 1
  шаг) и стрелки меняют target; pos += (target-pos)*0.12 в rAF. Клик по
  боковой центрирует, по центральной — XSound.playSoundById(id, true).
  #carousel-now — название и автор под центральной. Фон вида —
  размытая обложка центрального трека: #carousel-bg с двумя слоями
  .carousel-bg-layer, кроссфейд 0.8 с (setBg в updateNow). Сверху по
  центру #carousel-clock: дата и крупные часы (тик раз в секунду).
  Верхней строки (select плейлистов, поиск, своя шестерёнка) больше
  нет: выбор сохранённых плейлистов — в #drawer (вкладка «Треки», select
  #drawer-playlists; синхронизирует home.js, change → openPlaylist,
  карусель подхватывает через свой опрос getSounds). Шестерёнка —
  существующая #settings-btn в панели плеера (body.view-carousel .
  controls-corner больше не скрывается; панель #drawer, z-index 60,
  выше карусели, z-index 10). Стрелки ←/→ и кнопки «назад/дальше»
  панели плеера листают карусель к треку: событие xsound:track
  (onTrackEvent) центрирует играющий трек; при каждом показе вида
  (watchBodyClass → alignToCurrent) позиция ставится сразу на играющий
  трек виджета (XSound.getCurrentTrack, pos=target без прокрутки от 0,
  работает на паузе); список не загрузился — id запоминается (desiredId)
  и применяется в syncList; стрелки в полях ввода
  (INPUT/TEXTAREA) не перехватываются. Форма «ссылка + Загрузить» в
  центре (#carousel-empty) показывается только когда сохранённых
  плейлистов нет совсем (XSPlaylists.list().length === 0).
  Строка выбора плейлиста над панелью плеера (#carousel-pickerbar,
  carousel.js/css): видна только при body.view-carousel +
  body.carousel-picker (класс ставит syncPicker, когда вид активен и
  sounds пуст). position:fixed; left:50%; transform:translateX(-50%);
  width:min(900px, 100vw - 48px); bottom задаёт positionPicker()
  (16px выше панели плеера); стеклянная, цвета из переменных темы.
  Ряд кнопок сохранённых плейлистов (XSPlaylists.list, textContent)
  с горизонтальной прокруткой (колесо → scrollLeft) и кнопка
  «+ Добавить» (поле ссылки + «Загрузить»; если плейлистов нет —
  поле видно сразу). Клик по плейлисту → startLoad(): существующая
  XSPlaylists.load(url) без автопроизведения, статус «Загружаю…»,
  таймаут 15 с → «Не удалось загрузить» и возврат выбора; треки
  пришли → строка скрыта, карусель на первом треке. Смена плейлиста
  через шестерёнку вкладка «Треки» подхватывается опросом getSounds.
  Панель плеера при body.view-carousel — стеклянная «таблетка»
  (bottom:24px по центру, width:min(900px, calc(100vw - 48px)),
  border-radius:999px); #carousel-screen имеет padding --car-top/
  --car-bottom (200/150px), поэтому карусель не заезжает на часы,
  «таблетку» и плеер. Список: getSounds каждые 1,5 с, пока вид
  активен (MutationObserver). Плейлиста нет — форма «ссылка +
  Загрузить» (XSPlaylists.load).
  Темы (carousel.css): все цвета — var() без фолбэков (#carousel-screen
  --panel, noart --glass, ♪ --accent, центральная rgba(var(--accent-rgb)));
  body[data-theme] #carousel-bg { display:none } — в темах «Чёрная»,
  «Светлая», «Неон» размытая обложка скрыта, фон и панель плеера берутся
  из переменных темы (style.css); в «Обложка» виден размытый арт.
  Караоке-окно: при body.view-carousel блок #lyrics (тот же элемент,
  логика lyrics.js, без копии) становится стеклянной панелью сверху по
  центру окна (position:fixed; top:24px; left:50%;
  transform:translateX(-50%); bottom:auto; width:min(900px,
  100vw - 48px); height:160px; z-index:11; прокрутка без полосы,
  текст по центру; текущая строка крупнее — carousel.css
  .ly-line--current font-size:30px, прокрутка к ней — lyrics.js
  scrollIntoView block:'center'; видно 3 строки). При
  body.view-carousel:not(.no-lyrics) #carousel-screen получает
  --car-top:216px и --car-row через min() — карусель остаётся по
  центру всего окна (padding-left и уменьшение шага убраны),
  карточки уменьшаются, а не сдвигаются вбок; при body.no-lyrics
  #lyrics скрыт style.css. Колесо над текстом листает только #lyrics
  (обработчик wheel висит на #carousel-stage, окно текста вне него).
  При уходе из вида класс view-carousel снимается — #lyrics
  возвращается в обычную раскладку.
  Смена темы мгновенная (CSS-переменные на body[data-theme]).
  Обложки: coverCandidates(sound) — XSound.pickCover (player.js:
  -large → -t500x500, затем исходный URL) + обложка из кэша /meta
  (XSMeta.lookup); img.onerror идёт по цепочке кандидатов, все
  исчерпаны → .carousel-row--noart. Добор метаданных — через общий
  window.XSMeta (osu.js), без дублирования очереди и кэша: предикат
  needsMeta (нет title ИЛИ нет обложки), queueMeta() при syncList,
  step (листание) и onTrackEvent; XSMeta.onChange(onMetaChanged)
  сразу обновляет обложки рядов и центр; updateNow мержит
  title/автора с кэшем /meta.

## Документация

- **STATUS.md** — журнал готовых заходов (новые секции сверху).
- **PLAN.md** — прежний план развития.
- **MAP.md** — этот файл: карта файлов и точек расширения.