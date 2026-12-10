'use strict';
const fs = require('node:fs');
const path = require('node:path');

function dir() { return process.env.DATA_DIR || path.join(__dirname, '..', 'data'); }
function file(which) { return path.join(dir(), `${which}.json`); }
function exists(which) { return fs.existsSync(file(which)); }
function read(which) {
  const target = file(which);
  if (!fs.existsSync(target)) return [];
  const result = JSON.parse(fs.readFileSync(target, 'utf8'));
  if (!Array.isArray(result)) throw new Error(`Повреждено хранилище ${which}.json`);
  return result;
}
function write(which, value) {
  fs.mkdirSync(dir(), {recursive: true});
  const target = file(which);
  const temp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', {mode: 0o600});
  fs.renameSync(temp, target);
}
module.exports = { dir, exists, read, write };
