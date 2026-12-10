# Зертханалық жұмыс №7–8: Деректер қорымен байланыстыру, валидация және қателерді өңдеу

**Студент:** _аты-жөні, тобы_

Node.js және Express негізіндегі REST API. Жоба MySQL (Sequelize, `mysql2`) және MongoDB (`MongoClient`, Mongoose) дерекқорларымен жұмыс істейді, модельдерге валидация қолданады және HTTP қателерін бизнес-қате ретінде өңдейді.

## Технологиялар

`express`, `sequelize`, `mysql2`, `mongodb`, `mongoose`, `express-rate-limit`, `dotenv`

## Іске қосу

1. MySQL және MongoDB серверлерін іске қосыңыз.
2. MySQL ішінде дерекқор жасаңыз:

```sql
CREATE DATABASE IF NOT EXISTS lab78 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

3. Тәуелділіктерді орнатып, `.env` файлын жасаңыз, онда `MYSQL_PASSWORD` мәнін көрсетіңіз:

```powershell
npm install
Copy-Item .env.example .env
```

4. Серверді іске қосыңыз:

```powershell
npm start
```

Сервер: **http://localhost:3003**. Кестелерді `sequelize.sync()` өзі жасайды.

## Веб-интерфейс

Браузерде **http://localhost:3003** ашылатын бет (`public/` қалтасы). Үш қойындыда жазбаларды қосу, өзгерту және өшіру `fetch` арқылы API-ға сұраныс жіберу арқылы орындалады:

- **Студенттер:** Sequelize (`/api/students`)
- **Жазбалар:** Mongoose (`/api/notes`)
- **Тапсырмалар:** MongoClient (`/api/mongo/tasks`)

Сервер қате қайтарса (мысалы, 422), бетте қате коды мен мәтіні көрсетіледі. Маршруттар тізімі: `GET /api`.

## Зертханалық жұмыс №7. Деректер қорымен байланыстыру

**Sequelize (MySQL):** `Student`, `Profile`, `Course`, `Lesson` модельдері және байланыстар:

- 1:1: Student — Profile
- 1:N: Course — Lesson
- M:N: Student — Course

| Әдіс | Маршрут |
|---|---|
| GET, POST | `/api/students` |
| GET, PUT, DELETE | `/api/students/:id` |
| POST | `/api/students/:id/profile` |
| POST | `/api/students/:id/courses/:courseId` |
| GET, POST | `/api/courses` |
| POST | `/api/courses/:id/lessons` |
| GET | `/api/lessons` |

**mysql2:** `createConnection`, пул, Promise API, `SELECT` / `INSERT` / `UPDATE` / `DELETE`

| Әдіс | Маршрут |
|---|---|
| GET | `/api/mysql/info` (`createConnection`) |
| GET, POST | `/api/mysql/students` |
| GET, PUT, DELETE | `/api/mysql/students/:id` |

**MongoDB, нативті драйвер `MongoClient`:** `insertOne`, `find`, `findOne`, `updateOne`, `deleteOne`

| Әдіс | Маршрут |
|---|---|
| GET, POST | `/api/mongo/tasks` |
| GET, PUT, DELETE | `/api/mongo/tasks/:id` |

**Mongoose:** `Note` схемасы және CRUD

| Әдіс | Маршрут |
|---|---|
| GET, POST | `/api/notes` |
| PUT, DELETE | `/api/notes/:id` |

## Зертханалық жұмыс №8. Валидация және қателерді өңдеу

### Валидация

- **Student:** `name` 2–100 таңба, `email` дұрыс формат және бірегей, `age` 16–100 бүтін сан
- **Profile:** `city` міндетті, `phone` дұрыс формат
- **Course / Lesson:** `title` 3–120 таңба
- **Note (Mongoose):** `studentName` 2–100, `text` 3–1000 таңба
- **mysql2 және MongoClient:** мәндер қолмен тексеріледі

### HTTP қателері

| Код | Атауы | Қашан қайтарылады |
|---|---|---|
| 400 | Bad Request | Қате ID, қате JSON, міндетті өріс жоқ |
| 401 | Unauthorized | `x-api-key` жоқ (`GET /api/protected`) |
| 403 | Forbidden | `x-role: admin` жоқ (`GET /api/admin`) |
| 404 | Not Found | Жазба табылмады |
| 409 | Conflict | Email қайталанады, студент курсқа бұрын жазылған |
| 422 | Unprocessable Content | Мәндер валидациядан өтпеді |
| 429 | Too Many Requests | Минутына 5-тен көп сұраныс (`GET /api/limited`) |
| 500 | Internal Server Error | Сервер қатесі (`GET /api/debug/error`) |
| 503 | Service Unavailable | Дерекқор қолжетімсіз |

Қате жауабының түрі: `{"status": 404, "error": "Студент не найден"}`
