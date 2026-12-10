'use strict';
require('dotenv').config();
const { createApp } = require('./src/app');
const port = Number(process.env.PORT || 3000);
try {
  const app = createApp();
  app.listen(port, () => {
    console.log(`\nEduMarket открыт: http://localhost:${port}`);
    console.log('Демо-пользователи настраиваются командой npm run setup.');
    console.log('Postman API: http://localhost:' + port + '/api/health\n');
  });
} catch (err) {
  console.error('Ошибка запуска:', err.message);
  process.exitCode = 1;
}
