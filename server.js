const express = require('express');
const multer = require('multer');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'callefix';
const JWT_SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || 'dev-secret-change-in-prod';
const IS_VERCEL = !!process.env.VERCEL;
const COOKIE_NAME = 'ws_auth';

// Local file paths (used when not on Vercel)
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
const PORTFOLIO_FILE = path.join(DATA_DIR, 'portfolio.json');

if (!IS_VERCEL) {
  [DATA_DIR, UPLOAD_DIR].forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });
  if (!fs.existsSync(PORTFOLIO_FILE)) fs.writeFileSync(PORTFOLIO_FILE, '[]');
}

// --- Storage abstraction (Neon Postgres on Vercel, JSON file locally) ---
async function ensureTable() {
  const { sql } = require('@vercel/postgres');
  await sql`CREATE TABLE IF NOT EXISTS portfolio_store (id INT PRIMARY KEY, data TEXT NOT NULL DEFAULT '[]')`;
}

async function readPortfolio() {
  if (IS_VERCEL) {
    await ensureTable();
    const { sql } = require('@vercel/postgres');
    const { rows } = await sql`SELECT data FROM portfolio_store WHERE id = 1`;
    return rows[0] ? JSON.parse(rows[0].data) : [];
  }
  if (!fs.existsSync(PORTFOLIO_FILE)) return [];
  return JSON.parse(fs.readFileSync(PORTFOLIO_FILE, 'utf8'));
}

async function writePortfolio(data) {
  if (IS_VERCEL) {
    await ensureTable();
    const { sql } = require('@vercel/postgres');
    const json = JSON.stringify(data);
    await sql`INSERT INTO portfolio_store (id, data) VALUES (1, ${json}) ON CONFLICT (id) DO UPDATE SET data = ${json}`;
  } else {
    fs.writeFileSync(PORTFOLIO_FILE, JSON.stringify(data, null, 2));
  }
}

async function uploadImage(file) {
  if (IS_VERCEL) {
    const { put } = require('@vercel/blob');
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    const filename = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext;
    const blob = await put(filename, file.buffer, {
      access: 'public',
      contentType: file.mimetype
    });
    return blob.url;
  }
  return '/uploads/' + file.filename;
}

async function deleteImage(imageUrl) {
  if (IS_VERCEL) {
    const { del } = require('@vercel/blob');
    try { await del(imageUrl); } catch (e) {}
  } else {
    const p = path.join(UPLOAD_DIR, path.basename(imageUrl));
    if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch (e) {} }
  }
}

// --- Multer (memory on Vercel, disk locally) ---
const diskStorage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '.jpg').toLowerCase();
    cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 8) + ext);
  }
});
const upload = multer({
  storage: IS_VERCEL ? multer.memoryStorage() : diskStorage,
  limits: { fileSize: 4 * 1024 * 1024 }, // 4MB — Vercel free tier request limit
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|jpg)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Endast bilder tillåtna'));
  }
});

// --- Middleware ---
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// --- Slug helper ---
function slugify(s) {
  return String(s || '').toLowerCase()
    .replace(/å|ä/g, 'a').replace(/ö/g, 'o')
    .replace(/[^a-z0-9\s-]/g, '').trim()
    .replace(/\s+/g, '-').replace(/-+/g, '-');
}
function uniqueSlug(base, items) {
  let slug = base || 'projekt'; let n = 2;
  while (items.some(i => i.id === slug)) { slug = `${base}-${n}`; n++; }
  return slug;
}

// --- Auth ---
app.post('/api/login', (req, res) => {
  const { password } = req.body || {};
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Fel lösenord' });
  const token = jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: '7d' });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_VERCEL,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/auth', (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.json({ authed: false });
  try { jwt.verify(token, JWT_SECRET); res.json({ authed: true }); }
  catch (e) { res.json({ authed: false }); }
});

const requireAuth = (req, res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Inte inloggad' });
  try { jwt.verify(token, JWT_SECRET); next(); }
  catch (e) { res.status(401).json({ error: 'Session utgången' }); }
};

// --- Public API ---
app.get('/api/portfolio', async (req, res) => {
  res.json(await readPortfolio());
});

app.get('/api/portfolio/:id', async (req, res) => {
  const items = await readPortfolio();
  const item = items.find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Hittades inte' });
  res.json(item);
});

// --- Admin API ---
app.post('/api/portfolio', requireAuth, async (req, res) => {
  const items = await readPortfolio();
  const { title, price, description } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Titel krävs' });
  const item = { id: uniqueSlug(slugify(title), items), title: title.trim(), price: (price || '').trim(), description: description || '', images: [] };
  items.push(item);
  await writePortfolio(items);
  res.json(item);
});

app.put('/api/portfolio/:id', requireAuth, async (req, res) => {
  const items = await readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  const { title, price, description } = req.body;
  items[idx] = { ...items[idx], title: (title ?? items[idx].title).trim(), price: (price ?? items[idx].price).trim(), description: description ?? items[idx].description };
  await writePortfolio(items);
  res.json(items[idx]);
});

app.delete('/api/portfolio/:id', requireAuth, async (req, res) => {
  const items = await readPortfolio();
  const item = items.find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Hittades inte' });
  await Promise.all((item.images || []).map(img => deleteImage(img)));
  await writePortfolio(items.filter(i => i.id !== req.params.id));
  res.json({ ok: true });
});

app.post('/api/portfolio/:id/images', requireAuth, upload.array('images', 10), async (req, res) => {
  const items = await readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  const newImages = await Promise.all((req.files || []).map(f => uploadImage(f)));
  items[idx].images = [...(items[idx].images || []), ...newImages];
  await writePortfolio(items);
  res.json(items[idx]);
});

app.delete('/api/portfolio/:id/images', requireAuth, async (req, res) => {
  const { image } = req.body;
  const items = await readPortfolio();
  const idx = items.findIndex(i => i.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'Hittades inte' });
  items[idx].images = (items[idx].images || []).filter(i => i !== image);
  await deleteImage(image);
  await writePortfolio(items);
  res.json(items[idx]);
});

app.post('/api/portfolio/reorder', requireAuth, async (req, res) => {
  const { order } = req.body;
  if (!Array.isArray(order)) return res.status(400).json({ error: 'Ogiltig ordning' });
  const items = await readPortfolio();
  const map = new Map(items.map(i => [i.id, i]));
  const reordered = order.map(id => map.get(id)).filter(Boolean);
  items.forEach(i => { if (!order.includes(i.id)) reordered.push(i); });
  await writePortfolio(reordered);
  res.json(reordered);
});

// --- Page routes (local dev) ---
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/kontakt', (req, res) => res.sendFile(path.join(__dirname, 'public', 'kontakt.html')));
app.get('/produkt/:slug', (req, res) => res.sendFile(path.join(__dirname, 'public', 'product.html')));

app.use((err, req, res, next) => {
  if (err?.message) return res.status(400).json({ error: err.message });
  res.status(500).json({ error: 'Serverfel' });
});

// Start locally, export for Vercel
if (!IS_VERCEL && require.main === module) {
  app.listen(PORT, () => console.log(`Wallerstedt Snickeri körs på http://localhost:${PORT}`));
}

module.exports = app;
