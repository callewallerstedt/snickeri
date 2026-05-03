const container = document.getElementById('product-container');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

if (window.marked) marked.setOptions({ breaks: true, gfm: true });

function renderMD(md) {
  if (!md) return '';
  const html = window.marked ? marked.parse(md) : md;
  return window.DOMPurify ? DOMPurify.sanitize(html) : html;
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function getSlug() {
  const parts = window.location.pathname.split('/').filter(Boolean);
  return decodeURIComponent(parts[parts.length - 1] || '');
}

function openLightbox(src) {
  if (!lightbox) return;
  lightboxImg.src = src;
  lightbox.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeLightbox() {
  lightbox.hidden = true;
  lightboxImg.src = '';
  document.body.style.overflow = '';
}
if (lightbox) {
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox || e.target.classList.contains('lightbox-close')) closeLightbox();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !lightbox.hidden) closeLightbox(); });
}

function buildMailLink(item) {
  const subject = encodeURIComponent(`Förfrågan: ${item.title}`);
  const body = encodeURIComponent(`Hej Calle,\n\nJag är intresserad av "${item.title}".\n\n`);
  return `mailto:contact.wallerstedt@gmail.com?subject=${subject}&body=${body}`;
}

function buildSmsLink(item) {
  const body = encodeURIComponent(`Hej Calle! Jag är intresserad av "${item.title}". `);
  return `sms:+46734400798?body=${body}`;
}

function renderProduct(item) {
  document.title = `${item.title} – Wallerstedt Snickeri`;

  const hasImages = item.images && item.images.length > 0;
  const mainImg = hasImages ? item.images[0] : '';

  container.innerHTML = `
    <a href="/#portfolio" class="product-back">← Tillbaka till portfolio</a>
    <div class="product-layout">
      <div class="gallery">
        <div class="gallery-main${hasImages ? '' : ' placeholder'}" id="gallery-main"
             ${hasImages ? `style="background-image:url('${mainImg}');"` : ''}>
          ${hasImages ? '' : 'Bild kommer snart'}
        </div>
        ${hasImages && item.images.length > 1 ? `
          <div class="gallery-thumbs">
            ${item.images.map((src, i) => `
              <div class="gallery-thumb${i === 0 ? ' active' : ''}"
                   data-src="${esc(src)}"
                   style="background-image:url('${src}');"></div>
            `).join('')}
          </div>
        ` : ''}
      </div>
      <aside class="product-info">
        <h1>${esc(item.title)}</h1>
        ${item.price
          ? `<div class="product-price">${esc(item.price)}</div>`
          : `<div class="product-price empty">Pris på förfrågan</div>`}
        <div class="product-desc">${renderMD(item.description)}</div>
        <div class="product-cta">
          <a href="${buildSmsLink(item)}" class="btn btn-primary">Skicka SMS</a>
          <a href="${buildMailLink(item)}" class="btn btn-ghost">Mejla istället</a>
        </div>
        <p class="product-cta-note">SMS är att föredra – då hör jag av mig med detaljer så snart jag har möjlighet.</p>
      </aside>
    </div>
  `;

  const main = document.getElementById('gallery-main');
  if (hasImages && main) {
    main.dataset.current = mainImg;
    main.addEventListener('click', () => openLightbox(main.dataset.current));
  }

  document.querySelectorAll('.gallery-thumb').forEach(t => {
    t.addEventListener('click', () => {
      const src = t.dataset.src;
      main.style.backgroundImage = `url('${src}')`;
      main.dataset.current = src;
      document.querySelectorAll('.gallery-thumb').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
    });
  });
}

async function load() {
  const slug = getSlug();
  if (!slug) {
    container.innerHTML = '<p class="muted">Hittades inte.</p>';
    return;
  }
  try {
    const r = await fetch(`/api/portfolio/${encodeURIComponent(slug)}`);
    if (!r.ok) {
      container.innerHTML = `
        <div class="page-head" style="text-align:center; padding:60px 0;">
          <h1>Hittades inte</h1>
          <p>Det här projektet finns inte. <a href="/">Gå till startsidan</a>.</p>
        </div>
      `;
      return;
    }
    const item = await r.json();
    renderProduct(item);
  } catch (e) {
    container.innerHTML = '<p class="muted">Kunde inte läsa in projektet.</p>';
  }
}

load();
