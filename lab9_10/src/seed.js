'use strict';
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');

const products = [
  { id: 'p-101', name: 'Блокнот Campus A5', category: 'Канцтовары', price: 1590, stock: 42, description: 'Плотные листы, удобный формат для лекций.', emoji: '📓', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 'p-102', name: 'Термокружка Urban', category: 'Аксессуары', price: 5990, stock: 17, description: 'Напиток остаётся тёплым во время занятий.', emoji: '☕', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 'p-103', name: 'Настольная лампа Focus', category: 'Электроника', price: 11990, stock: 8, description: 'Мягкий свет и три режима яркости.', emoji: '💡', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 'p-104', name: 'Рюкзак Daily', category: 'Аксессуары', price: 24990, stock: 12, description: 'Отделение для ноутбука и полезные карманы.', emoji: '🎒', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 'p-105', name: 'Набор маркеров', category: 'Канцтовары', price: 2490, stock: 28, description: 'Цветные маркеры для заметок и схем.', emoji: '🖍️', createdAt: '2026-01-01T10:00:00.000Z' },
  { id: 'p-106', name: 'USB-хаб 4 порта', category: 'Электроника', price: 7490, stock: 15, description: 'Подключайте несколько устройств одновременно.', emoji: '🔌', createdAt: '2026-01-01T10:00:00.000Z' }
];
function seedDemoData(config = {}) {
  const users = store.read('users');
  const entries = [
    { name: 'Администратор', email: config.adminEmail || 'admin@demo.kz', password: config.adminPassword || 'Admin12345!', role: 'admin' },
    { name: 'Демо-покупатель', email: config.customerEmail || 'customer@demo.kz', password: config.customerPassword || 'Customer123!', role: 'customer' }
  ];
  const created = [];
  for (const entry of entries) {
    if (users.some(u => u.email === entry.email.toLowerCase())) continue;
    users.push({ id: crypto.randomUUID(), name: entry.name, email: entry.email.toLowerCase(), passwordHash: bcrypt.hashSync(entry.password, 10), role: entry.role, createdAt: new Date().toISOString() });
    created.push(entry.role);
  }
  store.write('users', users);
  if (!store.exists('products')) store.write('products', products);
  return created;
}
module.exports = { seedDemoData };
