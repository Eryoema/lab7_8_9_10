'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const store = require('./store');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedCategories = ['Канцтовары', 'Аксессуары', 'Электроника', 'Другое'];
const safeUser = ({passwordHash, ...user}) => user;
const success = (res, status, message, extra = {}) => res.status(status).json({success: true, message, ...extra});
const fail = (res, status, message, errors) => res.status(status).json({success: false, message, ...(errors ? {errors} : {})});

function createApp() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('GENERATED_')) {
    throw new Error('JWT_SECRET не настроен. Сначала выполните npm run setup');
  }
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '20kb' }));

  const failedLoginsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: req => `${ipKeyGenerator(req.ip || '127.0.0.1')}|${String(req.body?.email || '').trim().toLowerCase()}`,
    handler: (req, res) => fail(res, 429, 'Слишком много неудачных попыток входа. Повторите через 15 минут.')
  });

  function auth(req, res, next) {
    const header = req.get('Authorization') || '';
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) return fail(res, 401, 'Для доступа нужен JWT-токен в заголовке Authorization: Bearer <token>.');
    try {
      const payload = jwt.verify(match[1], process.env.JWT_SECRET, {algorithms: ['HS256']});
      if (typeof payload.sub !== 'string') return fail(res, 401, 'Недействительный токен.');
      const user = store.read('users').find(u => u.id === payload.sub);
      if (!user) return fail(res, 401, 'Пользователь для данного токена не найден.');
      req.user = safeUser(user);
      next();
    } catch (err) {
      if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
        return fail(res, 401, 'JWT отсутствует, просрочен или недействителен.');
      }
      next(err);
    }
  }
  const onlyAdmin = (req, res, next) => req.user.role === 'admin' ? next() : fail(res, 403, 'Доступ запрещён: операция разрешена только admin.');

  app.get('/api/health', (req, res) => success(res, 200, 'API работает', {status: 'ok', service: 'EduMarket API'}));

  app.post('/api/register', (req, res) => {
    const {name, email, password, role} = req.body || {};
    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !name.trim() || !email.trim() || !password) {
      return fail(res, 400, 'Для регистрации нужны name, email и password.');
    }
    if (name.trim().length < 2 || name.trim().length > 80) return fail(res, 400, 'Имя должно содержать от 2 до 80 символов.');
    if (!emailRegex.test(email.trim()) || email.trim().length > 160) return fail(res, 400, 'Некорректный формат email.');
    if (password.length < 8 || password.length > 72) return fail(res, 400, 'Пароль должен содержать от 8 до 72 символов.');
    if (role === 'admin') return fail(res, 403, 'Роль admin нельзя назначить через публичную регистрацию.');
    if (role !== undefined && role !== 'customer') return fail(res, 400, 'Публичная регистрация допускает только роль customer.');
    const normalizedEmail = email.trim().toLowerCase();
    const users = store.read('users');
    if (users.some(u => u.email === normalizedEmail)) return fail(res, 409, 'Пользователь с таким email уже зарегистрирован.');
    const user = { id: crypto.randomUUID(), name: name.trim(), email: normalizedEmail, role: 'customer', passwordHash: bcrypt.hashSync(password, 10), createdAt: new Date().toISOString() };
    users.push(user);
    store.write('users', users);
    return success(res, 201, 'Пользователь успешно зарегистрирован.', {user: safeUser(user)});
  });

  app.post('/api/login', failedLoginsLimiter, (req, res) => {
    const {email, password} = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return fail(res, 400, 'Укажите email и password.');
    const user = store.read('users').find(u => u.email === email.trim().toLowerCase());
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) return fail(res, 401, 'Неверный email или пароль.');
    const token = jwt.sign({}, process.env.JWT_SECRET, {subject: user.id, expiresIn: '2h', algorithm: 'HS256'});
    return success(res, 200, 'Вход выполнен.', {token, tokenType: 'Bearer', expiresIn: '2h', user: safeUser(user)});
  });

  app.get('/api/profile', auth, (req, res) => success(res, 200, 'Профиль пользователя.', {user: req.user}));

  // Сохраняем оба варианта: читаемый /api/resources и маршрут /api/ресурс из задания.
  // Express сравнивает URL в percent-encoded виде (/api/%D1%80...), поэтому для кириллицы
  // регистрируем и закодированный вариант пути — иначе /api/ресурс отвечает 404.
  const withEncoded = routes => [...new Set(routes.flatMap(r => [r, encodeURI(r)]))];
  const listRoutes = withEncoded(['/api/resources', '/api/ресурс']);
  const itemRoutes = withEncoded(['/api/resources/:id', '/api/ресурс/:id', '/api/ресур/:id']); // последний вариант — опечатка DELETE в PDF
  app.get(listRoutes, (req, res) => success(res, 200, 'Список товаров.', {items: store.read('products')}));
  app.get(itemRoutes, (req, res) => {
    const item = store.read('products').find(x => x.id === req.params.id);
    return item ? success(res, 200, 'Товар найден.', {item}) : fail(res, 404, 'Товар не найден.');
  });

  function validateProduct(payload) {
    const errors = [];
    const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
    const description = typeof payload?.description === 'string' ? payload.description.trim() : '';
    const category = payload?.category;
    const price = payload?.price;
    const stock = payload?.stock;
    const emoji = typeof payload?.emoji === 'string' ? payload.emoji.trim() : '';
    if (name.length < 3 || name.length > 100) errors.push('name: от 3 до 100 символов');
    if (!allowedCategories.includes(category)) errors.push(`category: одно из ${allowedCategories.join(', ')}`);
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 100000000) errors.push('price: число больше 0 и не больше 100000000');
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) errors.push('stock: целое число от 0 до 1000000');
    if (description.length > 300) errors.push('description: не более 300 символов');
    if (emoji.length > 8) errors.push('emoji: не более 8 символов');
    return { errors, product: {name, description, category, price, stock, emoji: emoji || '📦'} };
  }

  app.post(listRoutes, auth, onlyAdmin, (req, res) => {
    const {errors, product} = validateProduct(req.body);
    if (errors.length) return fail(res, 422, 'Ошибка проверки данных товара.', errors);
    const items = store.read('products');
    const item = {id: crypto.randomUUID(), ...product, createdAt: new Date().toISOString()};
    items.unshift(item);
    store.write('products', items);
    return success(res, 201, 'Товар успешно создан.', {item});
  });
  app.put(itemRoutes, auth, onlyAdmin, (req, res) => {
    const items = store.read('products');
    const index = items.findIndex(x => x.id === req.params.id);
    if (index === -1) return fail(res, 404, 'Товар не найден.');
    const {errors, product} = validateProduct(req.body);
    if (errors.length) return fail(res, 422, 'Ошибка проверки данных товара.', errors);
    items[index] = {...items[index], ...product, updatedAt: new Date().toISOString()};
    store.write('products', items);
    return success(res, 200, 'Товар обновлён.', {item: items[index]});
  });
  app.delete(itemRoutes, auth, onlyAdmin, (req, res) => {
    const items = store.read('products');
    const index = items.findIndex(x => x.id === req.params.id);
    if (index === -1) return fail(res, 404, 'Товар не найден.');
    const [deleted] = items.splice(index, 1);
    store.write('products', items);
    return success(res, 200, 'Товар удалён.', {deletedId: deleted.id});
  });

  app.use('/api', (req, res) => fail(res, 404, 'API-маршрут не найден.'));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) return fail(res, 400, 'Неправильный формат JSON в теле запроса.');
    if (err.status === 413) return fail(res, 413, 'Слишком большой запрос.');
    console.error('[Internal error]', err);
    return fail(res, 500, 'Внутренняя ошибка сервера.');
  });
  return app;
}
module.exports = { createApp };
