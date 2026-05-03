let items = [];
let editing = null;

const loginSection = document.getElementById('login-section');
const adminSection = document.getElementById('admin-section');
const itemsEl = document.getElementById('items');
const modal = document.getElementById('modal');
const logoutBtn = document.getElementById('logout-btn');

if (window.marked) marked.setOptions({ breaks: true, gfm: true });

function renderMD(md) {
  if (!md) return '<span class="md-preview-empty">Inget innehåll än…</span>';
  const html = window.marked ? marked.parse(md) : md;
  return window.DOMPurify ? DOMPurify.sanitize(html) : html;
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/å|ä/g, 'a').replace(/ö/g, 'o')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

async function checkAuth() {
  try {
    const r = await fetch('/api/auth');
    const { authed } = await r.json();
    if (authed) { showAdmin(); load(); }
    else showLogin();
  } catch (e) {
    showLogin();
  }
}

function showLogin() {
  loginSection.hidden = false;
  adminSection.hidden = true;
  logoutBtn.hidden = true;
}
function showAdmin() {
  loginSection.hidden = true;
  adminSection.hidden = false;
  logoutBtn.hidden = false;
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = document.getElementById('password').value;
  const errEl = document.getElementById('login-error');
  errEl.hidden = true;
  try {
    const r = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    if (r.ok) { showAdmin(); load(); }
    else { errEl.textContent = 'Fel lösenord'; errEl.hidden = false; }
  } catch (err) {
    errEl.textContent = 'Något gick fel';
    errEl.hidden = false;
  }
});

logoutBtn.addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  document.getElementById('password').value = '';
  showLogin();
});

async function load() {
  try {
    const r = await fetch('/api/portfolio');
    items = await r.json();
    render();
  } catch (e) {
    itemsEl.innerHTML = '<p class="muted">Kunde inte läsa in projekt.</p>';
  }
}

function render() {
  itemsEl.innerHTML = '';
  if (!items.length) {
    itemsEl.innerHTML = '<p class="muted">Inga projekt än. Klicka på "Nytt projekt" för att skapa ett.</p>';
    return;
  }
  items.forEach(item => {
    const el = document.createElement('div');
    el.className = 'admin-item';
    const imgs = (item.images || []).map(src =>
      `<div class="admin-item-img" style="background-image:url('${esc(src)}')">
         <button type="button" class="img-del" data-img="${esc(src)}" data-id="${esc(item.id)}" title="Ta bort bild">×</button>
       </div>`
    ).join('');
    el.innerHTML = `
      <div class="admin-item-imgs">
        ${imgs}
        <label class="admin-item-img add-btn" title="Lägg till bilder">+
          <input type="file" accept="image/*" multiple hidden data-id="${esc(item.id)}">
        </label>
      </div>
      <div class="admin-item-meta">
        <h3>${esc(item.title)}</h3>
        <div class="admin-item-url">
          <a href="/produkt/${encodeURIComponent(item.id)}" target="_blank" rel="noopener">/produkt/${esc(item.id)} ↗</a>
        </div>
        ${item.price ? `<div class="price">${esc(item.price)}</div>` : '<div class="price muted">Pris på förfrågan</div>'}
        <div class="desc-preview">${renderMD(item.description)}</div>
      </div>
      <div class="admin-item-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-edit="${esc(item.id)}">Redigera</button>
        <button type="button" class="btn btn-danger btn-sm" data-del="${esc(item.id)}">Ta bort</button>
      </div>
    `;
    itemsEl.appendChild(el);
  });

  itemsEl.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEdit(b.dataset.edit)));
  itemsEl.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => del(b.dataset.del)));
  itemsEl.querySelectorAll('.img-del').forEach(b => b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    delImg(b.dataset.id, b.dataset.img);
  }));
  itemsEl.querySelectorAll('input[type=file]').forEach(inp => inp.addEventListener('change', () => uploadImgs(inp)));
}

document.getElementById('new-btn').addEventListener('click', () => openEdit(null));

function openEdit(id) {
  editing = id ? items.find(i => i.id === id) : null;
  document.getElementById('modal-title').textContent = editing ? 'Redigera projekt' : 'Nytt projekt';
  document.getElementById('f-title').value = editing?.title || '';
  document.getElementById('f-price').value = editing?.price || '';
  document.getElementById('f-desc').value = editing?.description || '';
  updateSlugPreview();
  updatePreview();
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.getElementById('f-title').focus(), 50);
}

function closeModal() {
  modal.hidden = true;
  editing = null;
  document.body.style.overflow = '';
}
modal.querySelector('.modal-close').addEventListener('click', closeModal);
document.getElementById('cancel-btn').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

document.getElementById('f-desc').addEventListener('input', updatePreview);
document.getElementById('f-title').addEventListener('input', updateSlugPreview);

function updatePreview() {
  document.getElementById('md-preview').innerHTML = renderMD(document.getElementById('f-desc').value);
}

function updateSlugPreview() {
  const slugRow = document.getElementById('slug-row');
  const preview = document.getElementById('slug-preview');
  if (editing) {
    slugRow.hidden = false;
    preview.textContent = `/produkt/${editing.id}`;
  } else {
    const t = document.getElementById('f-title').value;
    const s = slugify(t);
    if (s) {
      slugRow.hidden = false;
      preview.textContent = `/produkt/${s}`;
    } else {
      slugRow.hidden = true;
    }
  }
}

document.getElementById('item-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    title: document.getElementById('f-title').value,
    price: document.getElementById('f-price').value,
    description: document.getElementById('f-desc').value
  };
  if (!body.title.trim()) return;
  const url = editing ? `/api/portfolio/${editing.id}` : '/api/portfolio';
  const method = editing ? 'PUT' : 'POST';
  try {
    const r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (r.ok) {
      closeModal();
      await load();
    } else if (r.status === 401) {
      alert('Sessionen har gått ut. Logga in igen.');
      showLogin();
    } else {
      alert('Kunde inte spara');
    }
  } catch (err) {
    alert('Något gick fel');
  }
});

async function del(id) {
  const item = items.find(i => i.id === id);
  if (!confirm(`Ta bort "${item?.title || 'projektet'}"?`)) return;
  const r = await fetch(`/api/portfolio/${id}`, { method: 'DELETE' });
  if (r.ok) await load();
  else alert('Kunde inte ta bort');
}

async function delImg(id, image) {
  if (!confirm('Ta bort bilden?')) return;
  const r = await fetch(`/api/portfolio/${id}/images`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image })
  });
  if (r.ok) await load();
}

async function uploadImgs(input) {
  const files = input.files;
  if (!files || !files.length) return;
  const fd = new FormData();
  for (const f of files) fd.append('images', f);
  try {
    const r = await fetch(`/api/portfolio/${input.dataset.id}/images`, { method: 'POST', body: fd });
    if (r.ok) await load();
    else {
      const err = await r.json().catch(() => ({}));
      alert('Kunde inte ladda upp: ' + (err.error || r.statusText));
    }
  } catch (err) {
    alert('Något gick fel vid uppladdning');
  }
  input.value = '';
}

checkAuth();
