const grid = document.getElementById('portfolio-grid');
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function renderCard(item) {
  const a = document.createElement('a');
  a.className = 'portfolio-card';
  a.href = `/produkt/${encodeURIComponent(item.id)}`;

  const hasImg = item.images && item.images.length > 0;
  const imgEl = document.createElement('div');
  imgEl.className = 'portfolio-card-img' + (hasImg ? '' : ' placeholder');
  if (hasImg) imgEl.style.backgroundImage = `url('${item.images[0]}')`;
  else imgEl.textContent = 'Bild kommer snart';
  a.appendChild(imgEl);

  const body = document.createElement('div');
  body.className = 'portfolio-card-body';
  body.innerHTML = `
    <h3 class="portfolio-card-title">${esc(item.title)}</h3>
    <div class="portfolio-card-meta">
      ${item.price ? `<span class="price">${esc(item.price)}</span>` : ''}
      <span class="more">Läs mer →</span>
    </div>
  `;
  a.appendChild(body);
  return a;
}

const notice = document.getElementById('notice');
const NOTICE_KEY = 'wallerstedt-notice-summer-2026';
if (notice) {
  let dismissed = false;
  try { dismissed = !!localStorage.getItem(NOTICE_KEY); } catch (e) {}
  if (!dismissed) {
    setTimeout(() => { notice.hidden = false; }, 1500);
  }
  notice.querySelector('.notice-close').addEventListener('click', () => {
    notice.hidden = true;
    try { localStorage.setItem(NOTICE_KEY, '1'); } catch (e) {}
  });
}

async function loadPortfolio() {
  if (!grid) return;
  try {
    const r = await fetch('/api/portfolio');
    const items = await r.json();
    grid.innerHTML = '';
    if (!items.length) {
      grid.innerHTML = '<p class="muted">Projekt kommer snart.</p>';
      return;
    }
    items.forEach(item => grid.appendChild(renderCard(item)));
  } catch (e) {
    grid.innerHTML = '<p class="muted">Kunde inte läsa in projekt.</p>';
  }
}

loadPortfolio();
