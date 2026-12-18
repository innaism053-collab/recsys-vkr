# Рекомендательная система для интернет-магазина (ВКР)

Гибридная рекомендательная система (iALS + ItemKNN, популярное для холодного старта) на данных RetailRocket.

```
ml/      офлайн-контур: эксперимент, обучение, выгрузка в PostgreSQL (Python, implicit)
web/     онлайн-контур: витрина, панель метрик, REST API, виджет (Next.js, TypeScript)
db/      схема базы данных
data/    компактные данные RetailRocket
.github/workflows/  загрузка данных, первичная выгрузка, ежедневное переобучение
```

## API
- `GET /api/recommendations?visitor=ID&n=10` — персональные рекомендации (или популярное для нового посетителя)
- `GET /api/similar?item=ID&n=10` — похожие товары
- `POST /api/events` — `{"visitor":"ID","item":"ID","type":"view|addtocart|transaction"}`
- `GET /api/metrics` — метрики моделей

## Запуск
1. Создать базу PostgreSQL (Neon), строку подключения сохранить в секрет репозитория `DATABASE_URL` и в переменные окружения сайта.
2. Запустить workflow `bootstrap` — схема БД, эксперимент, выгрузка рекомендаций.
3. Сайт: каталог `web`, `npm run build`. Переобучение — workflow `retrain` ежедневно.

## Данные
Retailrocket recommender system dataset (Kaggle, Retail Rocket), лицензия CC BY-NC-SA 4.0.
Используются в некоммерческих учебных целях; в `data/` — производные компактные файлы.
