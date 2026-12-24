# STATUS.md — XSOUND

Дата: 2026-12-24. Двухколоночная раскладка: слева (40%) крупная
обложка, название, автор, перемотка, кнопки, громкость и компактный
виджет SoundCloud; справа — пустой блок #lyrics во всю высоту.
Поле ссылки, статус и список треков убраны в выдвижную боковую
панель (#drawer) с кнопкой открытия. Фон — размытая обложка (#bg),
акцент #ff5500, панели стеклянные. Все существующие id сохранены,
логика кнопок не менялась.

## Готово (текущий заход — двухколоночный layout)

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

## Известные ограничения

- widget.getSounds в виджетном API исторически возвращает полную информацию
  только для первых ~5 треков плейлиста (у остальных title может не быть —
  показываем permalink вместо названия). Повторный опрос проблему API не
  решает; если у всех треков названия так и не появились, показываем
  последние полученные данные.

## Дальше

- **T10**: сохранение списка плейлистов, последнего активного, громкости
  между сессиями.
- **T11**: трей (play/pause/выход), сворачивание в трей при закрытии окна.
- **T12–T13**: electron-builder (NSIS) и проверка установщика на чистой машине.
- **T14**: офлайн, битый/приватный плейлист, восстановление виджета.
- **T15**: README и финальный QA по чек-листу § 6 (включая «файлы ≤ 250 строк»).
- Хвосты: CSP-мета в index.html (из T03), реорганизация под src/ по плану.
