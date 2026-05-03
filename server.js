const express = require('express');
const session = require('express-session');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'callefix';
const SESSION_SECRET = process.env.SESSION_SECRET || 'wallerstedt-snickeri-' + Math.random().toString(36).slice(2);

const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
const PORTFOLIO_FILE = path.join(DATA_DIR, 'portfolio.json');

[DATA_DIR, UPLOAD_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

if (!fs.existsSync(PORTFOLIO_FILE)) fs.writeFileSync(PORTFOLIO_FILE, '[]');

const readPortfolio = () => JSON.parse(fs.readFileSync(PORTFOLIO_FILE, 'utf8'));
const writePortfolio = (data) => fs.writeFileSync(PORTFOLIO_FILE, JSON.stringify(data, null, 2));

function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/å|ä/g, 'a').replace(/ö/g, 'o')
    .replace(/ø/g, 'o').replace(/æ/g, 'ae')
    .replace(/é|è|ê/g, 'e').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function uniqueSlug(base, items, ignoreId = null) {
  let slug = base || 'projekt';
  let n = 2;
  while (items.some(i => i.id === slug && i.id !== ignoreId)) {
    slug = `${base}-${n}`;
    n++;
  }
  return slug;
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' }
}));

app.use(express.static(path.join(__dirname, 'public')));

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const safe = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
    cb(null, safe);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif|jpg)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Endast bilder tillåtna'));
  }
});

const requireAuth = (req, res, next) => {
  if (req.session && req.session.authed) return next();
  res.status(401).json({ error: 'Inte inloggad' });
};

// --- Public API ---
app.get('/api/portfolio', (req, res) => {
  res.json(readPortfolio());
});

app.get('/api/portfolio/:id', (req, res) => {
  const item = readPortfolio().find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Hittades inte' });
  res.json(item);
});

// --- Auth ---
app.post('/api/login', (req, res) => {
  const { password } = req.body || {};
  if (password === ADMIN_PASSWORD) {
    req.session.authed = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Fel lösenord' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/auth', (req, res) => {
  res.json({ authed: !!(req.session && req.session.authed) });
});

// --- Admin API ---
app.post('/api/portfolio', requireAuth, (req, res) => {
  const items = readPortfolio();
  const { title, price, description } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Titel krävs' });
  const id = uniqueSlug(slugify(title), items);
  const item = {
    id,
    title: title.trim(),
    price: (price || '').trim(),
    description: description || '',
    images: []
  };
  items.push(item);
  writePortfolio(items);
  res.json(item);
});

app.put('/api/portfolio/:id', requireAuth, (req, res) => {
  const items = readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  const { title, price, description } = req.body;
  items[idx] = {
    ...items[idx],
    title: (title ?? items[idx].title).trim(),
    price: (price ?? items[idx].price).trim(),
    description: description ?? items[idx].description
  };
  writePortfolio(items);
  res.json(items[idx]);
});

app.delete('/api/portfolio/:id', requireAuth, (req, res) => {
  const items = readPortfolio();
  const item = items.find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Hittades inte' });
  (item.images || []).forEach(img => {
    const p = path.join(UPLOAD_DIR, path.basename(img));
    if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch (e) {} }
  });
  writePortfolio(items.filter(i => i.id !== req.params.id));
  res.json({ ok: true });
});

app.post('/api/portfolio/:id/images', requireAuth, upload.array('images', 10), (req, res) => {
  const items = readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  const newImages = (req.files || []).map(f => '/uploads/' + f.filename);
  items[idx].images = [...(items[idx].images || []), ...newImages];
  writePortfolio(items);
  res.json(items[idx]);
});

app.delete('/api/portfolio/:id/images', requireAuth, (req, res) => {
  const { image } = req.body;
  const items = readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  items[idx].images = (items[idx].images || []).filter(i => i !== image);
  const p = path.join(UPLOAD_DIR, path.basename(image));
  if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch (e) {} }
  writePortfolio(items);
  res.json(items[idx]);
});

app.post('/api/portfolio/:id/reorder-images', requireAuth, (req, res) => {
  const { order } = req.body;
  if (!Array.isArray(order)) return res.status(400).json({ error: 'Ogiltig ordning' });
  const items = readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  const set = new Set(items[idx].images || []);
  const reordered = order.filter(x => set.has(x));
  (items[idx].images || []).forEach(x => { if (!order.includes(x)) reordered.push(x); });
  items[idx].images = reordered;
  writePortfolio(items);
  res.json(items[idx]);
});

app.post('/api/portfolio/reorder', requireAuth, (req, res) => {
  const { order } = req.body;
  if (!Array.isArray(order)) return res.status(400).json({ error: 'Ogiltig ordning' });
  const items = readPortfolio();
  const map = new Map(items.map(i => [i.id, i]));
  const reordered = order.map(id => map.get(id)).filter(Boolean);
  items.forEach(i => { if (!order.includes(i.id)) reordered.push(i); });
  writePortfolio(reordered);
  res.json(reordered);
});

// --- Page routes ---
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/kontakt', (req, res) => res.sendFile(path.join(__dirname, 'public', 'kontakt.html')));
app.get('/produkt/:slug', (req, res) => res.sendFile(path.join(__dirname, 'public', 'product.html')));

app.use((err, req, res, next) => {
  if (err && err.message) return res.status(400).json({ error: err.message });
  res.status(500).json({ error: 'Serverfel' });
});

app.listen(PORT, () => {
  console.log(`Wallerstedt Snickeri körs på http://localhost:${PORT}`);
});
