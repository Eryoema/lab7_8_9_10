'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edumarket-test-'));
process.env.DATA_DIR = tmp;
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
const {seedDemoData} = require('../src/seed');
const {createApp} = require('../src/app');
seedDemoData();

test('Лабораторная: коды 200, 201, 400, 401, 403, 404, 409, 422, 429', async t => {
  const server = await new Promise(resolve => {const server = createApp().listen(0, () => resolve(server));});
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route, method = 'GET', data = undefined, token = '') {
    const response = await fetch(base + route, {
      method,
      headers: { ...(data !== undefined ? {'Content-Type': 'application/json'} : {}), ...(token ? {Authorization: `Bearer ${token}`} : {}) },
      ...(data !== undefined ? {body: JSON.stringify(data)} : {})
    });
    return {status: response.status, body: await response.json()};
  }
  let customerToken, adminToken, itemId;
  try {
    await t.test('200: публичные товары и /api/ресурс', async () => {
      for (const route of ['/api/resources', '/api/ресурс', '/api/health']) {
        const res = await request(route);
        assert.equal(res.status, 200);
        assert.equal(res.body.success, true);
      }
    });
    await t.test('201: регистрируется customer', async () => {
      const res = await request('/api/register', 'POST', {name: 'Новый Студент', email: 'newstudent@example.com', password: 'Student123!', role: 'customer'});
      assert.equal(res.status, 201);
      assert.equal(res.body.user.role, 'customer');
      assert.equal(res.body.user.passwordHash, undefined);
    });
    await t.test('400: неверный email', async () => {
      const res = await request('/api/register', 'POST', {name: 'Новый Студент', email: 'bad-email', password: 'Student123!'});
      assert.equal(res.status, 400);
    });
    await t.test('409: повторная регистрация', async () => {
      const res = await request('/api/register', 'POST', {name: 'Новый Студент', email: 'newstudent@example.com', password: 'Student123!'});
      assert.equal(res.status, 409);
    });
    await t.test('403: запрет публичной регистрации admin', async () => {
      const res = await request('/api/register', 'POST', {name: 'Уязвимость', email: 'hack@example.com', password: 'Student123!', role: 'admin'});
      assert.equal(res.status, 403);
    });
    await t.test('401: неверный пароль', async () => {
      const res = await request('/api/login', 'POST', {email: 'customer@demo.kz', password: 'wrong-pass'});
      assert.equal(res.status, 401);
    });
    await t.test('200: вход customer -> JWT', async () => {
      const res = await request('/api/login', 'POST', {email: 'customer@demo.kz', password: 'Customer123!'});
      assert.equal(res.status, 200);
      assert.ok(res.body.token);
      customerToken = res.body.token;
    });
    await t.test('401: нет токена и недействительный JWT', async () => {
      assert.equal((await request('/api/profile')).status, 401);
      assert.equal((await request('/api/profile','GET',undefined,'invalid.jwt.token')).status, 401);
    });
    await t.test('200: профиль customer', async () => {
      const res = await request('/api/profile','GET',undefined,customerToken);
      assert.equal(res.status, 200);
      assert.equal(res.body.user.role, 'customer');
    });
    await t.test('403: customer не может создавать ресурс', async () => {
      const res = await request('/api/resources','POST',{name:'Запрет',category:'Другое',price:100,stock:1},customerToken);
      assert.equal(res.status, 403);
    });
    await t.test('200: вход admin', async () => {
      const res = await request('/api/login','POST',{email:'admin@demo.kz',password:'Admin12345!'});
      assert.equal(res.status, 200);
      adminToken = res.body.token;
    });
    await t.test('422: невалидный товар', async () => {
      const res = await request('/api/resources','POST',{name:'a',category:'???',price:-10,stock:-1},adminToken);
      assert.equal(res.status, 422);
      assert.ok(res.body.errors.length >= 3);
    });
    await t.test('201: admin создаёт товар', async () => {
      const res = await request('/api/resources','POST',{name:'Тестовый блокнот',description:'Для теста',category:'Канцтовары',price:3500,stock:10,emoji:'📓'},adminToken);
      assert.equal(res.status, 201);
      itemId = res.body.item.id;
    });
    await t.test('200: admin редактирует товар', async () => {
      const res = await request('/api/ресурс/' + itemId,'PUT',{name:'Обновлённый блокнот',description:'Изменён',category:'Канцтовары',price:3900,stock:20,emoji:'📓'},adminToken);
      assert.equal(res.status, 200);
      assert.equal(res.body.item.price, 3900);
    });
    await t.test('200: admin удаляет товар, 404: удаление повторно', async () => {
      assert.equal((await request('/api/ресур/' + itemId,'DELETE',undefined,adminToken)).status, 200);
      assert.equal((await request('/api/resources/' + itemId,'DELETE',undefined,adminToken)).status, 404);
    });
    await t.test('429: ограничение 5 неудачных попыток на email за 15 минут', async () => {
      const email = `limit.${crypto.randomBytes(6).toString('hex')}@demo.kz`;
      for (let i = 0; i < 5; i++) assert.equal((await request('/api/login','POST',{email, password:'wrong-password'})).status, 401);
      const rateLimited = await request('/api/login','POST',{email, password:'wrong-password'});
      assert.equal(rateLimited.status, 429);
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tmp, {recursive:true, force:true});
  }
});
