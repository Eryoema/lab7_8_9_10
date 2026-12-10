require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const mysql = require('mysql2/promise');
const { rateLimit } = require('express-rate-limit');
const { MongoClient, ObjectId } = require('mongodb');
const { ValidationError, UniqueConstraintError, ForeignKeyConstraintError, ConnectionError } = require('sequelize');
const { sequelize, Student, Profile, Course, Lesson } = require('./models');

const app = express();
app.use(express.json());
// HTML-страница (Express + MongoDB/Mongoose/Sequelize, как в уроках metanit)
app.use(express.static(require('path').join(__dirname, 'public')));
const mysqlConfig = {
  host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE
};
const pool = mysql.createPool({ ...mysqlConfig, waitForConnections: true, connectionLimit: 10 });
// Нативный драйвер MongoDB (MongoClient) — отдельно от Mongoose
const mongoClient = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
let tasksCollection = null;
const Note = mongoose.model('Note', new mongoose.Schema({
  studentName: { type: String, required: [true, 'Имя студента обязательно'], trim: true, minlength: [2, 'Имя студента: минимум 2 символа'], maxlength: [100, 'Имя студента: максимум 100 символов'] },
  text: { type: String, required: [true, 'Текст заметки обязателен'], trim: true, minlength: [3, 'Текст: минимум 3 символа'], maxlength: [1000, 'Текст: максимум 1000 символов'] }
}, { timestamps: true }));

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next); }
function requireKey(req, res, next) {
  if (req.get('x-api-key') !== process.env.DEMO_API_KEY) return next(httpError(401, 'Нужен правильный x-api-key'));
  next();
}
function requireAdmin(req, res, next) {
  if (req.get('x-role') !== 'admin') return next(httpError(403, 'Доступ только для admin'));
  next();
}
function parseId(input) {
  if (!/^[1-9]\d*$/.test(String(input)) || !Number.isSafeInteger(Number(input))) throw httpError(400, 'Некорректный ID');
  return Number(input);
}
// Тело запроса должно быть JSON-объектом только с разрешёнными полями, иначе 400
function requireObject(body, allowed) {
  if (!body || Array.isArray(body) || typeof body !== 'object') throw httpError(400, 'Нужен JSON-объект');
  const unknown = Object.keys(body).filter(k => !allowed.includes(k));
  if (unknown.length) throw httpError(400, `Неизвестное поле: ${unknown.join(', ')}`);
}
function validateStudentInput(body) { requireObject(body, ['name','email','age']); }
// Ручная валидация для mysql2 (там нет валидаторов Sequelize), ошибки значений — 422
function validateStudentValues(body, partial) {
  const errors = [];
  if (!partial || 'name' in body) {
    if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100) errors.push('Имя: 2–100 символов');
  }
  if (!partial || 'email' in body) {
    if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) errors.push('Неправильный email');
  }
  if (!partial || 'age' in body) {
    if (!Number.isInteger(body.age) || body.age < 16 || body.age > 100) errors.push('Возраст: целое число от 16 до 100');
  }
  if (errors.length) throw httpError(422, errors.join('; '));
}
function requireTasks() {
  if (!tasksCollection) throw httpError(503, 'MongoDB недоступна');
  return tasksCollection;
}
function parseObjectId(id) {
  if (!ObjectId.isValid(id) || String(new ObjectId(id)) !== id) throw httpError(400, 'Некорректный MongoDB ID');
  return new ObjectId(id);
}
function validateTaskValues(body, partial) {
  const errors = [];
  if (!partial || 'title' in body) {
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.trim().length > 200) errors.push('Название задачи: 3–200 символов');
  }
  if ('done' in body && typeof body.done !== 'boolean') errors.push('done должно быть true или false');
  if (errors.length) throw httpError(422, errors.join('; '));
}
function requireMongo() {
  if (mongoose.connection.readyState !== 1) throw httpError(503, 'MongoDB недоступна');
}
function validateNoteInput(body) { requireObject(body, ['studentName','text']); }
app.get('/api', (req, res) => res.json({ project: 'University Labs 7+8', routes: [
  '/api/students', '/api/courses', '/api/lessons', '/api/mysql/students', '/api/mysql/info', '/api/notes', '/api/mongo/tasks',
  '/api/protected', '/api/admin', '/api/limited', '/api/debug/error', '/api/debug/status'
], help: 'См. README.md' }));

// Sequelize CRUD, validations, 1:1 Student–Profile, M:N Student–Course
app.get('/api/students', asyncRoute(async (req,res) => {
  res.json(await Student.findAll({ include: [Profile, Course], order: [['id','ASC']] }));
}));
app.post('/api/students', asyncRoute(async (req,res) => {
  validateStudentInput(req.body);
  if (!['name','email','age'].every(k => Object.hasOwn(req.body, k))) throw httpError(400, 'Нужны name, email, age');
  const student = await Student.create(req.body);
  res.status(201).json(student);
}));
app.get('/api/students/:id', asyncRoute(async (req,res) => {
  const item = await Student.findByPk(parseId(req.params.id), { include: [Profile, Course] });
  if (!item) throw httpError(404, 'Студент не найден');
  res.json(item);
}));
app.put('/api/students/:id', asyncRoute(async (req,res) => {
  validateStudentInput(req.body);
  const item = await Student.findByPk(parseId(req.params.id));
  if (!item) throw httpError(404, 'Студент не найден');
  await item.update(req.body);
  res.json(item);
}));
app.delete('/api/students/:id', asyncRoute(async (req,res) => {
  const deleted = await Student.destroy({ where: { id: parseId(req.params.id) } });
  if (!deleted) throw httpError(404, 'Студент не найден');
  res.json({ message: 'Студент удалён' });
}));
app.post('/api/students/:id/profile', asyncRoute(async (req,res) => {
  const student = await Student.findByPk(parseId(req.params.id));
  if (!student) throw httpError(404, 'Студент не найден');
  requireObject(req.body, ['city','phone']);
  const exists = await student.getProfile();
  if (exists) throw httpError(409, 'Профиль уже существует');
  res.status(201).json(await student.createProfile(req.body));
}));
app.post('/api/students/:id/courses/:courseId', asyncRoute(async (req,res) => {
  const student = await Student.findByPk(parseId(req.params.id));
  const course = await Course.findByPk(parseId(req.params.courseId));
  if (!student || !course) throw httpError(404, 'Студент или курс не найден');
  if (await student.hasCourse(course)) throw httpError(409, 'Студент уже записан на курс');
  await student.addCourse(course);
  res.status(201).json({ message: 'Студент записан на курс' });
}));
app.get('/api/courses', asyncRoute(async (req,res) => res.json(await Course.findAll({ include: [Lesson, Student] }))));
app.post('/api/courses', asyncRoute(async (req,res) => {
  requireObject(req.body, ['title']);
  res.status(201).json(await Course.create(req.body));
}));
app.get('/api/lessons', asyncRoute(async (req,res) => res.json(await Lesson.findAll({ include: Course }))));
app.post('/api/courses/:id/lessons', asyncRoute(async (req,res) => {
  const course = await Course.findByPk(parseId(req.params.id));
  if (!course) throw httpError(404, 'Курс не найден');
  requireObject(req.body, ['title']);
  res.status(201).json(await course.createLesson(req.body));
}));

// mysql2: одиночное подключение createConnection (открыть → запрос → закрыть)
app.get('/api/mysql/info', asyncRoute(async (req,res) => {
  const connection = await mysql.createConnection(mysqlConfig);
  try {
    const [rows] = await connection.query('SELECT VERSION() AS version, DATABASE() AS db');
    res.json(rows[0]);
  } finally {
    await connection.end();
  }
}));

// mysql2 Promise API + connection pool + parameterized query (CRUD)
app.get('/api/mysql/students', asyncRoute(async (req,res) => {
  const [rows] = await pool.execute('SELECT id, name, email, age FROM Students ORDER BY id');
  res.json(rows);
}));
app.get('/api/mysql/students/:id', asyncRoute(async (req,res) => {
  const [rows] = await pool.execute('SELECT id, name, email, age FROM Students WHERE id = ?', [parseId(req.params.id)]);
  if (!rows.length) throw httpError(404, 'Студент не найден');
  res.json(rows[0]);
}));
app.post('/api/mysql/students', asyncRoute(async (req,res) => {
  validateStudentInput(req.body);
  if (!['name','email','age'].every(k => Object.hasOwn(req.body, k))) throw httpError(400, 'Нужны name, email, age');
  validateStudentValues(req.body, false);
  const { name, email, age } = req.body;
  const [result] = await pool.execute(
    'INSERT INTO Students (name, email, age, createdAt, updatedAt) VALUES (?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
    [name.trim(), email, age]);
  res.status(201).json({ id: result.insertId, name: name.trim(), email, age });
}));
app.put('/api/mysql/students/:id', asyncRoute(async (req,res) => {
  const id = parseId(req.params.id);
  validateStudentInput(req.body);
  const fields = ['name','email','age'].filter(k => Object.hasOwn(req.body, k));
  if (!fields.length) throw httpError(400, 'Нужно хотя бы одно поле: name, email, age');
  validateStudentValues(req.body, true);
  // Имена колонок берутся только из белого списка, значения — через плейсхолдеры
  const values = fields.map(k => k === 'name' ? req.body.name.trim() : req.body[k]);
  const [result] = await pool.execute(
    `UPDATE Students SET ${fields.map(k => `${k} = ?`).join(', ')}, updatedAt = UTC_TIMESTAMP() WHERE id = ?`,
    [...values, id]);
  if (!result.affectedRows) throw httpError(404, 'Студент не найден');
  const [rows] = await pool.execute('SELECT id, name, email, age FROM Students WHERE id = ?', [id]);
  res.json(rows[0]);
}));
app.delete('/api/mysql/students/:id', asyncRoute(async (req,res) => {
  const [result] = await pool.execute('DELETE FROM Students WHERE id = ?', [parseId(req.params.id)]);
  if (!result.affectedRows) throw httpError(404, 'Студент не найден');
  res.json({ message: 'Студент удалён' });
}));

// MongoDB: нативный драйвер (MongoClient) — insertOne, find, findOne, updateOne, deleteOne
app.get('/api/mongo/tasks', asyncRoute(async (req,res) => {
  res.json(await requireTasks().find().sort({ createdAt: -1 }).toArray());
}));
app.get('/api/mongo/tasks/:id', asyncRoute(async (req,res) => {
  const task = await requireTasks().findOne({ _id: parseObjectId(req.params.id) });
  if (!task) throw httpError(404, 'Задача не найдена');
  res.json(task);
}));
app.post('/api/mongo/tasks', asyncRoute(async (req,res) => {
  const tasks = requireTasks();
  requireObject(req.body, ['title','done']);
  validateTaskValues(req.body, false);
  const task = { title: req.body.title.trim(), done: req.body.done ?? false, createdAt: new Date() };
  const result = await tasks.insertOne(task);
  res.status(201).json({ _id: result.insertedId, ...task });
}));
app.put('/api/mongo/tasks/:id', asyncRoute(async (req,res) => {
  const tasks = requireTasks();
  const _id = parseObjectId(req.params.id);
  requireObject(req.body, ['title','done']);
  if (!Object.keys(req.body).length) throw httpError(400, 'Нужно хотя бы одно поле: title, done');
  validateTaskValues(req.body, true);
  const update = { ...req.body };
  if ('title' in update) update.title = update.title.trim();
  const result = await tasks.updateOne({ _id }, { $set: update });
  if (!result.matchedCount) throw httpError(404, 'Задача не найдена');
  res.json(await tasks.findOne({ _id }));
}));
app.delete('/api/mongo/tasks/:id', asyncRoute(async (req,res) => {
  const result = await requireTasks().deleteOne({ _id: parseObjectId(req.params.id) });
  if (!result.deletedCount) throw httpError(404, 'Задача не найдена');
  res.json({ message: 'Задача удалена' });
}));

// MongoDB + Mongoose CRUD
app.get('/api/notes', asyncRoute(async (req,res) => {
  requireMongo();
  res.json(await Note.find().sort({ createdAt: -1 }));
}));
app.post('/api/notes', asyncRoute(async (req,res) => {
  requireMongo();
  validateNoteInput(req.body);
  res.status(201).json(await Note.create(req.body));
}));
app.put('/api/notes/:id', asyncRoute(async (req,res) => {
  requireMongo();
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Некорректный MongoDB ID');
  validateNoteInput(req.body);
  const note = await Note.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!note) throw httpError(404, 'Заметка не найдена');
  res.json(note);
}));
app.delete('/api/notes/:id', asyncRoute(async (req,res) => {
  requireMongo();
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(400, 'Некорректный MongoDB ID');
  const note = await Note.findByIdAndDelete(req.params.id);
  if (!note) throw httpError(404, 'Заметка не найдена');
  res.json({ message: 'Заметка удалена' });
}));

// Lab 8: example business errors
app.get('/api/protected', requireKey, (req,res) => res.json({ message: 'Авторизация прошла' }));
app.get('/api/admin', requireKey, requireAdmin, (req,res) => res.json({ message: 'Разрешено администратору' }));
app.get('/api/limited', rateLimit({ windowMs: 60*1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req,res) => res.status(429).json({ error: 'Слишком много запросов; повторите через минуту', status: 429 })
}), (req,res) => res.json({ message: 'Запрос принят; лимит 5 в минуту' }));
app.get('/api/debug/error', requireKey, requireAdmin, (req,res,next) => next(new Error('Тестовая ошибка сервера')));
app.get('/api/debug/status', (req,res) => res.json({ mysql: 'connected if this route works', mongo: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));
app.use((req,res,next) => next(httpError(404, 'Маршрут не найден')));
app.use((err,req,res,next) => {
  let status = err.status || 500;
  let message = err.message || 'Ошибка сервера';
  if (err instanceof UniqueConstraintError) { status = 409; message = 'Запись с таким уникальным значением уже существует'; }
  else if (err instanceof ValidationError) {
    status = 422; message = err.errors.map(e => e.message).join('; ') || err.message;
  } else if (err instanceof mongoose.Error.ValidationError) {
    // У Mongoose err.errors — объект { поле: ошибка }, а не массив
    status = 422; message = Object.values(err.errors).map(e => e.name === 'CastError' ? `Неправильный тип значения поля ${e.path}` : e.message).join('; ') || err.message;
  } else if (err instanceof mongoose.Error.CastError) {
    status = 422; message = `Неправильный тип значения поля ${err.path}`;
  } else if (err instanceof ForeignKeyConstraintError) { status = 409; message = 'Нарушена связь с другой записью'; }
  else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) { status = 400; message = 'Неправильный формат JSON'; }
  else if (err.code === 'ER_DUP_ENTRY') { status = 409; message = 'Запись с таким уникальным значением уже существует'; }
  else if (err instanceof ConnectionError || ['ECONNREFUSED','PROTOCOL_CONNECTION_LOST','ETIMEDOUT'].includes(err.code)) { status = 503; message = 'MySQL недоступна'; }
  else if (['MongoServerSelectionError','MongoNetworkError','MongooseServerSelectionError'].includes(err.name)) { status = 503; message = 'MongoDB недоступна'; }
  if (status === 500) console.error(err);
  res.status(status).json({ status, error: status === 500 ? 'Внутренняя ошибка сервера' : message });
});

async function main() {
  await sequelize.authenticate();
  await sequelize.sync();
  const [course] = await Course.findOrCreate({ where: { title: 'Node.js' }, defaults: { title: 'Node.js' } });
  await Lesson.findOrCreate({ where: { title: 'Express негіздері', courseId: course.id }, defaults: { title: 'Express негіздері', courseId: course.id } });
  try { await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 }); console.log('MongoDB: подключена'); }
  catch (error) { console.warn('MongoDB недоступна: /api/notes вернёт 503.', error.message); }
  try {
    await mongoClient.connect();
    tasksCollection = mongoClient.db().collection('tasks');
    console.log('MongoClient: подключён');
  } catch (error) { console.warn('MongoClient: MongoDB недоступна, /api/mongo/tasks вернёт 503.', error.message); }
  const port = Number(process.env.PORT || 3003);
  app.listen(port, () => console.log(`Сервер: http://localhost:${port}`));
}
main().catch(error => { console.error('Ошибка запуска:', error.message); process.exit(1); });
process.on('SIGINT', async () => { await Promise.allSettled([sequelize.close(), pool.end(), mongoose.disconnect(), mongoClient.close()]); process.exit(0); });
