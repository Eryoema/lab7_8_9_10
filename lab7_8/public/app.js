// Клиент: fetch-запросы к API сервера (как в уроках «Express и MongoDB» / «Express и Mongoose»)

const message = document.getElementById('message');

function showMessage(text, isError) {
  message.textContent = text;
  message.className = 'message ' + (isError ? 'error' : 'ok');
  message.hidden = false;
}

// Общая функция запроса: при ошибке показывает код и текст из JSON {status, error}
async function request(url, method = 'GET', body) {
  const response = await fetch(url, {
    method,
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`${response.status}: ${data?.error || response.statusText}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text ?? '';
  return td;
}

function actions(onEdit, onDelete) {
  const td = document.createElement('td');
  td.className = 'actions';
  const edit = document.createElement('button');
  edit.textContent = 'Өзгерту';
  edit.className = 'secondary';
  edit.addEventListener('click', onEdit);
  const del = document.createElement('button');
  del.textContent = 'Өшіру';
  del.className = 'danger';
  del.addEventListener('click', onDelete);
  td.append(edit, del);
  return td;
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString('kk-KZ') : '';
}

function emptyRow(tbody, columns, text) {
  const tr = document.createElement('tr');
  const td = cell(text);
  td.colSpan = columns;
  td.className = 'empty';
  tr.append(td);
  tbody.append(tr);
}

// Описание каждого раздела: адрес API, форма, как показать строку и как собрать тело запроса
const sections = {
  students: {
    url: '/api/students',
    form: document.getElementById('studentForm'),
    columns: 6,
    idOf: item => item.id,
    row: item => [item.id, item.name, item.email, item.age, (item.Courses || []).map(c => c.title).join(', ')],
    fill: (form, item) => { form.elements.name.value = item.name; form.email.value = item.email; form.age.value = item.age; },
    body: form => ({ name: form.elements.name.value.trim(), email: form.email.value.trim(), age: Number(form.age.value) })
  },
  notes: {
    url: '/api/notes',
    form: document.getElementById('noteForm'),
    columns: 4,
    idOf: item => item._id,
    row: item => [item.studentName, item.text, formatDate(item.createdAt)],
    fill: (form, item) => { form.studentName.value = item.studentName; form.text.value = item.text; },
    body: form => ({ studentName: form.studentName.value.trim(), text: form.text.value.trim() })
  },
  tasks: {
    url: '/api/mongo/tasks',
    form: document.getElementById('taskForm'),
    columns: 4,
    idOf: item => item._id,
    row: item => [item.title, item.done ? '✔ Орындалды' : 'Орындалмады', formatDate(item.createdAt)],
    fill: (form, item) => { form.title.value = item.title; form.done.checked = item.done; },
    body: form => ({ title: form.title.value.trim(), done: form.done.checked })
  }
};

async function load(name) {
  const section = sections[name];
  const tbody = document.querySelector(`#${name} tbody`);
  tbody.replaceChildren();
  try {
    const items = await request(section.url);
    if (!items.length) emptyRow(tbody, section.columns, 'Әзірге жазба жоқ');
    for (const item of items) {
      const tr = document.createElement('tr');
      tr.append(...section.row(item).map(cell));
      tr.append(actions(
        () => { section.form.elements.id.value = section.idOf(item); section.fill(section.form, item); section.form.scrollIntoView({ behavior: 'smooth' }); },
        () => remove(name, section.idOf(item))
      ));
      tbody.append(tr);
    }
  } catch (error) {
    emptyRow(tbody, section.columns, `Жүктеу мүмкін болмады (${error.message})`);
  }
}

async function remove(name, id) {
  if (!confirm('Жазбаны өшіру керек пе?')) return;
  try {
    await request(`${sections[name].url}/${id}`, 'DELETE');
    showMessage('Өшірілді', false);
    sections[name].form.reset();
    load(name);
  } catch (error) {
    showMessage(error.message, true);
  }
}

for (const [name, section] of Object.entries(sections)) {
  section.form.addEventListener('submit', async event => {
    event.preventDefault();
    const id = section.form.elements.id.value;
    try {
      // Есть id — PUT (изменение), нет — POST (создание)
      if (id) await request(`${section.url}/${id}`, 'PUT', section.body(section.form));
      else await request(section.url, 'POST', section.body(section.form));
      showMessage(id ? 'Өзгерістер сақталды' : 'Жазба қосылды', false);
      section.form.reset();
      load(name);
    } catch (error) {
      showMessage(error.message, true);
    }
  });
  // reset очищает и скрытое поле id, чтобы следующая отправка была созданием
  section.form.addEventListener('reset', () => { setTimeout(() => { section.form.elements.id.value = ''; }); });
}

// Вкладки
for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach(p => { p.hidden = p.id !== tab.dataset.tab; });
    message.hidden = true;
    load(tab.dataset.tab);
  });
}

load('students');
