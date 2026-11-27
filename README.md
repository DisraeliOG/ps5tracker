# Dubai PS5 Tracker

Веб-приложение (PWA) для мониторинга наличия, самовывоза по моллам Дубая и цен на **PlayStation 5** (Slim Disc, Slim Digital, PS5 Pro) с уведомлениями в **Telegram** и **Web Push**.

Работает с **iPhone**, **Windows** и **Mac** по одной HTTPS-ссылке и разворачивается полностью бесплатно на **GitHub + Vercel + Neon/Supabase + GitHub Actions**.

---

## Возможности

- **Мониторинг магазинов ОАЭ:** Jumbo Electronics, Sharaf DG, Emax, Virgin Megastore UAE, Carrefour UAE (+ возможность добавлять любые свои ссылки, включая Amazon.ae / Noon и офлайн-цены в Computer Plaza).
- **Разделение версий:** `UAE / GCC Официальная` vs `International / Импорт`.
- **Карта моллов Дубая:** The Dubai Mall, Mall of the Emirates, City Centre Deira, City Centre Mirdif, Ibn Battuta Mall, Dubai Festival City, Al Ain Centre (Computer Plaza) — с прямыми кнопками маршрута в Google Maps и Apple Maps.
- **Умные уведомления:**
  - **Telegram-бот** (мгновенно на все устройства одновременно + команды `/best`, `/malls`).
  - **Web Push (PWA)** (Windows, Mac и iPhone iOS 16.4+ при добавлении на экран «Домой»).
- **Трекер поездки (10–17 декабря):** учёт покупок `0 / 3`, расчёт итоговой цены в AED / USD / RUB / EUR и оценка возврата **Planet Tax Free (~4.25% чистыми)**.
- **Честная обработка антибот-защиты:** если сайт возвращает CAPTCHA / 403 / Cloudflare challenge, карточка помечается как «Ручная проверка» со ссылкой для открытия вручную.

---

## Бесплатный запуск за 10 минут (GitHub + Vercel + Neon + Telegram)

### Шаг 1. Бесплатная БД PostgreSQL (Neon или Supabase)
1. Создайте бесплатный проект на [neon.tech](https://neon.tech) (или [supabase.com](https://supabase.com)).
2. Скопируйте строку подключения `DATABASE_URL` (вида `postgresql://...`).
3. Таблицы и стартовый каталог магазинов создадутся **автоматически** при первом открытии сайта или запуске воркера.

### Шаг 2. Telegram-бот для уведомлений
1. В Telegram напишите `@BotFather` → `/newbot` → получите `TELEGRAM_BOT_TOKEN`.
2. Напишите своему новому боту любое сообщение (например `/start`).
3. Узнайте свой `TELEGRAM_CHAT_ID` (например, через `@userinfobot` или открыв `https://api.telegram.org/bot<TOKEN>/getUpdates`).

### Шаг 3. Ключи Web Push (VAPID)
Локально выполните:
```bash
npm run vapid:generate
```
Вы получите `publicKey` (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`) и `privateKey` (`VAPID_PRIVATE_KEY`).

### Шаг 4. Деплой веб-приложения на Vercel (бесплатно)
1. Зайдите на [vercel.com](https://vercel.com) → **Add New Project** → выберите репозиторий `DisraeliOG/ps5tracker`.
2. В разделе **Environment Variables** добавьте:
   - `DATABASE_URL`
   - `APP_ACCESS_PIN` (придумайте 4–6 цифр, чтобы закрыть редактирование на публичном URL)
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (`mailto:you@example.com`)
3. Нажмите **Deploy**.

### Шаг 5. Фоновый мониторинг через GitHub Actions
1. В вашем репозитории на GitHub перейдите в **Settings → Secrets and variables → Actions**.
2. Добавьте те же секреты (`DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
3. Перейдите во вкладку **Actions → Check Dubai PS5 Stock & Prices → Run workflow**, чтобы сделать первый прогон прямо сейчас. Далее воркер будет сам запускаться каждые 15 минут с 09:00 до 00:45 по времени Дубая.

---

## Как включить уведомления на iPhone
1. Откройте ваш Vercel-URL в **Safari** на iPhone.
2. Нажмите кнопку **«Поделиться»** → **«На экран „Домой“»**.
3. Откройте приложение с новой иконки на экране iPhone.
4. Перейдите во вкладку **«Алерты»** → нажмите **«Включить пуши»** и разрешите уведомления.

---

## Локальная разработка
```bash
cp .env.example .env
npm install
npm run dev
```
Без `DATABASE_URL` приложение автоматически работает в локальном файловом режиме (`.local-data/db.json`), что удобно для проверки интерфейса и тестов.

Проверка типов, тестов и сборки:
```bash
npm run typecheck
npm test
npm run build
```
