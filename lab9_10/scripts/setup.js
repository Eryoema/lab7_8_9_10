'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dotenv = require('dotenv');
const root = path.join(__dirname, '..');
const envFile = path.join(root, '.env');
if (!fs.existsSync(envFile)) {
  const secret = crypto.randomBytes(48).toString('base64url');
  const content = `# Локальный учебный проект. Не публикуйте .env!\nPORT=3000\nJWT_SECRET=${secret}\nADMIN_EMAIL=admin@demo.kz\nADMIN_PASSWORD=Admin12345!\nCUSTOMER_EMAIL=customer@demo.kz\nCUSTOMER_PASSWORD=Customer123!\n`;
  fs.writeFileSync(envFile, content, { mode: 0o600, flag: 'wx' });
  console.log('Создан .env со случайным JWT_SECRET.');
} else {
  console.log('Файл .env уже существует; секрет не изменён.');
}
dotenv.config({path: envFile});
const {seedDemoData} = require('../src/seed');
const created = seedDemoData({adminEmail: process.env.ADMIN_EMAIL, adminPassword: process.env.ADMIN_PASSWORD, customerEmail: process.env.CUSTOMER_EMAIL, customerPassword: process.env.CUSTOMER_PASSWORD});
console.log(`Данные готовы (новые роли: ${created.join(', ') || 'нет, пользователи существуют'}).`);
console.log(`Admin: ${process.env.ADMIN_EMAIL} / ${process.env.ADMIN_PASSWORD}`);
console.log(`Customer: ${process.env.CUSTOMER_EMAIL} / ${process.env.CUSTOMER_PASSWORD}`);
console.log('Далее: npm run dev ; браузер: http://localhost:3000');
console.log('Внимание: это демонстрационные пароли. Для реального развёртывания замените их.');
