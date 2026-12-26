'use strict';

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'somon-tj-default-secret-change-in-env';
const DATABASE_URL = process.env.DATABASE_URL || '';

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ==================== SEED LISTINGS ==================== */
const SEED_LISTINGS = [
  {
    id: 'item-seed-1',
    title: 'Смартфон Pro Titan 256 ГБ',
    price: 10800,
    category: 'mobile',
    condition: 'Новый',
    city: 'Душанбе',
    dateLabel: 'Сегодня, 12:40',
    timestamp: Date.now() - 1000 * 60 * 60,
    sellerId: 'seed-1',
    sellerName: 'Рустам Каримов',
    sellerPhone: '+992 90 455 12 80',
    images: ['/assets/prod_phone.jpg'],
    description: 'Состояние: абсолютно новый, коробка и комплект.\nПамять: 256 ГБ\nЦвет: Титановый чёрный\nЭкран: OLED 120 Гц, тройная камера с оптической стабилизацией.\nВозможна проверка при встрече в центре Душанбе.'
  },
  {
    id: 'item-seed-2',
    title: 'Ультрабук Aluminium 14" 16/512 ГБ',
    price: 8400,
    category: 'computers',
    condition: 'Б/У',
    city: 'Худжанд',
    dateLabel: 'Сегодня, 10:15',
    timestamp: Date.now() - 1000 * 60 * 180,
    sellerId: 'seed-2',
    sellerName: 'Амиршох Назаров',
    sellerPhone: '+992 92 710 33 45',
    images: ['/assets/prod_laptop.jpg'],
    description: 'Тонкий и лёгкий металлический корпус.\nОперативная память: 16 ГБ\nSSD: 512 ГБ\nБатарея держит 9–10 часов активной работы.\nИспользовался бережно 6 месяцев, без царапин и сколов.'
  },
  {
    id: 'item-seed-3',
    title: 'Рожковая кофемашина из нержавеющей стали',
    price: 4950,
    category: 'tech',
    condition: 'Новый',
    city: 'Душанбе',
    dateLabel: 'Вчера, 19:20',
    timestamp: Date.now() - 1000 * 60 * 60 * 16,
    sellerId: 'seed-3',
    sellerName: 'Мадина Сафарова',
    sellerPhone: '+992 93 800 54 19',
    images: ['/assets/prod_coffee.jpg'],
    description: 'Профессиональная эспрессо-кофемашина для дома или небольшой кофейни.\nКорпус: нержавеющая сталь\nДавление: 15 бар, двойной манометр, капучинатор для плотной пенки.\nВ комплекте холдер и 2 фильтра.'
  },
  {
    id: 'item-seed-4',
    title: 'Диван скандинавский изумрудный 220 см',
    price: 6200,
    category: 'furniture',
    condition: 'Новый',
    city: 'Душанбе',
    dateLabel: 'Вчера, 15:05',
    timestamp: Date.now() - 1000 * 60 * 60 * 24,
    sellerId: 'seed-4',
    sellerName: 'Шахриёр Муродов',
    sellerPhone: '+992 91 902 77 61',
    images: ['/assets/prod_sofa.jpg'],
    description: 'Современный мягкий диван с плотной износостойкой тканью.\nШирина: 220 см, глубина: 92 см\nНожки: натуральный дуб\nПодушки входят в комплект. Возможна доставка по городу.'
  },
  {
    id: 'item-seed-5',
    title: 'Складной электросамокат Matte Black',
    price: 3400,
    category: 'other',
    condition: 'Б/У',
    city: 'Бохтар',
    dateLabel: '2 дня назад',
    timestamp: Date.now() - 1000 * 60 * 60 * 48,
    sellerId: 'seed-5',
    sellerName: 'Бехруз Зоиров',
    sellerPhone: '+992 98 511 40 22',
    images: ['/assets/prod_scooter.jpg'],
    description: 'Отличный городской электросамокат в хорошем состоянии.\nЗапас хода: до 35 км\nМаксимальная скорость: 25 км/ч\nСкладной механизм, дисковый тормоз, LED-фара, оригинальная зарядка в комплекте.'
  }
];

/* ==================== STORAGE ADAPTER (PostgreSQL or JSON) ==================== */
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let pgPool = null;
let memDb = {
  users: [],
  listings: [],
  favorites: {}, // userId -> [listingId]
  chats: {}      // chatKey -> { id, listingId, itemTitle, itemImg, sellerId, sellerName, sellerPhone, buyerId, buyerName, messages: [] }
};

function ensureJsonFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      memDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (!Array.isArray(memDb.users)) memDb.users = [];
      if (!Array.isArray(memDb.listings)) memDb.listings = [];
      if (!memDb.favorites || typeof memDb.favorites !== 'object') memDb.favorites = {};
      if (!memDb.chats || typeof memDb.chats !== 'object') memDb.chats = {};
    } catch (e) {
      console.error('Failed to read db.json, resetting:', e.message);
      memDb.listings = SEED_LISTINGS.slice();
      persistJson();
    }
  } else {
    memDb.listings = SEED_LISTINGS.slice();
    persistJson();
  }
}

function persistJson() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(memDb, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

async function initStorage() {
  if (DATABASE_URL) {
    try {
      const { Pool } = require('pg');
      pgPool = new Pool({
        connectionString: DATABASE_URL,
        ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
      });
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS app_state (
          id INTEGER PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      const res = await pgPool.query('SELECT payload FROM app_state WHERE id = 1');
      if (res.rows.length > 0 && res.rows[0].payload) {
        memDb = res.rows[0].payload;
      } else {
        memDb.listings = SEED_LISTINGS.slice();
        await pgPool.query('INSERT INTO app_state (id, payload) VALUES (1, $1)', [memDb]);
      }
      console.log('Storage ready: PostgreSQL');
      return;
    } catch (err) {
      console.error('PostgreSQL init failed, falling back to JSON file:', err.message);
      pgPool = null;
    }
  }
  ensureJsonFile();
  console.log('Storage ready: JSON file (' + DB_FILE + ')');
}

let saveQueue = Promise.resolve();
function saveDb() {
  saveQueue = saveQueue.then(async () => {
    if (pgPool) {
      await pgPool.query(
        'INSERT INTO app_state (id, payload, updated_at) VALUES (1, $1, NOW()) ON CONFLICT (id) DO UPDATE SET payload = $1, updated_at = NOW()',
        [memDb]
      );
    } else {
      persistJson();
    }
  }).catch(err => console.error('Save error:', err.message));
  return saveQueue;
}

/* ==================== TOKEN AUTH ==================== */
function makeToken(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    phone: user.phone,
    iat: Date.now()
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return memDb.users.find(u => u.id === data.id) || null;
  } catch (e) {
    return null;
  }
}

function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

function requireAuth(req, res, next) {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Требуется вход в аккаунт' });
  req.user = user;
  next();
}

function sanitizeUser(u) {
  return { id: u.id, firstName: u.firstName, lastName: u.lastName, phone: u.phone };
}

function normalizePhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  const local = d.startsWith('992') ? d.slice(3, 12) : d.slice(0, 9);
  if (local.length !== 9) return null;
  return '+992 ' + local.slice(0,2) + ' ' + local.slice(2,5) + ' ' + local.slice(5,7) + ' ' + local.slice(7,9);
}

/* ==================== API ROUTES ==================== */
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    storage: pgPool ? 'postgresql' : 'json',
    listings: memDb.listings.length,
    users: memDb.users.length
  });
});

// Auth: Register
app.post('/api/auth/register', async (req, res) => {
  const firstName = String(req.body.firstName || '').trim();
  const lastName = String(req.body.lastName || '').trim();
  const phone = normalizePhone(req.body.phone);
  const pass = String(req.body.pass || '');

  if (!firstName || !lastName) {
    return res.status(400).json({ error: 'Введите имя и фамилию.' });
  }
  if (!phone) {
    return res.status(400).json({ error: 'Введите корректный 9-значный номер телефона (+992).' });
  }
  if (pass.length < 6) {
    return res.status(400).json({ error: 'Пароль должен содержать минимум 6 символов.' });
  }
  const exists = memDb.users.find(u => u.phone === phone);
  if (exists) {
    return res.status(409).json({ error: 'Этот номер уже зарегистрирован. Перейдите во вкладку «Вход».' });
  }

  const hash = await bcrypt.hash(pass, 10);
  const user = {
    id: 'u-' + crypto.randomBytes(6).toString('hex'),
    firstName,
    lastName,
    phone,
    passHash: hash,
    createdAt: Date.now()
  };
  memDb.users.push(user);
  await saveDb();

  res.status(201).json({ token: makeToken(user), user: sanitizeUser(user) });
});

// Auth: Login
app.post('/api/auth/login', async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  const pass = String(req.body.pass || '');
  if (!phone || !pass) {
    return res.status(400).json({ error: 'Заполните номер телефона и пароль.' });
  }
  const user = memDb.users.find(u => u.phone === phone);
  if (!user) {
    return res.status(401).json({ error: 'Пользователь не найден. Зарегистрируйтесь сначала.' });
  }
  const ok = await bcrypt.compare(pass, user.passHash);
  if (!ok) {
    return res.status(401).json({ error: 'Неверный пароль.' });
  }
  res.json({ token: makeToken(user), user: sanitizeUser(user) });
});

// Auth: Me
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

// Listings: Get all shared listings
app.get('/api/listings', (req, res) => {
  const user = getAuthUser(req);
  const category = String(req.query.category || 'all');
  const q = String(req.query.q || '').trim().toLowerCase();
  const sort = String(req.query.sort || 'newest');

  let list = memDb.listings.slice();
  if (category && category !== 'all') {
    list = list.filter(x => x.category === category);
  }
  if (q) {
    list = list.filter(x => {
      const hay = (x.title + ' ' + x.description + ' ' + x.city + ' ' + x.category).toLowerCase();
      return hay.includes(q);
    });
  }
  if (sort === 'cheap') list.sort((a, b) => a.price - b.price);
  else if (sort === 'expensive') list.sort((a, b) => b.price - a.price);
  else list.sort((a, b) => b.timestamp - a.timestamp);

  const enriched = list.map(x => ({
    ...x,
    isOwner: Boolean(user && x.sellerId === user.id)
  }));
  res.json({ listings: enriched });
});

// Listings: Create new shared listing (visible to all users!)
app.post('/api/listings', requireAuth, async (req, res) => {
  const title = String(req.body.title || '').trim();
  const price = Number(req.body.price);
  const category = String(req.body.category || 'other');
  const condition = req.body.condition === 'Б/У' ? 'Б/У' : 'Новый';
  const city = String(req.body.city || 'Душанбе').trim();
  const description = String(req.body.description || '').trim();
  let images = Array.isArray(req.body.images) ? req.body.images.slice(0, 8) : [];

  if (!title) return res.status(400).json({ error: 'Укажите название товара.' });
  if (!price || price <= 0) return res.status(400).json({ error: 'Укажите корректную цену.' });

  const ALLOWED_FALLBACKS = {
    mobile: '/assets/prod_phone.jpg',
    computers: '/assets/prod_laptop.jpg',
    tech: '/assets/prod_coffee.jpg',
    furniture: '/assets/prod_sofa.jpg',
    other: '/assets/prod_scooter.jpg'
  };
  images = images.filter(img => typeof img === 'string' && (img.startsWith('data:image/') || img.startsWith('/assets/')));
  if (images.length === 0) {
    images = [ALLOWED_FALLBACKS[category] || ALLOWED_FALLBACKS.other];
  }

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');

  const listing = {
    id: 'item-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex'),
    title: title.slice(0, 140),
    price: Math.round(price),
    category,
    condition,
    city: city.slice(0, 60),
    dateLabel: 'Сегодня, ' + hh + ':' + mm,
    timestamp: Date.now(),
    sellerId: req.user.id,
    sellerName: req.user.firstName + ' ' + req.user.lastName,
    sellerPhone: req.user.phone,
    images,
    description: description.slice(0, 3000) || 'Характеристики и дополнительная информация уточняются у продавца.'
  };

  memDb.listings.unshift(listing);
  await saveDb();

  res.status(201).json({ listing: { ...listing, isOwner: true } });
});

// Listings: Delete own listing
app.delete('/api/listings/:id', requireAuth, async (req, res) => {
  const id = req.params.id;
  const item = memDb.listings.find(x => x.id === id);
  if (!item) return res.status(404).json({ error: 'Объявление не найдено.' });
  if (item.sellerId !== req.user.id) {
    return res.status(403).json({ error: 'Вы можете удалять только свои объявления.' });
  }
  memDb.listings = memDb.listings.filter(x => x.id !== id);
  Object.keys(memDb.favorites).forEach(uid => {
    memDb.favorites[uid] = (memDb.favorites[uid] || []).filter(fid => fid !== id);
  });
  await saveDb();
  res.json({ ok: true });
});

// Favorites
app.get('/api/favorites', requireAuth, (req, res) => {
  res.json({ favorites: memDb.favorites[req.user.id] || [] });
});

app.post('/api/favorites/toggle', requireAuth, async (req, res) => {
  const listingId = String(req.body.listingId || '');
  if (!listingId) return res.status(400).json({ error: 'Не указан товар.' });
  const list = memDb.favorites[req.user.id] || [];
  const idx = list.indexOf(listingId);
  let added = false;
  if (idx === -1) {
    list.push(listingId);
    added = true;
  } else {
    list.splice(idx, 1);
  }
  memDb.favorites[req.user.id] = list;
  await saveDb();
  res.json({ favorites: list, added });
});

// Chats (real shared messaging between buyer and seller!)
app.get('/api/chats', requireAuth, (req, res) => {
  const uid = req.user.id;
  const threads = Object.values(memDb.chats)
    .filter(t => t.buyerId === uid || t.sellerId === uid)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map(t => ({
      id: t.id,
      listingId: t.listingId,
      itemTitle: t.itemTitle,
      itemImg: t.itemImg,
      partnerName: t.buyerId === uid ? t.sellerName : t.buyerName,
      partnerPhone: t.buyerId === uid ? t.sellerPhone : (t.buyerPhone || ''),
      messages: (t.messages || []).map(m => ({
        from: m.senderId === uid ? 'me' : 'them',
        senderName: m.senderName,
        text: m.text,
        time: m.time
      }))
    }));
  res.json({ chats: threads });
});

app.post('/api/chats/open', requireAuth, async (req, res) => {
  const listingId = String(req.body.listingId || '');
  const item = memDb.listings.find(x => x.id === listingId);
  if (!item) return res.status(404).json({ error: 'Объявление не найдено.' });

  const buyerId = req.user.id;
  const chatId = listingId + '__' + buyerId;

  if (!memDb.chats[chatId]) {
    memDb.chats[chatId] = {
      id: chatId,
      listingId: item.id,
      itemTitle: item.title,
      itemImg: (item.images && item.images[0]) || '/assets/prod_scooter.jpg',
      sellerId: item.sellerId,
      sellerName: item.sellerName,
      sellerPhone: item.sellerPhone,
      buyerId,
      buyerName: req.user.firstName + ' ' + req.user.lastName,
      buyerPhone: req.user.phone,
      updatedAt: Date.now(),
      messages: []
    };
    await saveDb();
  }
  res.json({ chatId });
});

app.post('/api/chats/:chatId/messages', requireAuth, async (req, res) => {
  const chat = memDb.chats[req.params.chatId];
  if (!chat) return res.status(404).json({ error: 'Чат не найден.' });
  if (chat.buyerId !== req.user.id && chat.sellerId !== req.user.id) {
    return res.status(403).json({ error: 'Нет доступа к этому чату.' });
  }
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Пустое сообщение.' });

  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  chat.messages.push({
    senderId: req.user.id,
    senderName: req.user.firstName,
    text: text.slice(0, 1500),
    time: timeStr
  });
  chat.updatedAt = Date.now();
  await saveDb();

  res.status(201).json({ ok: true, time: timeStr });
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

initStorage().then(() => {
  app.listen(PORT, () => {
    console.log('Somon.tj server running on port ' + PORT);
  });
});
