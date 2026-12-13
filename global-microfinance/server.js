'use strict';
/**
 * Global Micro-Finance — production-hardened server
 * Zero-dependency Node.js (node:http + node:sqlite), Node >= 22.5.
 * Run: `PORT=3100 node server.js` (or npm start). No npm install needed.
 *
 * PAYMENT INTEGRATION: still intentionally NOT wired (per owner instruction).
 * payment_intents + /api/payments/* record intent only, status pending_integration.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'global-microfinance.db');
const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1' || IS_PROD;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

const ADMIN_ID = process.env.ADMIN_ID || 'Adminpower2026';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@2026';
const ADMIN_NAME = process.env.ADMIN_NAME || 'Global Microfinance Admin';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@globalmicrofinance.co.ke').toLowerCase();
if (!process.env.ADMIN_PASSWORD && IS_PROD) {
  console.warn('[warn] ADMIN_PASSWORD not set in production — using the seeded default. Set a strong ADMIN_PASSWORD before launch.');
}

const SHARES_MIN = 1000;
const SHARES_MAX = 25000;
const SHARES_MULTIPLIER = 20;
const LOAN_INTEREST_RATE = 0.075;
const SHARES_INTEREST_PA = 0.255;
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const ID_DOC_MAX = 2 * 1024 * 1024; // 2MB

/* ---------------- Database ---------------- */
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE,
  login_id TEXT UNIQUE NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref_code TEXT UNIQUE NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  id_number TEXT NOT NULL,
  loan_type TEXT NOT NULL,
  shares_amount INTEGER NOT NULL CHECK (shares_amount >= 1000 AND shares_amount <= 25000),
  eligible_limit INTEGER NOT NULL,
  loan_amount INTEGER NOT NULL,
  disbursement_requirement INTEGER,
  interest_rate REAL NOT NULL DEFAULT 0.075,
  interest_amount INTEGER NOT NULL,
  total_repayable INTEGER NOT NULL,
  term_months INTEGER NOT NULL,
  monthly_repayment INTEGER NOT NULL,
  payout_method TEXT NOT NULL,
  payout_number TEXT NOT NULL,
  income_source TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','under_review','approved','declined','dormant','disbursed','repaid')),
  shares_submitted INTEGER NOT NULL DEFAULT 0,
  id_document_path TEXT,
  id_document_name TEXT,
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT,
  contact TEXT NOT NULL,
  subject TEXT,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS payment_intents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER REFERENCES applications(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL,
  provider TEXT,
  amount INTEGER,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending_integration',
  provider_ref TEXT,
  raw TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_created ON applications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`);
// Prepared statements (reused — faster, and all values bound, never interpolated)
const stmt = {
  userByLogin: db.prepare('SELECT * FROM users WHERE lower(login_id)=lower(?) OR lower(email)=lower(?)'),
  userByEmail: db.prepare('SELECT id FROM users WHERE lower(email)=lower(?)'),
  userById: db.prepare('SELECT * FROM users WHERE id=?'),
  insertUser: db.prepare('INSERT INTO users (full_name,email,login_id,phone,password_hash,role) VALUES (?,?,?,?,?,?)'),
  insertSession: db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)'),
  // expires_at stored as ISO with Z; compare in JS to avoid SQLite 'T' vs ' ' mismatch
  sessionUser: db.prepare('SELECT u.*, s.expires_at AS _exp FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash=?'),
  pruneSessions: db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')"),
  insertApplication: db.prepare(`
    INSERT INTO applications
      (ref_code,user_id,full_name,email,phone,id_number,loan_type,shares_amount,eligible_limit,loan_amount,
       interest_rate,interest_amount,total_repayable,term_months,monthly_repayment,payout_method,payout_number,
       income_source,id_document_path,id_document_name,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  appById: db.prepare('SELECT * FROM applications WHERE id=?'),
  appsByUser: db.prepare('SELECT * FROM applications WHERE user_id=? ORDER BY created_at DESC'),
  appsAll: db.prepare('SELECT * FROM applications ORDER BY created_at DESC'),
  appsByStatus: db.prepare('SELECT * FROM applications WHERE status=? ORDER BY created_at DESC'),
  updateDormant: db.prepare("UPDATE applications SET status='dormant', updated_at=datetime('now') WHERE id=? AND status='submitted'"),
  updateApplication: db.prepare("UPDATE applications SET status=?, admin_notes=?, shares_submitted=?, disbursement_requirement=?, updated_at=datetime('now') WHERE id=?"),
  insertMessage: db.prepare('INSERT INTO messages (full_name,contact,subject,message) VALUES (?,?,?,?)'),
  insertIntent: db.prepare('INSERT INTO payment_intents (application_id,user_id,purpose,provider,amount,phone,status) VALUES (?,?,?,?,?,?,?)'),
  count: (q) => db.prepare(q),
};
try { stmt.pruneSessions.run(); } catch {}

/* ---------------- Passwords, sessions, CSRF ---------------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
}
function verifyPassword(password, stored) {
  if (!stored || typeof password !== 'string') return false;
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  try {
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  } catch { return false; }
}
const DUMMY_HASH = '00'.repeat(16) + ':' + '00'.repeat(64); // timing equalisation for unknown users
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function seedAdmin() {
  if (!stmt.userByLogin.get(ADMIN_ID, ADMIN_ID)) {
    stmt.insertUser.run(ADMIN_NAME, ADMIN_EMAIL, ADMIN_ID, '+254750318533', hashPassword(ADMIN_PASSWORD), 'admin');
    console.log('[seed] Admin user created:', ADMIN_ID);
  }
}
seedAdmin();

function sessionCookie(token, maxAgeSec) {
  return `gm_session=${token}; HttpOnly; Path=/; Max-Age=${maxAgeSec}; SameSite=Lax${COOKIE_SECURE ? '; Secure' : ''}`;
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  stmt.insertSession.run(sha256(token), userId, expires);
  return { token, csrf: sha256(token + ':csrf|' + userId) };
}
function parseCookies(str) {
  const out = {};
  for (const part of String(str || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {}
    }
  }
  return out;
}
function sessionUser(req) {
  const token = parseCookies(req.headers.cookie).gm_session;
  if (!token || token.length < 32 || token.length > 200) return null;
  const row = stmt.sessionUser.get(sha256(token));
  if (!row) return null;
  if (new Date(row._exp).getTime() <= Date.now()) return null;
  row._csrf = sha256(token + ':csrf|' + row.id);
  return row;
}
const publicUser = (u) => u && ({ id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, login_id: u.login_id, role: u.role, created_at: u.created_at, csrf_token: u._csrf || null });
function csrfValid(req, user) {
  if (!user) return false;
  const h = req.headers['x-csrf-token'];
  return typeof h === 'string' && h.length === 64 && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(String(user._csrf || '')));
}

/* ---------------- Rate limiting (in-memory, token bucket per IP+route) ---------------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start >= windowMs) { b = { start: now, count: 0 }; buckets.set(key, b); }
  b.count++;
  return b.count <= max;
}
setInterval(() => { // prune stale buckets so memory can't grow unbounded
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.start > 15 * 60 * 1000) buckets.delete(k);
}, 5 * 60 * 1000).unref();
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

/* ---------------- HTTP helpers ---------------- */
function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // Scripts are strict ('self' only — no inline/eval). Inline *style attributes* used by
  // templates get their own directive so <style> elements stay blocked.
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  if (COOKIE_SECURE) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
function sendJson(res, status, obj) {
  if (res.writableEnded) return;
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}
function apiError(res, status, message, extra = {}) { sendJson(res, status, { ok: false, error: message, ...extra }); }
function readBody(req, limitBytes = 3 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0; let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limitBytes) { done = true; reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return; done = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error('Invalid JSON body'), { status: 400 })); }
    });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}
const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const cleanPhone = (v) => clean(v, 40).replace(/[^\d+\s\-()]/g, '').slice(0, 40);

function computeLoan(shares, principal, termMonths) {
  const eligible = shares * SHARES_MULTIPLIER;
  const interest = Math.round(principal * LOAN_INTEREST_RATE);
  const total = principal + interest;
  return { eligible_limit: eligible, loan_amount: principal, interest_amount: interest, total_repayable: total, monthly_repayment: termMonths > 0 ? Math.ceil(total / termMonths) : total };
}
function applyDormancy(row) {
  if (row && row.status === 'submitted' && !row.shares_submitted) {
    const created = new Date(String(row.created_at).replace(' ', 'T') + 'Z');
    if (!isNaN(created) && Date.now() - created.getTime() > 30 * 60 * 1000) {
      stmt.updateDormant.run(row.id);
      row.status = 'dormant';
    }
  }
  return row;
}
const withDormancy = (rows) => rows.map(applyDormancy);

/* Upload magic-byte sniffing — never trust the declared MIME type */
function sniffUpload(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', type: 'image/jpeg' };
  if (buf.length >= 8 && buf.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return { ext: '.png', type: 'image/png' };
  if (buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-') return { ext: '.pdf', type: 'application/pdf' };
  return null;
}

/* ---------------- Loan products ---------------- */
const LOAN_PRODUCTS = [
  { slug: 'personal', name: 'Personal Loan', image: '/assets/family.webp', imageJpg: '/assets/family.jpg', desc: 'Get from KSh 500 to KSh 250,000 for your personal needs — school fees, medical bills or emergencies.', min: 500, max: 250000, maxMonths: 36 },
  { slug: 'business', name: 'Business Loan', image: '/assets/shop.webp', imageJpg: '/assets/shop.jpg', desc: 'Boost your business with working capital from KSh 500 to KSh 522,980.', min: 500, max: 522980, maxMonths: 36 },
  { slug: 'agri', name: 'Agri Loan', image: '/assets/farm.webp', imageJpg: '/assets/farm.jpg', desc: 'Loans for farmers — fund seeds, fertiliser, irrigation and tools to grow your yield.', min: 1000, max: 400000, maxMonths: 24 },
  { slug: 'civil-servant', name: 'Civil Servant Loan', image: '/assets/team.webp', imageJpg: '/assets/team.jpg', desc: 'Payroll-backed lending for government employees with easy monthly deductions.', min: 1000, max: 300000, maxMonths: 36 },
  { slug: 'salary-advance', name: 'Salary Advance', image: '/assets/shop.webp', imageJpg: '/assets/shop.jpg', desc: 'Bridge the gap before payday with a short-term advance on your salary.', min: 300, max: 20000, maxMonths: 3 },
  { slug: 'asset-finance', name: 'Asset Financing', image: '/assets/team.webp', imageJpg: '/assets/team.jpg', desc: 'Finance vehicles, machinery and equipment with the asset as security.', min: 5000, max: 522980, maxMonths: 36 },
  { slug: 'invoice', name: 'Invoice Discounting', image: '/assets/market.webp', imageJpg: '/assets/market.jpg', desc: 'Unlock cash tied up in unpaid invoices from creditworthy buyers.', min: 5000, max: 522980, maxMonths: 6 },
  { slug: 'bill-credit', name: 'Bill Credit', image: '/assets/mobile-money.webp', imageJpg: '/assets/mobile-money.jpg', desc: 'Airtime, data, pay TV, electricity and water on credit — pay later.', min: 50, max: 5000, maxMonths: 1, comingSoon: true },
];
const PAYOUT_METHODS = ['M-Pesa', 'Airtel Money', 'Bank account'];
const ALLOWED_STATUSES = ['submitted', 'under_review', 'approved', 'declined', 'dormant', 'disbursed', 'repaid'];

/* ---------------- API ---------------- */
async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method;
  const ip = clientIp(req);

  if (p === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, service: 'Global Micro-Finance', time: new Date().toISOString(), payments: 'pending_integration' });
  }
  if (p === '/api/loans' && method === 'GET') {
    return sendJson(res, 200, { ok: true, products: LOAN_PRODUCTS, shares: { min: SHARES_MIN, max: SHARES_MAX, multiplier: SHARES_MULTIPLIER, interestPa: SHARES_INTEREST_PA }, loanInterestRate: LOAN_INTEREST_RATE });
  }

  /* ----- Auth (rate-limited) ----- */
  if (p === '/api/auth/signup' && method === 'POST') {
    if (!rateLimit('signup:' + ip, 10, 15 * 60 * 1000)) return apiError(res, 429, 'Too many attempts. Please try again later.');
    const b = await readBody(req, 64 * 1024);
    const fullName = clean(b.full_name, 120), email = clean(b.email, 160).toLowerCase(), phone = cleanPhone(b.phone);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!fullName || !isEmail(email) || phone.length < 9 || password.length < 8 || password.length > 128) {
      return apiError(res, 422, 'Enter your full name, a valid email, a valid phone number, and a password of 8–128 characters.');
    }
    if (stmt.userByEmail.get(email)) return apiError(res, 409, 'An account with this email already exists. Please sign in.');
    const info = stmt.insertUser.run(fullName, email, email, phone, hashPassword(password), 'user');
    const user = stmt.userById.get(info.lastInsertRowid);
    const { token, csrf } = createSession(user.id);
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000));
    return sendJson(res, 201, { ok: true, user: publicUser({ ...user, _csrf: csrf }) });
  }

  if (p === '/api/auth/signin' && method === 'POST') {
    if (!rateLimit('signin:' + ip, 10, 15 * 60 * 1000)) return apiError(res, 429, 'Too many attempts. Please try again later.');
    const b = await readBody(req, 64 * 1024);
    const identifier = clean(b.identifier || b.email || b.login_id, 160);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!identifier || !password) return apiError(res, 422, 'Enter your login ID / email and password.');
    const user = stmt.userByLogin.get(identifier, identifier);
    // Always run scrypt (against a dummy hash when unknown) so timing does not leak accounts.
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) return apiError(res, 401, 'Incorrect login ID or password.');
    const { token, csrf } = createSession(user.id);
    res.setHeader('Set-Cookie', sessionCookie(token, SESSION_TTL_MS / 1000));
    return sendJson(res, 200, { ok: true, user: publicUser({ ...user, _csrf: csrf }) });
  }

  if (p === '/api/auth/logout' && method === 'POST') {
    const user = sessionUser(req);
    if (user && !csrfValid(req, user)) return apiError(res, 403, 'Invalid security token. Please refresh and try again.');
    const token = parseCookies(req.headers.cookie).gm_session;
    if (token) stmt.deleteSession.run(sha256(token));
    res.setHeader('Set-Cookie', sessionCookie('', 0));
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/me' && method === 'GET') {
    const user = sessionUser(req);
    if (!user) return apiError(res, 401, 'Not signed in.');
    return sendJson(res, 200, { ok: true, user: publicUser(user) });
  }

  /* ----- Loan application ----- */
  if (p === '/api/applications' && method === 'POST') {
    if (!rateLimit('apply:' + ip, 5, 60 * 60 * 1000)) return apiError(res, 429, 'Too many applications from this connection. Please try again later or call customer care.');
    const b = await readBody(req, 4 * 1024 * 1024);
    const user = sessionUser(req);
    if (user && !csrfValid(req, user)) return apiError(res, 403, 'Invalid security token. Please refresh the page and try again.');
    const fullName = clean(b.full_name, 120);
    const email = clean(b.email, 160).toLowerCase();
    const phone = cleanPhone(b.phone);
    const idNumber = clean(b.id_number, 40);
    const loanType = clean(b.loan_type, 60);
    const shares = Math.round(Number(b.shares_amount));
    const principal = Math.round(Number(b.loan_amount));
    const term = Math.round(Number(b.term_months));
    const payoutMethod = PAYOUT_METHODS.includes(clean(b.payout_method, 40)) ? clean(b.payout_method, 40) : 'M-Pesa';
    const payoutNumber = cleanPhone(b.payout_number) || phone;
    const incomeSource = clean(b.income_source, 300);

    if (!fullName || phone.length < 9 || idNumber.length < 6) return apiError(res, 422, 'Enter your full name, a valid phone number and a valid National ID number.');
    if (email && !isEmail(email)) return apiError(res, 422, 'Please enter a valid email address (or leave it blank).');
    const product = LOAN_PRODUCTS.find((x) => x.slug === loanType) || LOAN_PRODUCTS.find((x) => x.name === loanType);
    if (!product) return apiError(res, 422, 'Please choose a loan type.');
    if (!Number.isFinite(shares) || shares < SHARES_MIN || shares > SHARES_MAX) {
      return apiError(res, 422, `Shares must be between KSh ${SHARES_MIN.toLocaleString()} and KSh ${SHARES_MAX.toLocaleString()} (Terms & Conditions).`);
    }
    if (!Number.isFinite(principal) || principal < product.min || principal > product.max) {
      return apiError(res, 422, `Loan amount for ${product.name} must be between KSh ${product.min.toLocaleString()} and KSh ${product.max.toLocaleString()}.`);
    }
    if (!Number.isFinite(term) || term < 1 || term > product.maxMonths) {
      return apiError(res, 422, `Repayment term for ${product.name} is 1–${product.maxMonths} months.`);
    }
    const calc = computeLoan(shares, principal, term);
    if (principal > calc.eligible_limit) {
      return apiError(res, 422, `KSh ${principal.toLocaleString()} exceeds your loan limit of KSh ${calc.eligible_limit.toLocaleString()} (20 × your KSh ${shares.toLocaleString()} shares). Increase your shares or reduce the amount.`, { eligible_limit: calc.eligible_limit });
    }
    if (b.terms_accepted !== true && b.terms_accepted !== 'true') return apiError(res, 422, 'Please read and accept the Terms & Conditions to apply.');
    if (b.age_confirmed !== true && b.age_confirmed !== 'true') return apiError(res, 422, 'Please confirm you are 18 years or older.');

    // Optional ID document: decode + magic-byte sniff (declared type is never trusted)
    let docPath = null, docName = null, docBuffer = null, docExt = null;
    if (b.id_document && typeof b.id_document === 'object' && b.id_document.data) {
      const m = String(b.id_document.data).match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) return apiError(res, 422, 'ID document upload is corrupt. Please re-attach JPG, PNG or PDF.');
      docBuffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
      if (docBuffer.length === 0 || docBuffer.length > ID_DOC_MAX) return apiError(res, 422, 'ID document must be under 2MB.');
      const sniffed = sniffUpload(docBuffer);
      if (!sniffed) return apiError(res, 422, 'ID document must be a genuine JPG, PNG or PDF file.');
      docExt = sniffed.ext;
      const rawName = clean(b.id_document.name, 120).replace(/[/\\:\*\?"<>|]/g, '').trim();
      docName = rawName || ('id-document' + docExt);
      if (!docName.toLowerCase().endsWith(docExt)) docName += docExt;
      docPath = 'uploads/' + crypto.randomBytes(16).toString('hex') + docExt;
    }

    const ref = 'GMF-' + new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    let info;
    try {
      const writeDoc = () => { if (docBuffer) fs.writeFileSync(path.join(UPLOAD_DIR, path.basename(docPath)), docBuffer, { mode: 0o600 }); };
      writeDoc();
      info = stmt.insertApplication.run(ref, user ? user.id : null, fullName, email || null, phone, idNumber, product.name, shares,
        calc.eligible_limit, calc.loan_amount, LOAN_INTEREST_RATE, calc.interest_amount, calc.total_repayable,
        term, calc.monthly_repayment, payoutMethod, payoutNumber, incomeSource || null, docPath, docName, 'submitted');
    } catch (e) {
      if (docPath) { try { fs.unlinkSync(path.join(UPLOAD_DIR, path.basename(docPath))); } catch {} }
      throw e;
    }
    const app = stmt.appById.get(info.lastInsertRowid);
    // Never echo sensitive fields (ID number, payout number) back to the caller.
    const safeApp = { ...app };
    delete safeApp.id_number; delete safeApp.payout_number; delete safeApp.id_document_path; delete safeApp.id_document_name; delete safeApp.admin_notes;
    return sendJson(res, 201, {
      ok: true, application: safeApp,
      notice: `Application ${ref} received. Per our Terms & Conditions, submit your shares (KSh ${shares.toLocaleString()}) within 30 minutes — otherwise the application remains dormant. Our customer care team will issue the shares submission procedure and your disbursement requirement on ${phone}.`,
    });
  }

  if (p === '/api/applications/mine' && method === 'GET') {
    const user = sessionUser(req);
    if (!user) return apiError(res, 401, 'Please sign in to view your applications.');
    const rows = withDormancy(stmt.appsByUser.all(user.id));
    return sendJson(res, 200, { ok: true, applications: rows });
  }

  /* ----- Support messages ----- */
  if (p === '/api/messages' && method === 'POST') {
    if (!rateLimit('msg:' + ip, 10, 60 * 60 * 1000)) return apiError(res, 429, 'Too many messages. Please try again later or call us directly.');
    const b = await readBody(req, 64 * 1024);
    const contact = clean(b.contact || b.email || b.phone, 160);
    const message = clean(b.message, 2000).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (!contact || !message) return apiError(res, 422, 'Please enter your contact details and a message.');
    stmt.insertMessage.run(clean(b.full_name, 120) || null, contact, clean(b.subject, 160) || null, message);
    return sendJson(res, 201, { ok: true, notice: 'Thank you — our customer care team will get back to you shortly.' });
  }

  /* ----- Payments: PENDING INTEGRATION (hook lands last) ----- */
  if (p === '/api/payments/status' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true, integration: 'pending',
      providersPlanned: ['M-Pesa (Safaricom Daraja)', 'Airtel Money', 'Bank transfer'],
      note: 'Online payment integration is the final step of this build. Shares and disbursement are currently issued manually by customer care.',
    });
  }
  if (p === '/api/payments/intent' && method === 'POST') {
    if (!rateLimit('payintent:' + ip, 10, 15 * 60 * 1000)) return apiError(res, 429, 'Too many requests. Please try again later.');
    const b = await readBody(req, 64 * 1024);
    const user = sessionUser(req);
    const purpose = ['shares', 'disbursement', 'repayment'].includes(clean(b.purpose, 40)) ? clean(b.purpose, 40) : 'shares';
    const amount = Number.isFinite(Number(b.amount)) && Number(b.amount) > 0 ? Math.round(Number(b.amount)) : null;
    const appId = Number.isInteger(Number(b.application_id)) && Number(b.application_id) > 0 ? Number(b.application_id) : null;
    if (appId && user && user.role !== 'admin') {
      const app = stmt.appById.get(appId);
      if (!app || app.user_id !== user.id) return apiError(res, 403, 'That application does not belong to your account.');
    }
    stmt.insertIntent.run(appId, user ? user.id : null, purpose, clean(b.provider, 40) || null, amount, cleanPhone(b.phone) || null, 'pending_integration');
    return sendJson(res, 202, { ok: true, status: 'pending_integration', notice: 'Payment integration is not live yet. Our customer care team will issue your shares submission procedure manually — reference will be confirmed on your phone / email.' });
  }

  /* ----- Admin (all routes require admin session + CSRF on writes) ----- */
  if (p.startsWith('/api/admin/')) {
    const adminUser = sessionUser(req);
    if (!adminUser || adminUser.role !== 'admin') return apiError(res, 403, 'Admin access required.');
    if (method !== 'GET' && method !== 'HEAD' && !csrfValid(req, adminUser)) {
      return apiError(res, 403, 'Invalid security token. Please refresh the page and try again.');
    }

    if (p === '/api/admin/stats' && method === 'GET') {
      const one = (q) => stmt.count(q).get().n;
      const stats = {
        applications: one('SELECT COUNT(*) n FROM applications'),
        users: one("SELECT COUNT(*) n FROM users WHERE role='user'"),
        messages: one('SELECT COUNT(*) n FROM messages'),
        pending: one("SELECT COUNT(*) n FROM applications WHERE status IN ('submitted','under_review')"),
        approved: one("SELECT COUNT(*) n FROM applications WHERE status IN ('approved','disbursed','repaid')"),
        dormant: one("SELECT COUNT(*) n FROM applications WHERE status='dormant'"),
        totalShares: one('SELECT COALESCE(SUM(shares_amount),0) n FROM applications'),
        totalApprovedValue: one("SELECT COALESCE(SUM(loan_amount),0) n FROM applications WHERE status IN ('approved','disbursed','repaid')"),
        sharesSubmitted: one('SELECT COUNT(*) n FROM applications WHERE shares_submitted=1'),
      };
      const byType = stmt.count('SELECT loan_type, COUNT(*) n, COALESCE(SUM(loan_amount),0) total FROM applications GROUP BY loan_type ORDER BY n DESC').all();
      const recent = withDormancy(stmt.appsAll.all().slice(0, 8));
      return sendJson(res, 200, { ok: true, stats, byType, recent });
    }

    if (p === '/api/admin/applications' && method === 'GET') {
      const status = url.searchParams.get('status') || '';
      const q = clean(url.searchParams.get('q') || '', 120).toLowerCase();
      let rows = status && ALLOWED_STATUSES.includes(status) ? stmt.appsByStatus.all(status) : stmt.appsAll.all();
      rows = withDormancy(rows);
      if (q) rows = rows.filter((r) => [r.ref_code, r.full_name, r.phone, r.id_number, r.email, r.loan_type].filter(Boolean).join(' ').toLowerCase().includes(q));
      return sendJson(res, 200, { ok: true, applications: rows });
    }

    if (p === '/api/admin/export.csv' && method === 'GET') {
      const rows = withDormancy(stmt.appsAll.all());
      // Strip formula-injection lead-ins (= + - @ tab) so spreadsheets can't execute cells.
      const esc = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
      const head = ['ref_code', 'created_at', 'full_name', 'phone', 'email', 'id_number', 'loan_type', 'shares_amount', 'eligible_limit', 'loan_amount', 'disbursement_requirement', 'term_months', 'monthly_repayment', 'total_repayable', 'payout_method', 'payout_number', 'shares_submitted', 'status'];
      const csv = [head.join(','), ...rows.map((r) => head.map((h) => esc(r[h])).join(','))].join('\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="global-microfinance-applications.csv"', 'Cache-Control': 'no-store' });
      return res.end(csv);
    }

    if (p === '/api/admin/messages' && method === 'GET') {
      return sendJson(res, 200, { ok: true, messages: stmt.count('SELECT * FROM messages ORDER BY created_at DESC').all() });
    }

    const appMatch = p.match(/^\/api\/admin\/applications\/(\d+)$/);
    if (appMatch && method === 'GET') {
      const row = applyDormancy(stmt.appById.get(Number(appMatch[1])));
      if (!row) return apiError(res, 404, 'Application not found.');
      return sendJson(res, 200, { ok: true, application: row });
    }
    if (appMatch && (method === 'PATCH' || method === 'PUT')) {
      const b = await readBody(req, 64 * 1024);
      const row = stmt.appById.get(Number(appMatch[1]));
      if (!row) return apiError(res, 404, 'Application not found.');
      const status = b.status && ALLOWED_STATUSES.includes(b.status) ? b.status : row.status;
      const notes = b.admin_notes !== undefined ? clean(b.admin_notes, 1000) : row.admin_notes;
      const sharesSubmitted = b.shares_submitted !== undefined ? (b.shares_submitted ? 1 : 0) : row.shares_submitted;
      let disbursement = row.disbursement_requirement;
      if (b.disbursement_requirement !== undefined) {
        if (b.disbursement_requirement === null || b.disbursement_requirement === '') disbursement = null;
        else {
          disbursement = Math.round(Number(b.disbursement_requirement));
          if (!Number.isFinite(disbursement) || disbursement < 0 || disbursement > 10000000) return apiError(res, 422, 'Disbursement requirement must be an amount between 0 and KSh 10,000,000.');
        }
      }
      stmt.updateApplication.run(status, notes, sharesSubmitted, disbursement, row.id);
      return sendJson(res, 200, { ok: true, application: stmt.appById.get(row.id) });
    }

    const docMatch = p.match(/^\/api\/admin\/applications\/(\d+)\/document$/);
    if (docMatch && method === 'GET') {
      const row = stmt.appById.get(Number(docMatch[1]));
      if (!row || !row.id_document_path) return apiError(res, 404, 'No ID document attached to this application.');
      const filePath = path.join(UPLOAD_DIR, path.basename(row.id_document_path));
      let stat;
      try { stat = fs.statSync(filePath); } catch { return apiError(res, 404, 'ID document file not found on server.'); }
      if (!stat.isFile()) return apiError(res, 404, 'ID document file not found on server.');
      const ext = path.extname(filePath).toLowerCase();
      const type = ext === '.pdf' ? 'application/pdf' : ext === '.png' ? 'image/png' : ext === '.jpg' ? 'image/jpeg' : 'application/octet-stream';
      const safeName = (row.id_document_name || 'id-document').replace(/["\r\n]/g, '');
      res.writeHead(200, { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${safeName}"`, 'Cache-Control': 'no-store', 'Content-Length': stat.size });
      return fs.createReadStream(filePath).pipe(res);
    }
    return apiError(res, 404, 'Admin route not found.');
  }

  return apiError(res, 404, 'API route not found: ' + p);
}

/* ---------------- Static files: cached, compressed (pre-compressed .gz/.br), traversal-proof ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
const COMPRESSIBLE = new Set(['.html', '.xml', '.css', '.js', '.svg', '.json', '.txt']);
const fileCache = new Map(); // path -> {buf, gz, br, size, mtimeMs, etag}
function loadFile(filePath) {
  const st = fs.statSync(filePath);
  const hit = fileCache.get(filePath);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;
  const buf = fs.readFileSync(filePath); // read once: content + hash from the same buffer
  const entry = { buf, size: st.size, mtimeMs: st.mtimeMs, etag: '"' + crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) + '"', gz: null, br: null };
  // Prefer pre-compressed siblings baked at build time (zero CPU per request);
  // the server only falls back to on-the-fly gzip when no .gz exists.
  try { entry.gz = fs.readFileSync(filePath + '.gz'); } catch {}
  try { entry.br = fs.readFileSync(filePath + '.br'); } catch {}
  if (fileCache.size > 200) fileCache.clear();
  fileCache.set(filePath, entry);
  return entry;
}
function serveFile(req, res, filePath, opts = {}) {
  let entry;
  try { entry = loadFile(filePath); } catch { return false; }
  const ext = path.extname(filePath).toLowerCase();
  const isHTML = ext === '.html';
  const cache = opts.noStore || isHTML ? 'no-cache' : 'public, max-age=86400';
  const inm = req.headers['if-none-match'];
  if (inm && inm === entry.etag) {
    res.writeHead(304, { ETag: entry.etag, 'Cache-Control': cache });
    res.end();
    return true;
  }
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', ETag: entry.etag, 'Cache-Control': cache, 'Last-Modified': new Date(entry.mtimeMs).toUTCString() };
  const ae = String(req.headers['accept-encoding'] || '');
  let body = entry.buf;
  if (req.method === 'GET' && COMPRESSIBLE.has(ext) && entry.buf.length > 1024) {
    if (/\bbr\b/i.test(ae) && entry.br) { body = entry.br; headers['Content-Encoding'] = 'br'; headers['Vary'] = 'Accept-Encoding'; }
    else if (/\bgzip\b/i.test(ae)) {
      if (entry.gz) { body = entry.gz; headers['Content-Encoding'] = 'gzip'; headers['Vary'] = 'Accept-Encoding'; }
      else { try { body = zlib.gzipSync(entry.buf, { level: 6 }); headers['Content-Encoding'] = 'gzip'; headers['Vary'] = 'Accept-Encoding'; } catch { body = entry.buf; } }
    }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(opts.status || 200, headers);
  if (req.method === 'HEAD') res.end();
  else res.end(body);
  return true;
}

const PUBLIC_ROUTES = new Set(['/', '/loans', '/loans/personal', '/loans/business', '/loans/agri', '/loans/civil-servant', '/loans/salary-advance', '/loans/asset-finance', '/loans/invoice', '/loans/bill-credit', '/apply', '/payments', '/investments', '/about', '/terms', '/privacy', '/auth', '/dashboard', '/admin']);
function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { rel = url.pathname; }
  if (rel === '/') rel = '/index.html';
  // Resolve safely inside PUBLIC: rejects ../, absolute paths, backslash tricks.
  const cleaned = path.normalize('.' + rel.replace(/\\/g, '/'));
  const filePath = path.resolve(PUBLIC, '.' + path.sep + cleaned.replace(/^\.\//, ''));
  const inside = filePath === PUBLIC || filePath.startsWith(PUBLIC + path.sep);
  // Never serve compressed sidecars or the DB/uploads directly.
  const blocked = /\.gz$|\.br$/.test(filePath) || filePath.startsWith(DATA_DIR);
  if (inside && !blocked) {
    try {
      const st = fs.statSync(filePath);
      if (st.isFile()) { serveFile(req, res, filePath); return; }
    } catch {}
  }
  // Asset-looking paths: real 404 with the branded page.
  if (/\.(js|css|jpg|jpeg|png|svg|ico|json|txt|xml|woff2?|webp|map)$/i.test(rel)) {
    const nf = path.join(PUBLIC, '404.html');
    if (!serveFile(req, res, nf, { noStore: true, status: 404 })) { res.writeHead(404); res.end('Not found'); }
    return;
  }
  // Unknown app routes: SPA 404 page (noindex), known routes serve the shell.
  const route = rel === '/index.html' ? '/' : rel;
  const indexPath = path.join(PUBLIC, 'index.html');
  const known = PUBLIC_ROUTES.has(route) || /^\/admin\/applications\/\d+$/.test(route);
  if (!known) {
    const nf = path.join(PUBLIC, '404.html');
    if (serveFile(req, res, nf, { noStore: true, status: 404 })) return;
  }
  if (!serveFile(req, res, indexPath, { noStore: true })) {
    res.writeHead(500); res.end('Server error');
  }
}

/* ---------------- Server ---------------- */
const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); }
  catch { res.writeHead(400); return res.end('Bad request'); }
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Method Not Allowed'); }
  } catch (err) {
    // Client errors (400/413/422...) are expected noise — log one line, no stack.
    // Only true 5xx failures get a full stack trace.
    if (err && err.status) console.warn('[client]', err.status, err.message, '|', req.method, url.pathname);
    else console.error('[error]', err && err.stack ? err.stack : err);
    if (!res.headersSent) sendJson(res, err.status || 500, { ok: false, error: err.status ? err.message : 'Server error. Please try again.' });
    else if (!res.writableEnded) res.end();
  }
});
server.headersTimeout = 15000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 5000;
server.maxConnections = 512;
server.on('clientError', (err, socket) => { try { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); } catch {} });

server.listen(PORT, HOST, () => {
  console.log(`\n  Global Micro-Finance running at http://${HOST}:${PORT} (port ${PORT})`);
  console.log(`  Database: ${DB_PATH}`);
  console.log(`  Admin login ID: ${ADMIN_ID}`);
  console.log('  Payments: pending integration (records intent only)\n');
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
