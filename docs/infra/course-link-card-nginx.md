# Карточка ссылки на курс на зеркале iskra-study.ru

Ссылки записи на курс (`iskra-study.ru/c/<токен>`) показывают в мессенджерах
карточку с названием курса. Карточку рисует Vercel-функция `api/course-card.js`
(HTML с og-тегами и картинка 1200×630), а зеркало iskra-study.ru проксирует два
адреса на неё. Всё остальное зеркало отдаёт как раньше. Заголовок
`X-Iskra-Host` говорит функции, под каким доменом строить `og:image`;
чужие значения она игнорирует (разрешены только iskra-study.ru и
edu-study-app.vercel.app).

## Что добавить в server-блок `iskra-study.ru` (443)

Вставить **перед** `location / { try_files … }`, после `location /t/`:

```nginx
    # карточка ссылки на курс: /c/<токен> (HTML с og) и /og/c/<токен>.png (картинка)
    location ~ ^/(c|og/c)/[A-Za-z0-9]{10,40}(\.png)?$ {
        proxy_pass https://edu-study-app.vercel.app;
        proxy_ssl_server_name on;
        proxy_set_header Host edu-study-app.vercel.app;
        proxy_set_header X-Iskra-Host $host;
        proxy_set_header Accept-Encoding "";
        proxy_connect_timeout 5s;
        proxy_read_timeout 15s;
        # Vercel недоступен или функция упала — отдаём приложение: страница
        # /c/<токен> сама переведёт на /#/c/<токен> (src/main.tsx).
        proxy_intercept_errors on;
        error_page 500 502 503 504 = /index.html;
        add_header X-Content-Type-Options "nosniff" always;
    }
```

Проверка и применение:

```bash
nginx -t && systemctl reload nginx
```

## Проверка после применения (и после выпуска фронта на Vercel)

```bash
T=sOAyE1J2dTuGSfqy   # токен живой ссылки
curl -sI  "https://iskra-study.ru/og/c/$T.png" | head -5      # 200, content-type: image/png
curl -s -A "TelegramBot (like TwitterBot)" "https://iskra-study.ru/c/$T" | grep -E 'og:(title|image|description)'
curl -s  "https://edu-study-app.vercel.app/c/$T" | grep -E 'og:(title|image)'
```

og:image должен быть на том же домене, с которого запрошена ссылка. Затем
в Telegram отправить ссылку себе; если превью старое или пустое — сбросить кэш
через @WebpageBot (Telegram кэширует по адресу). ВКонтакте сбрасывает кэш по
`https://vk.com/dev.php?method=...` / повторной вставкой; WhatsApp и iMessage
кэшируют на своей стороне, новая ссылка (другой токен) всегда свежая.

Закрытая, истёкшая или неизвестная ссылка показывает нейтральную карточку
«Запись закрыта». Старые адреса `/#/c/<токен>` продолжают работать.
