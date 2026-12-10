'use strict';
const $ = id => document.getElementById(id);
const state = {items: [], user: null, token: localStorage.getItem('edumarket_token') || '', authMode: 'login', editingId: null};
const money = value => `${new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0}).format(value)} ₸`;
const escapeHtml = val => String(val ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const show = id => { $(id).hidden = false; };
const hide = id => { $(id).hidden = true; };

function toast(message, error = false) {
  const el = document.createElement('div');
  el.className = `toast${error ? ' error' : ''}`;
  el.textContent = message;
  $('toastContainer').append(el);
  setTimeout(() => el.remove(), 4000);
}

async function api(path, options = {}) {
  const headers = { ...(options.body ? {'Content-Type': 'application/json'} : {}), ...(state.token ? {Authorization: `Bearer ${state.token}`} : {}) };
  let response;
  try {
    response = await fetch(path, {...options, headers});
  } catch {
    throw Error('Нет связи с сервером. Запустите npm run dev.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(`${response.status}: ${result.message || 'Ошибка запроса'}${result.errors?.length ? '\n' + result.errors.join('; ') : ''}`);
  return result;
}

function updateSession() {
  const isAdmin = state.user?.role === 'admin';
  document.querySelectorAll('.admin-only').forEach(el => el.hidden = !isAdmin);
  $('topAuth').hidden = !!state.user;
  $('topLogout').hidden = !state.user;
  $('userInfo').hidden = !state.user;
  $('userInfo').textContent = state.user?.name || '';
  $('topRole').textContent = state.user ? state.user.role : 'Гость';
  renderProducts();
}

async function loadProducts() {
  try {
    const response = await api('/api/resources');
    state.items = response.items;
    const categories = [...new Set(state.items.map(i => i.category))].sort();
    const selected = $('categorySelect').value;
    $('categorySelect').innerHTML = '<option value="all">Все категории</option>' + categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    $('categorySelect').value = categories.includes(selected) ? selected : 'all';
    renderProducts();
  } catch (err) {
    $('productGrid').innerHTML = `<tr><td colspan="6">Не удалось загрузить каталог: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderProducts() {
  const isAdmin = state.user?.role === 'admin';
  const filter = $('categorySelect').value;
  const query = $('searchInput').value.trim().toLowerCase();
  const found = state.items.filter(item => (filter === 'all' || item.category === filter) && `${item.name} ${item.description}`.toLowerCase().includes(query));
  $('foundCount').textContent = `Найдено товаров: ${found.length} из ${state.items.length}`;
  if (!found.length) {
    $('productGrid').innerHTML = '<tr><td colspan="6">Товары не найдены</td></tr>';
    return;
  }
  $('productGrid').innerHTML = found.map(item => {
    const actions = isAdmin
      ? `<td class="actions"><button class="btn btn-small" data-action="edit" data-id="${escapeHtml(item.id)}" type="button">Изменить</button> <button class="btn btn-small btn-red" data-action="delete" data-id="${escapeHtml(item.id)}" type="button">Удалить</button></td>`
      : '';
    return `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.description)}</td><td>${money(item.price)}</td><td>${item.stock}</td>${actions}</tr>`;
  }).join('');
}

function authTab(mode) {
  state.authMode = mode;
  const isRegister = mode === 'register';
  $('loginTab').classList.toggle('active', !isRegister);
  $('registerTab').classList.toggle('active', isRegister);
  $('authTitle').textContent = isRegister ? 'Регистрация' : 'Вход';
  $('nameRow').hidden = !isRegister;
  $('authName').required = isRegister;
  $('roleInfo').hidden = !isRegister;
  $('demoAccounts').hidden = isRegister;
  $('authSubmit').textContent = isRegister ? 'Зарегистрироваться' : 'Войти';
  $('authPassword').autocomplete = isRegister ? 'new-password' : 'current-password';
}
function openAuth(mode = 'login') { authTab(mode); show('authOverlay'); }
function closeAuth() { hide('authOverlay'); $('authForm').reset(); }

async function submitAuth(event) {
  event.preventDefault();
  $('authSubmit').disabled = true;
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  try {
    if (state.authMode === 'register') {
      await api('/api/register', {method: 'POST', body: JSON.stringify({name: $('authName').value, email, password})});
      toast('Регистрация прошла успешно');
    }
    const login = await api('/api/login', {method: 'POST', body: JSON.stringify({email, password})});
    state.token = login.token;
    localStorage.setItem('edumarket_token', state.token);
    state.user = login.user;
    closeAuth();
    updateSession();
    toast(`Вы вошли как ${state.user.name}`);
  } catch (err) {
    toast(err.message, true);
  } finally {
    $('authSubmit').disabled = false;
  }
}

async function restoreSession() {
  if (!state.token) return;
  try {
    state.user = (await api('/api/profile')).user;
  } catch {
    state.token = '';
    state.user = null;
    localStorage.removeItem('edumarket_token');
  }
  updateSession();
}

function logout() {
  state.user = null;
  state.token = '';
  localStorage.removeItem('edumarket_token');
  updateSession();
  toast('Вы вышли из аккаунта');
}

async function openProfile() {
  if (!state.token) return openAuth();
  try {
    const {user} = await api('/api/profile');
    $('profileName').textContent = user.name;
    $('profileEmail').textContent = user.email;
    $('profileRole').textContent = user.role;
    $('profileId').textContent = user.id;
    $('profileDate').textContent = new Date(user.createdAt).toLocaleDateString('ru-RU');
    show('profileOverlay');
  } catch (err) {
    toast(err.message, true);
  }
}

function openProduct(id = null) {
  if (state.user?.role !== 'admin') return toast('Только администратор может управлять товарами', true);
  state.editingId = id;
  $('productForm').reset();
  $('productTitle').textContent = id ? 'Изменить товар' : 'Добавить товар';
  if (id) {
    const item = state.items.find(p => p.id === id);
    if (!item) return toast('Товар не найден', true);
    $('productName').value = item.name;
    $('productCategory').value = item.category;
    $('productPrice').value = item.price;
    $('productStock').value = item.stock;
    $('productDescription').value = item.description;
  }
  show('productOverlay');
}

async function submitProduct(event) {
  event.preventDefault();
  const edit = !!state.editingId;
  const old = edit ? state.items.find(p => p.id === state.editingId) : null;
  const item = {
    name: $('productName').value.trim(),
    category: $('productCategory').value,
    price: Number($('productPrice').value),
    stock: Number($('productStock').value),
    description: $('productDescription').value.trim(),
    ...(old?.emoji ? {emoji: old.emoji} : {})
  };
  $('productSubmit').disabled = true;
  try {
    await api(edit ? `/api/resources/${encodeURIComponent(state.editingId)}` : '/api/resources', {method: edit ? 'PUT' : 'POST', body: JSON.stringify(item)});
    hide('productOverlay');
    toast(edit ? 'Товар обновлён' : 'Товар добавлен');
    await loadProducts();
  } catch (err) {
    toast(err.message, true);
  } finally {
    $('productSubmit').disabled = false;
  }
}

async function deleteProduct(id) {
  const item = state.items.find(x => x.id === id);
  if (!item || !confirm(`Удалить товар «${item.name}»?`)) return;
  try {
    await api(`/api/resources/${encodeURIComponent(id)}`, {method: 'DELETE'});
    toast('Товар удалён');
    await loadProducts();
  } catch (err) {
    toast(err.message, true);
  }
}

$('topAuth').addEventListener('click', () => openAuth());
$('topLogout').addEventListener('click', logout);
$('navProfile').addEventListener('click', openProfile);
$('createButton').addEventListener('click', () => openProduct());
$('loginTab').addEventListener('click', () => authTab('login'));
$('registerTab').addEventListener('click', () => authTab('register'));
$('authForm').addEventListener('submit', submitAuth);
$('productForm').addEventListener('submit', submitProduct);
$('searchInput').addEventListener('input', renderProducts);
$('categorySelect').addEventListener('change', renderProducts);
$('demoCustomer').addEventListener('click', () => { $('authEmail').value = 'customer@demo.kz'; $('authPassword').value = 'Customer123!'; });
$('demoAdmin').addEventListener('click', () => { $('authEmail').value = 'admin@demo.kz'; $('authPassword').value = 'Admin12345!'; });
$('productGrid').addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.action === 'edit') openProduct(button.dataset.id);
  if (button.dataset.action === 'delete') deleteProduct(button.dataset.id);
});
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => hide(button.dataset.close)));
document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.modal-backdrop:not([hidden])').forEach(el => hide(el.id)); });

updateSession();
loadProducts();
restoreSession();
