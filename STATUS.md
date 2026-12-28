# STATUS.md — XSOUND

## Готово (вид «Осу»: крупные плитки с масштабом, инерция колеса)

- **osu.js**: высоты плиток по d = 170/144/122/104 px (d≥3), умноженные
  на k = clamp(window.innerHeight/900, 0.7, 1.2); k пересчитывается при
  resize (onResize: пересчёт таблицы S и CSS-переменной --osu-k).
  Колесо: velocity += e.deltaY * 0.0022, |velocity| ≤ 0.6; каждый кадр
  dt = время кадра/16.7, pos += velocity*dt, velocity *= 0.92^dt; при
  |velocity| < 0.03 — плавно доводка pos до ближайшего трека
  (pos += (round(pos)−pos)*0.12*dt); pos в границах списка, на краю
  velocity = 0. Старые счётчики щелчков/boost удалены. Стрелки ↑/↓ —
  target ровно ±1 трек (доводка 0.12*dt). Воспроизведение не менялось.
- **osu.css**: .osu-title/.osu-artist масштабируются через
  calc(Npx * var(--osu-k, 1)); обложка .osu-cover уже следовала за
  высотой строки (calc(100% − 20px)).
- MAP.md обновлён.

## Готово (вид «Осу» в маленьком окне: панель, полоса, обложка, лесенка)

- **osu.css**: в конец добавлен @media (max-width:1250px) для
  body.view-osu: панель плеера .row.controls — fixed, left/right:16px,
  bottom:16px, width:auto, transform:none (фон не уже кнопок, шестерёнка
  не вылезает); #seek flex:1 min-width:60px, #volume width:80px,
  кнопки flex-shrink:0; #osu-plbar — left:16px, bottom:108px,
  width:calc(40vw - 32px), min-width:220px; обложка .osu-now-cover
  ограничена min(100%, calc(100vh - 220px)) — не заезжает на полосу
  плейлистов; #osu-ladder bottom:100px — лесенка заканчивается выше
  панели. Отдельный @media (max-height:600px) скрывает подпись
  .osu-now-info под обложкой, когда не помещается по высоте.
- osu.js, логика воспроизведения, другие виды не менялись.
- MAP.md обновлён.

## Готово (звук «Манта»: assets/manta.mp3)

- **assets/manta.mp3** (новый): копия assets/dota2-manta.mp3 — файл
  manta.mp3 отсутствовал, кнопка всегда играла сгенерированный Web Audio.
- **settings.js** playManta(): new Audio('/assets/manta.mp3')
  (абсолютный путь), при каждом клике currentTime = 0 → с начала;
  при ошибке загрузки/проигрывания — console.error с причиной и только
  тогда Web Audio-фолбэк. Два звука одновременно не играют.
- Сервер (main.js) уже отдавал .mp3 как audio/mpeg и разрешал
  /assets/manta.mp3 в белом списке — правок не потребовалось.

## Готово (кнопка «Манта»: боковые копии окна)

- **preload.js** (новый): contextIsolation сохранён; единственная
  функция `window.xsound.toggleManta()` — ipcRenderer.send('manta:toggle').
  Подключён в webPreferences главного окна.
- **manta-copy.html** (новый): страница копии — img на весь экран,
  CSS filter (sepia+hue-rotate 170deg) даёт синий оттенок, opacity 0.85;
  `window.__mantaFrame(url)` подставляет data-URL кадра.
- **main.js**: ipcMain.on('manta:toggle', toggleManta). При включении:
  если по бокам нет места (ширина главного + 2×280px > рабочей области
  экрана) — временный выход из полного экрана и уменьшение главного окна
  до (ширина экрана − 560px); создаются два безрамочных окна по 280px
  слева и справа (focusable:false, setIgnoreMouseEvents(true),
  skipTaskbar) — не активируются, клики игнорируют. setInterval каждые
  200 мс: mainWindow.webContents.capturePage() → toDataURL →
  executeJavaScript в каждую копию; копии следуют за главным окном.
  Через 20 с или повторным нажатием — stopManta: закрыть копии, остановить
  таймер, вернуть прежний размер (или полный экран). Копии закрываются
  вместе с главным окном (win.on('closed')).
- **settings.js**: клик по #manta-btn, кроме playManta(), вызывает
  window.xsound.toggleManta() (с проверкой наличия).
- STATUS.md, MAP.md — обновлены.

## Готово (кнопка «Манта» в настройках)

- **index.html**: в #panel-settings добавлена секция #manta-section с
  кнопкой #manta-btn («Манта») и иконкой #manta-icon (src
  assets/manta.png, hidden до load/error).
- **settings.js**: initManta() показывает секцию; при error иконки
  (файла нет) подставляется своя SVG-иконка (три одинаковых силуэта
  манта, цвет = текущий --accent). Клик — playManta(): отдельный
  Audio('assets/manta.mp3'); при ошибке загрузки — короткий звук
  Web Audio (осциллятор 220→880 Гц, ~0.4 с). Воспроизведение
  (player.js/osu/carousel) не тронуто.
- **main.js**: MIME_TYPES дополнен '.mp3': 'audio/mpeg'; для путей
  /assets/* отдаются только /assets/manta.png и /assets/manta.mp3
  (белый список ASSETS_ALLOWED), остальные пути /assets/* — 403.
- **style.css**: стили .manta-btn (как .theme-btn) и .manta-btn img.
- STATUS.md, MAP.md — обновлены.

## Готово (пиксельные обложки: единая bigArt → -t500x500)

- **player.js**: новая функция `bigArt(url)` — в ссылках sndcdn.com
  заменяет суффикс перед расширением (-large, -badge, -small, -tiny,
  -crop, -mini, любой -tNNNxNNN) на -t500x500; не-sndcdn и пустые —
  без изменений. Экспортируется как `XSound.bigArt`. `coverCandidates`
  теперь строит кандидатов через bigArt (не только «-large»). Диагностика
  играющего трека: console.log('[XSOUND] cover URL: …') и naturalWidth
  (после load, либо error → console.warn).
- **home.js**: #mini-art (мини-обложка плеера) берёт src через
  `XSound.bigArt`, при img.onerror — откат на исходный URL.
- **osu.js / carousel.js**: обложки из кэша /meta (XSMeta.lookup) тоже
  проходят через bigArt перед подстановкой в кандидатов.
- Старые ссылки из localStorage (xsound.playlists.cover,
  xsound.recent[].artwork, xsound.meta.byId) при отрисовке идут через
  coverCandidates → bigArt — миграция не нужна.
- **carousel.css**: у .carousel-row убран will-change (растеризация
  слоя мылила обложку). scale в layout() = 1 - min(|d|,3)*0.12 —
  никогда больше 1, центральная карточка в натуральную величину
  (var(--car-row), img width/height 100% object-fit:cover), боковые
  только уменьшаются.
- STATUS.md, MAP.md — обновлены.

## Готово (баг: после смены вида в «Осу»/«Карусели» выбран другой трек)

- **player.js**: новый публичный метод `XSound.getCurrentTrack(cb)` —
  единая функция текущего трека виджета для обоих видов. Основной путь:
  widget.getCurrentSound → поиск трека по id в кэше списка
  (findSoundIndex); запасной — widget.getCurrentSoundIndex (таймаут 300
  мс, если getCurrentSound не ответил). cb получает {id, index}, index = -1,
  если определить не удалось; нет виджета — cb({id:null,index:-1}).
  Воспроизведение, mountWidget и формат widget URL не тронуты.
- **osu.js**: при каждом показе вида (watchBodyClass, переход в
  isActive, включая возврат из плеера) — alignToCurrent(): XSound.
  getCurrentTrack → pos = target = индекс сразу (без прокрутки от 0,
  работает и на паузе). Если список ещё не загрузился — id сохраняется в
  desiredId и применяется в syncList, когда трек появится; выбор на 0 не
  сбрасывается. onTrackEvent: xsound:track с новым id центрирует трек
  (lastTrackId — повторные события позицию не трогают, пока пользователь
  сам листает); сброс pos=0/target=0 при смене плейлиста заменён на
  центрирование играющего трека. Повторные обновления названий/обложек
  позицию не сбрасывают (syncList применяет desiredId только при смене
  подписи списка).
- **carousel.js**: то же поведение: watchBodyClass при активации вида —
  alignToCurrent() (pos = target = индекс сразу); syncList применяет
  desiredId при догрузке списка; onTrackEvent центрирует только новый
  трек (lastTrackId). Дизайн, воспроизведение и виджет не менялись,
  при смене вида виджет не перезагружается.
- Пункт 5 (#osu-now слева = центральная карточка): оба вида центрируются
  на одном и том же id играющего трека, обложка #osu-now обновляется
  тем же событием xsound:track — расхождение устранено.
- settings.js не менялся (applyMainView лишь переключает классы body,
  на что уже реагируют MutationObserver в osu.js и carousel.js).
- STATUS.md, MAP.md — обновлены.

## Готово (карусель: строка выбора плейлиста над панелью плеера)

- **carousel.js**: новая строка выбора плейлиста #carousel-pickerbar
  (строится в buildDom, добавляется в body). Видна только при
  body.view-carousel + body.carousel-picker (класс ставит syncPicker(),
  когда вид активен и sounds пуст; снимается watchBodyClass при уходе
  из вида). Расположение: position:fixed; left:50%;
  transform:translateX(-50%); width:min(900px, 100vw - 48px);
  bottom задаёт positionPicker() — на 16px выше панели плеера.
  Содержимое: ряд кнопок сохранённых плейлистов (XSPlaylists.list(),
  текст — title/url через textContent) с горизонтальной прокруткой
  (wheel → scrollLeft), кнопка «+ Добавить» показывает поле ссылки +
  «Загрузить» (buildAddForm); если плейлистов нет — поле видно сразу.
  Клик по плейлисту → startLoad(): существующая XSPlaylists.load(url)
  (без автопроизведения), статус «Загружаю…», таймаут 15 с →
  «Не удалось загрузить» и возврат выбора; треки пришли (syncList)
  → строка скрывается, карусель на первом треке. Смена плейлиста через
  шестерёнку/«Треки» подхватывается тем же опросом getSounds.
  buildAddForm теперь тоже идёт через startLoad (статус и таймаут).
- **carousel.css**: стили #carousel-pickerbar (стеклянная, цвета из
  переменных темы --glass/--glass-border/--glass-shadow),
  .carousel-picker-row (ряд с overflow-x:auto, полоса скрыта),
  .carousel-pl-btn, .carousel-picker-status,
  .carousel-picker-addform; показ — только под
  body.view-carousel.carousel-picker.
- home.js, player.js — не изменялись (используются существующие
  XSPlaylists.list/load и XSound API). Воспроизведение и другие виды
  не тронуты.
- STATUS.md, MAP.md — обновлены.

## Готово (карусель: окно караоке #lyrics сверху по центру, карусель по центру окна)

- **carousel.css**: 1) Убраны сдвиг вбок и уменьшение при наличии
  текста: удалены padding-left:calc(32vw + 48px), --car-step:150px,
  --car-row:240px и max-width:min(56vw,640px) у #carousel-now —
  карусель, название и шаг (220px) снова по центру всего окна и
  прежнего размера во всех случаях. 2) Блок body.view-carousel #lyrics
  переехал наверх по центру: position:fixed; top:24px; left:50%;
  transform:translateX(-50%); bottom:auto; width:min(900px,
  100vw - 48px); height:160px; стеклянная панель (--glass +
  backdrop-filter + --glass-border + --glass-shadow), текст по центру
  (text-align:center). Прокрутка только внутри окна (overflow-y:auto,
  scrollbar-width:none + ::-webkit-scrollbar{display:none}), текущая
  строка всегда посередине — lyrics.js scrollIntoView({block:'center'})
  (lyrics.js не изменялся). 3) Текущая строка крупнее: новый правила
  body.view-carousel #lyrics .ly-line--current { font-size:30px };
  акцентный цвет и бледные остальные уже задаёт style.css.
  4) Окно не налезает на карточки: при body.view-carousel:not(.no-lyrics)
  #carousel-screen получает --car-top:216px (24 + 160 + 32 зазор) и
  --car-row: min(340px, calc(100vh - --car-top - --car-bottom)) —
  карточки уменьшаются через min(), а не сдвигаются вбок. 5) Нет текста
  (body.no-lyrics): #lyrics скрыт style.css, окно исчезает.
- **carousel.js**: только комментарии (шапка и константа stepPx)
  приведены в соответствие; логика не менялась. Воспроизведение, темы
  и другие виды не тронуты.
- STATUS.md, MAP.md — обновлены.

## Готово (карусель: окно караоке #lyrics слева)

- **carousel.css**: 1) При body.view-carousel блок #lyrics (существующий,
  логика lyrics.js не дублируется, текст не запрашивается повторно)
  становится стеклянной панелью слева: position:fixed; left:24px;
  top:24px; bottom:140px; width:32vw; z-index:11 (выше #carousel-screen
  z-index 10, ниже #drawer z-index 60); прокрутка без видимой полосы
  (scrollbar-width:none + ::-webkit-scrollbar{display:none}); фон/рамка
  — уже существующие переменные темы (--glass, --glass-border,
  --glass-shadow в style.css). 2) Правила сдвиганы на
  body.view-carousel:not(.no-lyrics): #carousel-screen получает
  padding-left:calc(32vw + 48px) и переменные --car-step:150px,
  --car-row:240px (шаг и размер карточек уменьшены, чтобы всё
  помещалось); #carousel-now — max-width:min(56vw,640px). Без текста
  (body.no-lyrics) #lyrics скрыт style.css, сдвиг не применяется —
  карусель по центру всего окна. 3) Базовые --car-step:220px/--car-row:
  340px объявлены на #carousel-screen; .carousel-row использует
  var(--car-row) для width/height и отрицательных полей.
- **carousel.js**: константа STEP_PX → переменная stepPx (кэш); функция
  refreshStep() читает --car-step из getComputedStyle(#carousel-screen)
  и вызывается в MutationObserver на классы body (срабатывает при
  смене main-carousel и no-lyrics). layout() использует stepPx для
  translateX. Воспроизведение (player.js) не тронуто. Колесо над текстом
  листает только #lyrics: обработчик wheel висит на #carousel-stage,
  окно текста — вне его, всплытия нет.
- **lyrics.js** — не изменялся (переиспользована логика: поиск текста
  один раз на трек, body.no-lyrics ставится самим lyrics.js).
- Пункт 5 выполнен без JS: все переопределения scoped по
  body.view-carousel — при уходе из вида watchBodyClass() снимает класс,
  #lyrics возвращается в обычную раскладку #stage автоматически.
- STATUS.md, MAP.md — обновлены.

## Готово (карусель: темы — фон и панель плеера реагируют на тему)

- **carousel.css**: 1) Убраны все жёсткие цвета-фолбэки (#1a1a1f,
  rgba(255,255,255,...), #ff5500, 255,85,0) — теперь только var():
  #carousel-screen → var(--panel), .carousel-row--noart → var(--glass),
  ♪-заглушка → var(--accent), центральная обложка → rgba(var(--accent-rgb)).
  Тени rgba(0,0,0,...) оставлены (это тени, не цвета темы).
  2) Добавлено правило body[data-theme] #carousel-bg { display:none } —
  в темах «Чёрная»/«Светлая»/«Неон» размытая обложка скрыта, фон даёт
  тема (--panel/--page-bg); в «Обложка» (data-theme нет) обложка видна.
  3) Панель плеера в виде карусели — общая .row.controls из style.css
  (var(--glass), var(--glass-border), var(--glass-shadow)), отдельный
  хардкод не использовался; специфичности, перебивающей темы, нет.
  Смена темы мгновенная: settings.js ставит/снимает body[data-theme],
  все цвета — CSS-переменные, перезапуск не нужен.
- **carousel.js**: не изменялся (JS цветов не задаёт, только background-image
  слоя обложки — он скрывается CSS в темах).
- style.css, home.css, osu.css, другие виды — не изменялись.

## Готово (карусель: обложки -t500x500 и добор метаданных через общий /meta)

- **carousel.js**: 1) Обложки: `coverCandidates(sound)` строит цепочку
  кандидатов через `XSound.pickCover` (player.js уже делает замену
  `-large` → `-t500x500` и исходный URL фолбэком) + обложка из кэша
  /meta (`XSMeta.lookup`); обработчик `onerror` идёт по цепочке
  кандидатов, все исчерпаны → класс `carousel-row--noart`.
  2) Добор метаданных не дублируется: используется общий публичный
  `window.XSMeta` (osu.js) — та же очередь (не более 2 запросов,
  сначала ближайшие к центру), тот же кэш localStorage (xsound.meta.byId +
  xsound.trackMeta.<url>). Предикат карусели строже: «без title ИЛИ без
  обложки». Вызывается при каждом syncList (обе ветки), step
  (листание колесом/стрелками) и onTrackEvent (смена играющего трека).
  `onMetaChanged` (подписка XSMeta.onChange) сразу обновляет обложки
  рядов и центр при saveMeta; updateNow мержит title/автора с кэшем /meta.
- **osu.js**: очередь /meta обобщена — `queueMissingMeta(list, center,
  need)` принимает список/центр/предикат (старые вызовы через дефолты);
  новый кэш `xsound.meta.done` (id с успешным ответом не запрашиваются
  повторно); `metaListeners` + экспорт `window.XSMeta = { ensure,
  lookup, onChange }`. Логика 429/ошибок (блок 30/60 с) не тронута.
- **player.js, main.js**: не изменялись — замена обложек и маршрут
  `/meta?id=` уже работали как нужно.

## Готово (карусель: верхняя строка удалена, шестерёнка и темы починены)
## Готово (карусель: верхняя строка удалена, шестерёнка и темы починены)

- **carousel.js / carousel.css**: 1) Верхняя строка (#carousel-topbar:
  select плейлистов, поиск, своя шестерёнка) удалена вместе с кодом
  (buildTopbar, applyFilter, filtered/filter, refreshPlaylistSelect).
  2) Форма «ссылка + Загрузить» в центре (#carousel-empty) показывается
  только когда сохранённых плейлистов нет совсем (XSPlaylists.list()
  .length === 0); при наличии треков скрыта. 3) Шестерёнка —
  существующая #settings-btn в панели плеера: правило
  body.view-carousel .controls-corner {display:none} удалено, она
  снова видна и кликабельна; панель #drawer (z-index 60) выше
  карусели (z-index 10). Причина поломки: display:none на .controls-corner
  прятал единственную рабочую шестерёнку, а её дубль #carousel-gear
  кликался, но темы не применялись, т.к. стили topbar были захардкожены
  (rgba(255,255,255,…)) вместо CSS-переменных темы. 4) Цвета карусели
  теперь из переменных темы (--glass и т.п.). 5) Выбор сохранённых
  плейлистов добавлен в панель: #panel-tracks → select #drawer-playlists
  (index.html + style.css), синхронизирует home.js (syncDrawerPlaylists
  из renderPlaylists), change → openPlaylist; карусель обновляется
  своим опросом getSounds. 6) Стрелки ←/→ и кнопки «назад/дальше»
  панели плеера листают карусель: событие xsound:track → onTrackEvent
  центрирует играющий трек; стрелки в полях ввода (INPUT/TEXTAREA)
  не перехватываются. Воспроизведение и другие виды не тронуты.

## Готово (карусель: верхняя стеклянная «таблетка» — плейлист, поиск, шестерёнка)

- **carousel.js / carousel.css**: 1) Сверху стеклянная «таблетка»
  #carousel-topbar: select со списком сохранённых плейлистов
  (XSPlaylists.list; change → XSPlaylists.load), поле поиска по названию
  и автору (фильтрует карусель, старается остаться на том же треке;
  Enter включает центральный) и шестерёнка #carousel-gear (клик
  делегируется существующей #settings-btn → открывается панель).
  Select обновляется, когда число плейлистов меняется (раз в 1,5 с).
  2) Вся карусель, колесо, стрелки и клик работают по отфильтрованному
  списку; при пустом результате — надпись «Ничего не найдено по …»
  (.carousel-empty-title). 3) Часы опущены ниже строки (top:84px),
  --car-top:200px. 4) Вторая шестерёнка в панели плеера скрыта
  (body.view-carousel .controls-corner {display:none}).

## Готово (карусель: размытый фон, часы, стеклянный плеер)

- **carousel.js / carousel.css**: 1) Фон вида — размытая обложка
  центрального трека: #carousel-bg с двумя слоями .carousel-bg-layer
  (blur(48px) brightness(0.45), crossfade 0.8 с через класс
  carousel-bg-layer--on); setBg вызывается из updateNow при смене
  центральной обложки. 2) Сверху по центру #carousel-clock — дата
  (toLocaleDateString ru-RU) и крупные часы (toLocaleTimeString, тик
  раз в секунду). 3) Панель плеера при body.view-carousel —
  стеклянная «таблетка»: fixed bottom:24px по центру, width:min(900px,
  calc(100vw - 48px)), border-radius:999px, #seek flex:1. 4) Карусель
  не заезжает на часы и плеер: #carousel-screen получил padding-top
  --car-top:150px и padding-bottom --car-bottom:150px, #carousel-stage
  — flex:1 в средней зоне. Воспроизведение и другие виды не тронуты.

## Готово (новый вид главной «Карусель»)

- **carousel.js / carousel.css**: третий вариант «Вид главной» —
  «Карусель» (settings.js: VIEWS += 'carousel', класс body.main-carousel
  на body; кнопка data-view-value="carousel" в index.html; carousel.css
  и carousel.js подключены в index.html — main.js отдаёт их как статику
  без правок). Треки текущего плейлиста — крупные обложки (340px) по
  центру в ряд: d = i - pos; translateX(d*220px) scale(1 -
  min(|d|,3)*0.12) rotateY(-35deg*sign(d)), #carousel-stage с
  perspective:1200px; рисуются только |d| <= 4; центральная ровная и
  ярче, дальние темнее (brightness/opacity). Управление: колесо
  (накопление deltaY, 100 ед = 1 шаг) и стрелки ←/→/↑/↓ меняют target
  на 1; pos += (target-pos)*0.12 в requestAnimationFrame. Клик по
  боковой обложке центрирует, по центральной включает трек
  (XSound.playSoundById). Под центральной — #carousel-now: название и
  автор. Список треков: XSound.getSounds каждые 1,5 с, пока вид активен
  (MutationObserver на class body; класс view-carousel ставится
  carousel.js). Плейлиста нет — форма «ссылка + Загрузить»
  (XSPlaylists.load). Другие виды не менялись.

## Готово (главная: панели плеера и «что играет» объединены)

- **home.js / home.css**: на главной с карточками две нижние панели
  объединены в одну. 1) body получает класс view-home, пока показана
  главная (MutationObserver следит за karaoke-open; снимается при уходе).
  2) При body.view-home .row.controls: position:fixed; left:38px;
  right:38px; bottom:24px; width:auto; transform:none; margin:0;
  box-sizing:border-box (z-index 12). 3) Блок .mini-texts (те же элементы
  #mini-title/#mini-artist без копий) переезжает prepend'ом в начало
  панели плеера: width:240px; flex-shrink:0, длинный текст — многоточие;
  #seek flex:1 min-width:60px. Клик по блоку открывает экран плеера
  (тот же openKaraoke; listener на .mini-texts через панель). 4) Пустая
  #mini-panel скрыта при view-home. 5) При уходе (karaoke-open) блок
  возвращается в мини-панель — другие виды выглядят как раньше. 6)
  #home-screen получил padding-bottom:140px при view-home. Воспроизведение,
  вид «Осу» и экран плеера не менялись.

## Готово (левая часть вида «Осу»: обложка, панель плеера, полоса плейлистов)

- **osu.js / osu.css**: вид «Осу» переработан — левые 40% ширины отданы
  под фиксированные элементы (все новые правила CSS — под body.view-osu;
  вне вида скрыты через body:not(.view-osu)).
  1. Обложка играющего трека #osu-now (fixed, left:16px, top:24px,
     width:calc(40vw - 32px)): квадрат min(100%, 100vh - 390px),
     border-radius 24px, object-fit:cover; под ним название и автор в одну
     строку с многоточием. Нет обложки — заглушка ♪. Обновляется на
     каждом событии xsound:track (updateNowCover).
  2. Панель плеера — существующая .row.controls, не копия:
     body.view-osu .row.controls переопределена (fixed, left:16px,
     bottom:110px, width:calc(40vw - 32px), transform:none, margin:0,
     gap:8px); #seek flex:1 min-width:60px; #volume width:80px.
  3. Полоса плейлистов #osu-plbar (fixed, left:16px, bottom:202px,
     height:48px): название текущего плейлиста + стрелка ▾/▴. Клик —
     список вверх (#osu-pllist, max-height:40vh, прокрутка): сохранённые
     плейлисты (загрузка через XSPlaylists.load, затем закрытие) и
     последняя строка «+ Добавить плейлист» → поле ссылки (существующая
     buildAddForm). Закрытие: выбор, клик вне, Esc (onKeydown).
  4. Старый левый блок #osu-side (заголовок, кнопка «Добавить плейлист»,
     список) удалён из buildDom и CSS; renderSideList заменён на
     renderPlBar. #osu-ladder получил margin-left:40% (лесенка — правые
     60%). Воспроизведение и другие виды не тронуты.

## Готово (панель контролов при виде «Осу»)

- **osu.js**: в watchBodyClass() добавлен body.view-osu — класс ставится
  на body, когда лесенка реально показана (isActive()), снимается при
  переходе в плеер (karaoke-open) и в другие виды. sync() вызывается
  сразу при init и на каждое изменение class у body (MutationObserver
  самосинхронен: toggle одного класса не зацикливает наблюдателя).
- **osu.css**: в конце — правила body.view-osu .row.controls:
  position:fixed; left:50%; transform:translateX(-50%); bottom:110px;
  width:min(1320px, calc(100vw - 48px)); margin:0; box-sizing:border-box;
  z-index:12 (выше #osu-screen 10 и .row.controls 11); flex:none.
  Отдельно body.view-osu .row.controls #seek { flex:1 } — перемотка
  растянута. Селекторы специфичнее правил style.css для обоих режимов
  (no-lyrics и с текстом), поэтому не перебиваются. Воспроизведение и
  другие виды не затронуты.

## Готово (кнопка списка объединена с шестерёнкой в одну)

- **index.html**: #drawer — единая боковая панель с вкладками
  «Треки»/«Настройки» (.drawer-tab, data-panel-tab); #panel-tracks
  содержит всё прежнее содержимое списка (#playlist-url, #load-btn,
  #status, #track-list, «Мои файлы») — те же id, копии не создавались;
  #panel-settings — темы/вид/цвета. #drawer-toggle и #settings-modal
  удалены; #settings-btn имеет aria-controls="drawer".
- **settings.js**: управляет панелью (body.panel-open): вкладки
  переключаются, по умолчанию открывается последняя использованная
  (localStorage xsound.panelTab); открытие/закрытие шестерёнкой, клик
  вне панели, Esc — capture + stopImmediatePropagation (не даёт home.js
  вернуть в лесенку). old-функции isSettingsOpen/closeSettings/
  openSettings заменены на openPanel/closePanel/isPanelOpen.
- **player.js**: удалены drawerToggle, setDrawer и их обработчики —
  воспроизведение не менялось.
- **style.css**: body.drawer-open → body.panel-open; #drawer z-index 60
  (выше #home-screen/#osu-screen 10, .row.controls 11, #home-back-btn
  30); добавлены стили .drawer-head/.drawer-tabs/.drawer-tab;
  .row.controls получены position:relative; z-index:11 — шестерёнка
  (margin-left:auto в .controls-corner, без position/transform) одинаково
  работает в видах «Карточки» и «Осу» до и после перехода в плеер;
  стили #settings-modal/.settings-panel/.settings-head удалены.
- **osu.css**: удалён хак body.main-osu #settings-btn position:fixed.
- **osu.js**: проверка модалки в onKeydown заменена на
  body.classList.contains('panel-open').
- **home.js**: не менялся — capture-обработчик settings.js гасит Esc
  при открытой панели раньше его bubble-обработчика.

## Готово (анимация клика по строке «Осу»)

- **osu.js**: клик по строке лесенки — включается трек, строка доводится
  до кликнутой (target = clampTarget(index)), затем анимация 0.35 с:
  выбранная строка scale(1.05), остальные translateX(140px) + opacity 0.
  Через 350 мс добавляется body.karaoke-open (открывается экран плеера,
  слой «Осу» скрывается: visibility:hidden, pointer-events:none — уже есть
  в osu.css). MutationObserver на class body ловит снятие karaoke-open
  (кнопка «назад» в home.js или Esc) и запускает resetAnimation() —
  строки плавно возвращаются на место, возврат на тот же трек.
  Воспроизведение (player.js) не менялось.
- **osu.css**: добавлено плавное появление экрана плеера —
  body.karaoke-open #stage { animation: osu-player-in 0.35s ease-out }.
- **home.js**: не менялся (Esc и кнопка «назад» уже работают).

## Готово (добор названий треков без title через /meta)

- **main.js**: новый маршрут `/meta?id=ЧИСЛО` (только цифры, иначе 400) —
  сервер проксирует `https://soundcloud.com/oembed?format=json&url=<api.tracks/id>`
  и отдаёт JSON {title, author_name, thumbnail_url}. 429 от SoundCloud
  проксируется как 429 (с Retry-After: 30), сетевые ошибки/таймаут — 502.
- **osu.js**: для треков без title ставятся запросы /meta: не более 2
  одновременно (очередь metaQueue + счётчик metaActive), в очередь сначала
  идут видимые в лесенке (сортировка по |i − target|). Из title убирается
  хвост « by автор». Результат кэшируется в localStorage: глобальный
  xsound.meta.byId + кэш плейлиста xsound.trackMeta.<url>; после ответа
  сразу refreshRows(). Пустые/неполые данные не затирают кэш (merge по
  непустым полям). При 429 id блокируется на 30 с, при иной ошибке — 60 с,
  затем трек автоматически возвращается в очередь. metaFor учитывает оба
  кэша, при смене плейлиста xsound.meta.byId подмешивается в кэш плейлиста.
- player.js не менялся (используется существующий XSound.getSounds).

## Готово (панель плейлистов в виде «Осу")

- **osu.js / osu.css**: левая панель #osu-side — кнопка «Добавить
  плейлист» (открывает форму «ссылка + Загрузить») и список сохранённых
  плейлистов; клик по плейлисту загружает его в лесенку. Форма строится
  общим билдером buildAddForm и загружает через существующий
  window.XSPlaylists.load (home.js → window.XSound.loadPlaylist, тот же
  localStorage xsound.playlists) — логика не дублируется. Список плейлистов
  перерисовывается на polling-тике (каждые 1.5 с, только пока вид активен).
- Пустое состояние: если сохранённых плейлистов нет, вместо надписи
  «Загрузите плейлист…» по центру (#osu-empty) показывается та же форма
  «ссылка + Загрузить»; если плейлисты есть — короткая подсказка.
- Шестерёнка #settings-btn при body.main-osu поднята position:fixed
  (z-index 15, правый нижний угол) — всегда видна и кликабельна.
- #osu-screen получил непрозрачную подложку var(--panel) нижним слоем —
  слои под оверлеем (#stage, #bg) не просвечивают и не ловят клики.
- Колесо мыши над #osu-side отдаётся нативной прокрутке панели.
- Плеер (player.js) не менялся.

## Готово

- проверка уведомлений

## Готово (текущий заход — Вид главной «Осу»)

- **osu.js** (новый файл): альтернативный вид главного экрана — вертикальная
  «лесенка» треков текущего плейлиста в правой части окна (ширина 60%).
  - Геометрия: `sel` — номер выбранного трека, он всегда по центру по высоте.
    `d = |i - sel|`: высота строки 130 (d=0), 112 (d=1), 94 (d=2), далее
    80 px; отступ слева 0, 32, 64, 96 px. `top` считается суммой высот от
    центральной строки вверх и вниз, между строками 2 px. Отрисовываются
    только строки, где `d <= 6`. Переходы top/height/left 0.2s — в osu.css.
  - Управление: колесо мыши (не чаще раза в 80 мс, страница не прокручивается)
    и стрелки вверх/вниз меняют `sel` на 1; клик по строке — `sel = i` и
    включить трек (window.XSound.playSoundById). Стрелки не перехватываются
    в полях ввода и при открытых настройках.
  - Строка: фоновый слой из обложки этого трека (blur(14px) brightness(0.45)),
    слева квадратная обложка (сторона = высота строки − 20 px), справа название
    крупно и автор мельче (ellipsis при длинном тексте). У выбранной строки
    рамка цвета акцента. Нет обложки — заглушка с нотой ♪. Весь текст —
    через textContent.
  - Список треков берётся опросом window.XSound.getSounds раз в 1.5 с, только
    пока вид «Осу» активен (MutationObserver на body.main-osu запускает/
    останавливает опрос; при скрытом виде таймеров нет). Обложки — через
    window.XSound.pickCover с запасными вариантами.
  - Логика воспроизведения (player.js) не менялась — используются только
    существующий публичный API и события документа.
- **osu.css** (новый файл): стили #osu-screen/#osu-ladder/.osu-row*.
  #osu-screen — fixed-оверлей z-index 10 (как #home-screen), скрыт при
  body:not(.main-osu) и body.karaoke-open; body.main-osu #home-screen скрыт.
  #osu-ladder — position:relative, ширина 60%, margin-left:auto (прижат
  вправо). .osu-row — position:absolute, right:0, border-radius 14px,
  overflow:hidden, transition: top, height, left 0.2s; рамка акцента у
  выбранной строки. Фоновый слой с filter:blur(14px) brightness(0.45).
- **index.html**: подключены <link href="osu.css"> и <script src="osu.js">;
  в окне настроек добавлена секция «Вид главной» с кнопками «Карточки» /
  «Осу» (data-view-value).
- **settings.js**: выбор «Вид главной» сохраняется в localStorage (ключ
  xsound.mainView: 'cards' | 'osu', по умолчанию 'cards'). applyMainView
  переключает body.main-osu (osu.js реагирует через наблюдателя за классом);
  syncThemeButtons ограничена кнопками [data-theme-value], добавлен
  syncViewButtons.
- **player.js / player controls**: не менялись. main.js проверен — сервер
  отдаёт любой файл из корня проекта, MIME_TYPES содержит '.js'/'.css',
  поэтому osu.js и osu.css отдаются без изменений в main.js.

## Готово (текущий заход — «Мои файлы»: локальные MP3 и режим «8D»)

- **local.js** (новый файл): раздел «Мои файлы» в выдвижной панели.
  - Выбор MP3 (`<input type="file" accept=".mp3,audio/mpeg" multiple>`,
    кнопка «Выбрать MP3»): файлы добавляются в список (строкиreuse
    класса .track-row), клик/Enter/Space запускает трек; повторный клик
    по играющему — пауза/продолжение. Проигрывание — через HTMLAudioElement
    (один элемент, object URL через URL.createObjectURL).
  - Переключатель «8D»: Web Audio API — MediaElementAudioSourceNode →
    StereoPannerNode → destination. Панорама модулируется LFO:
    OscillatorNode (sine, частота 1/8 Гц — период 8 секунд) через GainNode
    (gain 1) подключается к параметру pan: плавное движение слева направо
    и обратно. Граф создаётся лениво (при первом включении «8D»), AudioContext
    возобновляется по жесту пользователя; при выключении LFO останавливается,
    pan = 0. Без Web Audio переключатель выключается с сообщением в статусе.
  - Взаимное исключение со SoundCloud: при старте своего MP3 вызывается
    window.XSound.pauseWidget() (виджет на паузу); при событии документа
    xsound:playing {playing:true} свой трек ставится на паузу.
  - Когда играет трек SoundCloud, переключатель «8D» неактивен и виден
    подпись «только для своих файлов» (состояние отслеживается по
    xsound:playing; без своих файлов переключатель тоже неактивен).
- **index.html**: в #drawer после #track-list добавлена секция «Мои файлы»
  (#local-files-input, #local-pick-btn, #d8-toggle в switch-разметке,
  #d8-caption, #local-status, #local-list); подключён
  <script src="local.js"> после player.js; aria-label панели обновлён.
- **player.js** (только добавление, контролы и события не менялись): в
  публичный API window.XSound добавлен pauseWidget() — пауза виджета
  SoundCloud (используется local.js при игре своего MP3).
- **style.css**: стили .local-section/.local-d8-label/.local-caption,
  #local-status и #local-list (строки списка переиспользуют .track-row).
- **main.js**: проверен — сервер отдаёт любой файл из корня проекта,
  MIME_TYPES содержит '.js' (text/javascript; charset=utf-8), поэтому
  local.js отдаётся без изменений в main.js.

## Готово (текущий заход — обложки карточек «Мои плейлисты»)

- **home.js** (логика плеера не менялась):
  - Записи плейлиста в localStorage (xsound.playlists) получили поле `cover` — URL обложки.
  - `fetchPlaylistCover(url)`: когда плейлист загрузился (смена playlistUrl в событии xsound:track → rememberPlaylist), запрашивает widget.getSounds и берёт artwork_url первого трека (если нет — user.avatar_url). Сохраняет URL в localStorage этого плейлиста и перерисовывает главную. Если данные ещё не пришли — до 5 повтор с паузой 1.5 с (защита от зависания: таймаут 4 с на запрос).
  - Защита от чужой обложки: перед каждой попыткой и записью проверяется, что ссылка текущего плейлиста (lastPlaylistUrl) не сменилась, плюс токен coverToken гасит попытки старого плейлиста.
  - `playlistArtwork(url)`: сначала сохранённая обложка плейлиста, запасной вариант — арты треков из истории (как было), затем заглушка ♪.
  - `makeCover()` для карточек (плейлисты и история): сначала пробуем вариант -t500x500, в img.onerror — исходный URL, если и он не грузится или URL пустой — заглушка с нотой (div.home-card-ph). Значка «битой картинки» больше нет.
- **player.js** (только добавление, контролы и события не менялись): в публичный API window.XSound добавлен getSounds(callback) — отдаёт список треков виджета (пустой массив, если виджет ещё не загружен).

## Готово (текущий заход — темы оформления и акцентные цвета из обложки)

- **settings.js** (новый файл): темы и акцентные цвета.
  - Темы: «Обложка» (cover — исходный вид), «Чёрная» (black),
    «Светлая» (light), «Неон» (neon). Выбор сохраняется в localStorage
    (ключ xsound.theme) и применяется при старте через body[data-theme].
  - Переключатель «Цвета из обложки» (ключ xsound.artColors, по умолчанию
    включён): при каждом событии xsound:track artwork грузится в скрытое
    изображение с crossOrigin="anonymous", уменьшается на canvas до 32x32,
    отбираются два самых заметных насыщенных цвета (квантование по
    5 бит на канал, подсчёт частоты; второй — с расхождением оттенка
    >= 30°). Результаты ставятся инлайном на :root в переменные
    --accent/--accent-rgb/--accent-2/--on-accent; они окращивают кнопки,
    ползунки (accent-color), текущий трек и строку караоке.
  - Слишком тёмные цвета (l < 0.22) осветляются до l=0.45; в «Светлой»
    теме слишком светлые (l > 0.72) затемняются до l=0.42. При смене
    темы коррекция пересчитывается.
  - --on-accent (цвет значков на акцентных кнопках) — чёрный или белый
    по яркости фона (luminance > 0.55).
  - Фолбэк #ff5500: переключатель выключен, обложки нет, обложка
    чёрно-белая (насыщенных нет) или canvas/CORS выдал ошибку —
    инлайновые переменные снимаются, работают значения темы из style.css.
  - Кнопка-шестерёнка (#settings-btn, справа внизу) открывает модальное
    окно настроек (#settings-modal): четыре кнопки тем и переключатель
    «Цвета из обложки». Закрытие: Esc (с capture и
    stopImmediatePropagation, чтобы не закрывать заодно #drawer), крестик,
    клик по затемнению. Id и логика существующих кнопок не менялись.
- **index.html**: добавлены #settings-btn (шестерёнка, glass-btn) и
  модалка #settings-modal (.theme-btn x4 с data-theme-value, #settings-close,
  #art-colors-toggle в switch-разметке); подключён <script src="settings.js">.
- **style.css**: все цвета вынесены в CSS-переменные — :root получил
  --page-bg/--accent-rgb/--accent-2/--on-accent/--glass-hover/--glass-active/
  --drawer-bg; добавлены блоки body[data-theme="black|light|neon"] (в этих
  темах размытый артовый фон #bg скрыт, у «Обложки» — как было).
  #load-btn/#btn-play и .track-row--current теперь var(--accent)/var(--on-accent)
  (hover/active через filter: brightness), .ly-line--current — var(--accent),
  hover/active кнопок — --glass-hover/--glass-active, #drawer и #home-screen —
  --drawer-bg. Добавлены стили шестерёнки, модалки, кнопок тем, switch и
  глобальный переход цветов 0.4s ease.
- **lyrics.js**: одна строка — градиент активной строки караоке теперь
  rgba(var(--accent-rgb, 255, 85, 0), 0.55) вместо жёстко заданного оранжевого.
- **home.css**: оранжевые rgba(255,85,0,...) в градиентах #home-screen,
  .home-card-ph и focus-ring заменены на rgba(var(--accent-rgb, ...));
  подложка #home-screen — var(--drawer-bg).
- **main.js**: проверен — MIME_TYPES содержит '.js', settings.js отдаётся
  сервером без изменений.

## Готово (текущий заход — главный экран: home.js + home.css)

- **home.js** (новый файл): главный экран поверх раскладки #stage.
  - Приветствие по времени суток (Доброе утро 5–12, Добрый день 12–17,
    Добрый вечер 17–23, Доброй ночи 23–5).
  - Ряды «Мои плейлисты» и «Недавно слушал» крупными квадратными
    карточками (aspect-ratio 1/1) с обложками; пустые ряды показывают
    подсказку. Клик и Enter/Space активируют карточку.
  - localStorage: xsound.playlists (до 24 источников, дедуп по url),
    xsound.recent (до 24 треков, дедуп по id, MRU-порядок).
  - Мини-панель текущего трека внизу (#mini-panel): обложка, название,
    автор, анимированный эквалайзер при воспроизведении. Клик открывает
    «караоке» (раскладка #stage) через body.karaoke-open; кнопка «назад»
    (#home-back-btn) и Esc возвращают на главный. #widget-host не
    трогаем — виджет не удаляем и не пересоздаём, переключение только
    CSS-классом.
  - Клик по карточке истории: если трек уже в списке виджета — играет
    сразу (autoplay); иначе загружаем исходный плейлист и поллим
    playSoundById (500 мс × 40 попыток, токен playIntent отменяет
    устаревшие попытки).
- **home.css** (новый файл): стеклянный оверлей #home-screen (z-index 10 —
    ниже #drawer (20) и #drawer-toggle (30), поэтому плейлист можно
    грузить и с главного экрана), скрытие через body.karaoke-open,
    квадратные карточки с hover-подъёмом и акцентом #ff5500, горизонтальные
    ряды со скроллбаром, мини-панель с эквалайзером, круглая кнопка назад.
    Переменные --text/--muted/--glass/--glass-border/--accent взяты из
    style.css (с fallback).
- **index.html**: подключены <link href="home.css"> и <script src="home.js">
    после player.js.
- **player.js** (только добавления, существующая логика не менялась):
  - События документа: xsound:track {id,title,artist,artwork,duration,
    permalink,playlistUrl} (или null при отсутствии трека) из
    refreshCurrentSound(); xsound:playing {playing} из setPlaying().
  - lastPlaylistUrl сохраняется в onLoadClicked после валидации ссылки.
  - Публичный API window.XSound = { loadPlaylist(url), playSoundById(id,
    autoplay) }: loadPlaylist заполняет поле и зовёт onLoadClicked;
    playSoundById ищет трек в sounds, делает widget.skip (и widget.play
    при autoplay), возвращает true/false.
- **main.js**: проверен — статический сервер с MIME .js/.css, изменения
    не требуются.

Дата: 2026-12-24. Двухколоночная раскладка: слева (40%) крупная
обложка, название, автор, перемотка, кнопки, громкость и компактный
виджет SoundCloud; справа — пустой блок #lyrics во всю высоту.
Поле ссылки, статус и список треков убраны в выдвижную боковую
панель (#drawer) с кнопкой открытия. Фон — размытая обложка (#bg),
акцент #ff5500, панели стеклянные. Все существующие id сохранены,
логика кнопок не менялась.

## Готово (текущий заход — три правки: виджет, кнопки сдвига, «назад»)

- **style.css**:
  - #widget-host больше не занимает место на экране: position:absolute;
    left:-9999px; width:300px; height:166px (не display:none — виджет
    остаётся живым, но пустого места не оставляет; flex:none/height:166px
    убраны). Убрано правило body.no-lyrics #widget-host { width:100% } и
    стили .ly-shift-btn.
  - Новый блок #sc-link (и его ссылка — акцентный цвет).
- **index.html**: добавлен <div id="sc-link"></div> под #artist.
- **player.js**:
  - els.scLink; в refreshCurrentSound() под названием/автором показывается
    ссылка «Слушать на SoundCloud» на permalink_url текущего трека
    (target=_blank, rel=noopener, текст через textContent); в
    resetTrackView() ссылка очищается.
  - Кнопка «назад»: вместо widget.previous() — widget.getCurrentSoundIndex,
    затем widget.skip(index - 1); если индекс 0 — widget.seekTo(0).
- **lyrics.js**: удалены кнопки −0,2 с / +0,2 с и весь их код
  (makeShiftBtn, btnMinus/btnPlus, shiftBy, offsetMs) — в консоли больше
  не будет ошибок; клик по строке текста перематывает без сдвига.

## Готово (прошлый заход — текст трека, lyrics.js)

- **lyrics.js** (новый файл):
  - `Lyrics.handleTrack({artist, title, durationMs})`: ищет текст на
    https://lrclib.net/api/search?q=<автор> <название> (encodeURIComponent),
    из результатов берёт syncedLyrics с ближайшей к длительности трека.
  - Разбор LRC: регулярка по [мм:сс.хх], несколько меток на строке
    поддержаны, метаданные ([ar:] и т.п.) отбрасываются; строки сортируются
    по времени, выводятся в #lyrics через textContent (innerHTML не
    используется нигде в lyrics.js).
  - Активная строка (`.ly-line--current`) яркая и заливается слева
    направо градиентом (позиция = прогресс между таймкодами текущей и
    следующей строки); остальные — opacity 0.35. Плавная прокрутка
    scrollIntoView({behavior:'smooth', block:'center'}) к текущей.
    Время берётся из PLAY_PROGRESS (player.js зовёт Lyrics.progress).
  - Клик по строке перематывает трек (widget.seekTo, позиция с учётом
    сдвига пользователя).
  - Кнопки сдвига −0,2 с / +0,2 с (создаются динамически, добавляются
    в .row.controls; текст — textContent). Сдвиг применяется при
    выборе активной строки и при перемотке по клику.
  - Защита от гонки: счётчик epoch — ответ для уже переключённого трека
    игнорируется. Пока текст ищется, раскладку не трогаем.
  - Нет текста (пустой ответ/офлайн/нет syncedLyrics): body.no-lyrics —
    #lyrics и кнопки сдвига скрыты; надпись «Текст не найден» не
    показывается.
- **index.html**: подключён <script src="lyrics.js"> перед player.js.
- **player.js** (только добавления, id и логика не менялись):
  - lyricsReset()/lyricsTrackChanged(): сброс текста в resetTrackView(),
    запуск поиска в refreshCurrentSound() (артист = sound.user.username,
    название = sound.title, длительность = sound.duration); setSeek
    прокидывает widget.seekTo в lyrics.js.
  - selectTrack(): запасной refreshCurrentSound через 1,2 с, если виджет
    не пришлёт событие о смене трека.
  - обработчик PLAY_PROGRESS дополнительно зовёт Lyrics.progress.
- **style.css**:
  - .ly-line (22px, полупрозрачные неактивные), .ly-line--current,
    .ly-shift-btn.
  - body.no-lyrics: #lyrics и .ly-shift-btn скрыты; #left растягивается
    на всю ширину, содержимое по центру (align-items:center), обложка
    до 55vh; контролы по центру с переносом. При возврате текста
    класс снимается — две колонки восстанавливаются.
- **main.js**: не менялся — .js уже в MIME_TYPES, статический сервер
  отдаёт lyrics.js из корня проекта (проверено чтением).

## Готово (прошлый заход — двухколоночный layout)

- **index.html**:
  - <main id="stage"> с двумя колонками: <section id="left"> (40%) и
    <section id="lyrics"> (пустой блок во всю высоту, под будущий текст).
  - Крупная квадратная обложка #cover с плейсхолдером «♪» (#cover-wrap).
  - #artist — строка автора акцентным цветом.
  - #drawer — выдвижная боковая панель: заголовок, поле #playlist-url,
    #load-btn, #status, #track-list. Все эти id перенесены без изменений.
  - #drawer-toggle — фиксированная кнопка открытия ( гамбургер-SVG ),
    aria-expanded обновляется.
- **player.js** (только добавления, id и логика кнопок не тронуты):
  - els: cover, artist, drawerToggle.
  - setDrawer(open): класс body.drawer-open + aria-expanded.
  - refreshCurrentSound(): заполняет #cover (artwork -t500x500) и
    #artist (sound.user.username), сброс в resetTrackView().
  - selectTrack(): после выбора трека панель закрывается.
  - wireControls(): клик по #drawer-toggle переключает панель, Esc —
    закрывает.
- **style.css**: переменные --glass/--glass-border/--glass-shadow;
  #stage — flex-строка двух колонок (#left 40%, #lyrics flex:1);
  #drawer — fixed слева, transform translateX(-100%) → 0 при
  body.drawer-open; liquid glass (backdrop-filter blur(24px)
  saturate(160%)) на панелях; акцент #ff5500 (кнопки загрузки/игры,
  автор, ползунки, активный трек). #bg — размытая обложка без изменений.

## Готово (предыдущий заход — только внешний вид)

- **index.html**: добавлен <div id="bg"> сразу после <body> (позади
  всего); класс controls добавлен к строке контролов. Остальные id не
  менялись.
- **player.js**:
  - widgetSrc(): добавлен show_artwork=false (color=#ff5500 уже был и
    кодируется как %23ff5500).
  - refreshCurrentSound(): при смене трека ставит artwork_url в #bg,
    заменив -large на -t500x500. Логика контролов и события не менялись.
- **style.css**:
  - #bg: position:fixed; inset:-80px; z-index:-1; cover/center;
    blur(60px) brightness(0.5); transition:background-image .6s.
    У body фон убран (transparent) — размытый арт виден из-за контента.
  - iframe виджета: filter:invert(0.92) hue-rotate(180deg);
    opacity:0.85; border-radius:16px (у #widget-host фон прозрачный,
    white-полей вокруг нет).
  - Liquid glass (rgba(255,255,255,0.08) + backdrop-filter blur(24px)
    saturate(160%) + border rgba(255,255,255,0.15) + box-shadow +
    radius 20px) применён к полю ссылки, списку треков, панели
    контролов (.row.controls) и кнопкам; hover/active кнопок переведены
    на полупрозрачные варианты, акцентные кнопки — на rgba-оранжевый.

## Готово (предыдущие заходы)

- **index.html**: добавлен <div id="track-list"> сразу под #widget-host.
  Остальные id и разметка не менялись.
- **player.js**:
  - виджет компактный: iframe.height = 166; в widgetSrc уже были
    visual=false и color=#ff5500 (URLSearchParams кодирует решётку как
    %23ff5500 — совпадает с требованием).
  - свой список треков: опрос widget.getSounds с повторами (400 мс,
    до 30 попыток, остановка, как только у всех треков есть title);
    строки строятся через textContent; клик по строке вызывает
    widget.skip(index); текущий трек подсвечивается классом
    track-row--current (id сверяется с getCurrentSound на READY/FINISH/PLAY
    и оптимистично при клике).
  - refreshCurrentSound и обработчик PLAY дополнены сверкой id текущего
    трека; логика контролов, события и id не менялись.
- **style.css**: #widget-host теперь фиксированной высоты 166 px (flex: none);
  добавлены стили #track-list и .track-row — тёмный список, hover,
  акцентная подсветка текущего трека, ellipsis для длинных названий.
- **main.js**: Electron-оболочка — статический сервер 127.0.0.1:47831
  (с защитой от path traversal, MIME для .css уже был), окно 1000×700,
  contextIsolation + sandbox, nodeIntegration выключен, выход при закрытии
  последнего окна. Не менялся — style.css отдаётся как обычный статический
  файл из корня проекта.
- **style.css** (новый файл): вся стилизация вынесена сюда — плоский фон
  #0e0e11 без градиентов, акцент #ff5500, минимум рамок, крупные контролы.
- **index.html**: инлайновый <style> удалён, подключён style.css; id всех
  элементов сохранены (playlist-url, load-btn, status, widget-host,
  track-info, btn-prev, btn-play, btn-next, seek, time, volume); эмодзи
  ⏮ ▶ ⏭ заменены на инлайновые SVG-иконки; виджет SoundCloud (#widget-host)
  остаётся видимым, занимает основную область окна.
- **player.js**: единственное место с эмодзи (подстановка ⏸/▶ в setPlaying)
  заменено на SVG-константы ICON_PLAY / ICON_PAUSE. Логика, id и обработка
  событий не изменялись.
- Раньше: загрузка SoundCloud Widget API и встраивание виджета по ссылке;
  валидация URL (только https soundcloud.com); события READY/PLAY/PAUSE/
  FINISH/SEEK/PLAY_PROGRESS; play/pause, next/prev, перемотка с защитой при
  перетаскивании, громкость, текущий трек, внятная ошибка при офлайне.
- План покрыт: фазы 0–1 и в основном 2–3 (T01–T05, T07–T09), но в плоской
  структуре файлов, а не в целевой src/ из плана.

## Проверка

- widget.skip(index) подтверждён в официальной документации Widget API
  (developers.soundcloud.com/docs/api/html5-widget) — метод существует.
- widgetSrc(): URLSearchParams кодирует '#ff5500' как '%23ff5500' —
  соответствует требованию color=%23ff5500. visual=false уже был в URL.
- Приложение не запускалось: Node.js не установлен в PATH. Для визуальной
  проверки нужен npm install / установка Node.

## Готово (текущий заход: метаданные и прокрутка «Осу»)

- **osu.js — метаданные**: кэш localStorage по ссылке плейлиста
  (ключ `xsound.trackMeta.<url>`, значение `{id: {title, artist, cover}}`).
  При смене плейлиста (событие `xsound:track`) кэш подставляется сразу —
  названия видны без ожидания. Дальше поллинг `widget.getSounds` каждые
  1,5 с (до 20 попыток), пока у всех треков нет `title`; объединение по id,
  пустые значения не затирают полученные; ответы от предыдущего плейлиста
  (playlistUrl сменился) игнорируются; после заполнения поллинг
  останавливается. title/автор/обложка берутся через `metaFor()` в buildRow.
- **osu.js — прокрутка**: `vel` полностью заменён на `target`/`pos`.
  e.deltaY суммируется: каждые 100 ед = один щелчок = target ±1. Щелчки
  чаще чем раз в 80 мс копят boost; через 150 мс после последнего щелчка
  добавляется 1–4 трека в ту же сторону. Одиночный щелчок = ровно 1 трек.
  В requestAnimationFrame: `pos += (target − pos) × 0.12`; target
  ограничивается границами списка (clampTarget), стрелки ↑/↓ двигают
  target на ±1, при смене списка pos/target сбрасываются в 0.

## Известные ограничения

- widget.getSounds в виджетном API исторически возвращает полную информацию
  только для первых ~5 треков плейлиста (у остальных title может не быть —
  показываем permalink вместо названия). Поллинг и localStorage-кэш в osu.js
  решают проблему после первого удачного прогона: названия сохраняются и
  показываются сразу при следующем открытии того же плейлиста.

## Дальше

- **T10**: сохранение списка плейлистов, последнего активного, громкости
  между сессиями.
- **T11**: трей (play/pause/выход), сворачивание в трей при закрытии окна.
- **T12–T13**: electron-builder (NSIS) и проверка установщика на чистой машине.
- **T14**: офлайн, битый/приватный плейлист, восстановление виджета.
- **T15**: README и финальный QA по чек-листу § 6 (включая «файлы ≤ 250 строк»).
- Хвосты: CSP-мета в index.html (из T03), реорганизация под src/ по плану.
