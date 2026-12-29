# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Website for a roofing-materials shop, «Центр покрівлі» (Centr Krovly), in the town of Berestyn. Everything user-facing is in Ukrainian (`lang="uk"`), formal "ви", plain tone without hype or Russianisms.

`index.html` is a single static page with inline CSS and JS; there is no build step, linter or test suite. `server.js` (Node.js, only dependency `pg`) serves the page and accepts order requests. Run it with `npm install` and `npm start`. It serves only the files in its `FILES` list, so new images must be added there. The page uses `logo.webp` (made from `logo.png`, which is kept as the source; the untracked `logo.jpg` is unused).

Every push to `main` deploys to Railway: https://centr-pokrivli-production.up.railway.app. The old GitHub Pages address redirects there with a script at the top of `index.html`.

## Source of truth: brief.md

[brief.md](brief.md) holds the business requirements: audience, catalog, prices, planned site sections (catalog, calculator, єВідновлення, delivery, preorder, contacts), tone, and a list of open questions. Read it before changing site content and update it when the owner gives new facts.

Things that are easy to get wrong:
- **Prices and delivery terms in brief.md are placeholders** (marked "умовні"). Exact prices depend on metal thickness and manufacturer and will be supplied later. Do not present them as final.
- Real contact data: phone 066 52 33 723 with Viber, Telegram and WhatsApp (`tel:+380665233723`).
- Order requests: the form posts to `POST /api/zayavka`. The server validates the fields again, inserts a row into the PostgreSQL table `leads` (status «нова», source «сайт») and messages the owner through a Telegram bot. The client sees «дякуємо» only if the Telegram message was delivered; otherwise the page shows the phone number and Viber/WhatsApp/Telegram links with the request text. The server reads the allowed services from `<select id="srv">` in `index.html`, so edit the list only there. Field rules exist in both `index.html` and `server.js`: change them together.
- Secrets (`DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `OWNER_TELEGRAM_ID`) come only from environment variables. The Railway `leads` table holds real requests only: never write test data there. Do not log client names or phones.
- The brief's "Слогани й описи послуг" section is model-generated draft text, to be proofread before publishing.

## Slogan script

[slogans.ps1](slogans.ps1) asks free OpenRouter models for slogans. It reads `OPENROUTER_API_KEY` from `.env` (gitignored, never print or commit it) and tries several `:free` models in order, retrying on 429/502/503. Run:

```
powershell -ExecutionPolicy Bypass -File .\slogans.ps1
```

Note: the script reads `brief.md` into `$brief` but the request currently sends only `$task`, so the brief content is not actually passed to the model.

## Сайт

- Односторінковий сайт бізнесу «Центр покрівлі».
- Звичайний HTML, CSS і JavaScript без фреймворків і бібліотек.
- Кольори й шрифти тільки ті, що вже є в стилях `index.html` (змінні в `:root`). Нових не додавати.
  - `--ink` #15181a: основний текст, темні кнопки.
  - `--night` #111314: найтемніші блоки.
  - `--accent` #c43a10: головні кнопки («cta»).
  - `--accent-dk` #a52d0a: наведення на головну кнопку.
  - `--accent-text` #b5330e: посилання, акцентний текст.
  - `--mist` #eef1f2: світлий фон секцій.
  - `--hero` #e4e8ea: фон першого екрана.
  - `--line` #bcc4c8: лінії й рамки.
  - `--muted` #4a5358: другорядний текст.
  - `--roof` #474a51: дах у логотипі й малюнках.
  - Також білий #fff (фон сторінки).
  - Шрифти з Google Fonts: `Fira Sans` 400/600/700 для основного тексту (запасні Segoe UI, Arial) і `Fira Sans Extra Condensed` 700 для заголовків, змінна `--display` (запасні Arial Narrow, Liberation Sans Narrow).
- Тексти українською, тон із [brief.md](brief.md) (розділ «Тон текстів»).
- Ціни, адресу й години роботи брати тільки з brief.md. Нічого не вигадувати.
- Усе має нормально виглядати на телефоні. Перевіряти вузький екран після кожної зміни.
- Шляхи до файлів завжди відносні (`logo.webp`, `images/...`), без `/` на початку і без `file:///` чи `C:\`.
- Анімації й переходи вимикаються при «зменшити рух»: `@media (prefers-reduced-motion: reduce)` у CSS і перевірка `matchMedia('(prefers-reduced-motion: reduce)')` у JS. Обидві вже є в `index.html`, нові анімації додавати туди ж.
- Картинки для сайту у форматі WebP. Оригінали в папці `images` не чіпати: WebP-копії класти окремо.

## Бізнес

**Хто ми**
- Металеві вироби з листового металу «Центр покрівлі», м. Берестин, вул. Шиндлера, 90.
- Головна пропозиція: усе для даху в одному місці: профнастил, планки, кріплення, водостоки.
- Графік: пн–пт 8:00–17:00, сб 8:00–14:00, неділя вихідний.

**Для кого сайт і головна дія**
- Власники приватних будинків, бригади покрівельників, майстри.
- Головна дія: подивитися каталог і ціни, порахувати в калькуляторі, залишити заявку (Viber, Telegram, WhatsApp, дзвінок).

**Тон текстів**
- Простий, спокійний, по-діловому, як майстер сусідові. На «ви».
- Без пафосу й реклами, українська без суржика й русизмів.
- Без канцеляриту і без знаків оклику в текстах на сайті «Центр покрівлі».

**Послуги й ціни** (умовні, з brief.md, остаточні буде додано пізніше)
- Профнастил (стіновий, покрівельний): від 280 грн/м².
- Плоский лист (оцинкований, кольоровий): від 240 грн/м².
- Планка коник: від 110 грн/м.п.
- Планка торцева: від 70 грн/м.п.
- Планка примикання: від 80 грн/м.п.
- Віконний відлив: від 90 грн/м.п.
- Міні-дах («парасолька») на димар: від 450 грн/шт.
- Планка карнизна: від 85 грн/м.п.
- Єндова: від 120 грн/м.п.
- Кути: від 95 грн/м.п.
- Снігозатримувач: від 120 грн/м.п.
- Парапет: від 115 грн/м.п.
- Планки за ескізами клієнта, до 3 м. Допомога з розрахунком, передзамовлення, доставка.

**Види планок** (асортимент від власниці; ціни є лише там, де вказано вище, для решти не вигадувати)
- Коник: закриває верхнє ребро даху, де сходяться два схили. Буває плоский, фігурний і напівкруглий.
- Планка торцева (вітрова): закриває бічний край схилу на фронтоні, захищає від вітру й косого дощу.
- Планка карнизна: ставиться по нижньому краю схилу, відводить воду в ринву і захищає крокви та обрешітку від вологи.
- Єндова: для внутрішнього кута, де сходяться два схили. Буває нижня (під покрівельний матеріал, відводить воду) і верхня (декоративна, зверху).
- Кути: закривають кути на стінах і фасадах. Бувають зовнішні й внутрішні.
- Планка примикання: закриває стик покрівлі зі стіною, димарем чи іншою вертикальною поверхнею. Буває верхня й бокова.
- Снігозатримувач (планка): кріпиться на схилі, не дає снігу сходити лавиною.
- Парапет (накривка парапету): закриває верх парапету чи огорожі від води, з капельником по краях.

**Заборони**
- Не вигадувати ціни, знижки, адреси й відгуки. Якщо чогось немає в brief.md, спитати власницю.
- Ключі з .env ніколи не виводити й не вписувати в код.
- Ціни міняти тільки разом із brief.md і тільки на пряме прохання власниці.
- Папку images не чіпати: там справжні фото. Не змінювати, не перейменовувати, не видаляти й не перезаписувати файли в ній.
