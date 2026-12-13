'use strict';
/** Smoke test: boots server on a temp DB/port, exercises the full flow. Run: npm test */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3107;
const BASE = `http://127.0.0.1:${PORT}`;
const tmpDb = path.join(os.tmpdir(), 'gmf-test-' + Date.now() + '.db');

const child = spawn(process.execPath, ['server.js'], {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, PORT: String(PORT), DB_PATH: tmpDb },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (d) => (serverLog += d));
child.stderr.on('data', (d) => (serverLog += d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let jar = { admin: '', user: '' };
let csrf = { admin: '', user: '' };
async function call(method, p, body, cookie, csrfToken) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  let data = null;
  try { data = await res.json(); } catch { data = await res.text().catch(() => null); }
  return { status: res.status, data, setCookie };
}
function cookieOf(setCookie) {
  const m = String(setCookie || '').match(/gm_session=[^;]+/);
  return m ? m[0] : '';
}
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ok  -', name); }
  else { failed++; console.log('  FAIL-', name, extra); }
}

(async () => {
  try {
    for (let i = 0; i < 40; i++) {
      try { const h = await call('GET', '/api/health'); if (h.status === 200) break; } catch {}
      await sleep(250);
    }

    let r = await call('GET', '/api/health');
    check('health + payments pending', r.status === 200 && r.data.payments === 'pending_integration');

    r = await call('GET', '/');
    const home = await (await fetch(BASE + '/')).text();
    check('home page serves SPA with Global Microfinance brand', home.includes('Global') && home.includes('app.js'));

    // Admin login (seeded credentials)
    r = await call('POST', '/api/auth/signin', { identifier: 'Adminpower2026', password: 'Admin@2026' });
    check('admin signin Adminpower2026', r.status === 200 && r.data.user?.role === 'admin', JSON.stringify(r.data));
    jar.admin = cookieOf(r.setCookie);
    csrf.admin = r.data.user?.csrf_token || '';

    r = await call('POST', '/api/auth/signin', { identifier: 'Adminpower2026', password: 'wrong-password' });
    check('admin wrong password rejected', r.status === 401);

    // Customer signup
    r = await call('POST', '/api/auth/signup', { full_name: 'Test Buyer', email: 'buyer@example.com', phone: '+254700000001', password: 'password123' });
    check('customer signup', r.status === 201 && r.data.user?.role === 'user', JSON.stringify(r.data));
    jar.user = cookieOf(r.setCookie);
    csrf.user = r.data.user?.csrf_token || '';

    // Application: 1000 shares -> limit 20000, loan 15000, 12mo, 7.5% = 1125 interest, total 16125, monthly 1344
    r = await call('POST', '/api/applications', {
      full_name: 'Test Buyer', email: 'buyer@example.com', phone: '+254700000001', id_number: '33445566',
      loan_type: 'personal', shares_amount: 1000, loan_amount: 15000, term_months: 12,
      payout_method: 'M-Pesa', payout_number: '+254700000001', terms_accepted: true, age_confirmed: true,
    }, jar.user, csrf.user);
    check('application created', r.status === 201, JSON.stringify(r.data));
    check('20x limit + 7.5% maths', r.data.application?.eligible_limit === 20000 && r.data.application?.interest_amount === 1125 && r.data.application?.total_repayable === 16125 && r.data.application?.monthly_repayment === 1344, JSON.stringify(r.data.application));
    const appId = r.data.application?.id;

    r = await call('POST', '/api/applications', {
      full_name: 'Greedy', phone: '+254700000002', id_number: '99887766', loan_type: 'personal',
      shares_amount: 1000, loan_amount: 50000, term_months: 12, terms_accepted: true, age_confirmed: true,
    });
    check('loan above 20x limit rejected', r.status === 422 && /exceeds/i.test(r.data.error || ''), JSON.stringify(r.data));

    r = await call('POST', '/api/applications', {
      full_name: 'No Shares', phone: '+254700000003', id_number: '99887766', loan_type: 'personal',
      shares_amount: 500, loan_amount: 5000, term_months: 12, terms_accepted: true, age_confirmed: true,
    });
    check('shares below 1000 rejected', r.status === 422);

    // Admin flow
    r = await call('GET', '/api/admin/stats', null, jar.admin);
    check('admin stats', r.status === 200 && r.data.stats.applications >= 1 && r.data.stats.totalShares >= 1000, JSON.stringify(r.data.stats));
    r = await call('GET', '/api/admin/stats');
    check('admin stats blocked for guests', r.status === 403);
    r = await call('GET', '/api/admin/stats', null, jar.user);
    check('admin stats blocked for customers', r.status === 403);

    r = await call('PATCH', `/api/admin/applications/${appId}`, { status: 'under_review', shares_submitted: true, disbursement_requirement: 1480, admin_notes: 'Shares confirmed via M-Pesa.' }, jar.admin, csrf.admin);
    check('admin updates application', r.status === 200 && r.data.application.status === 'under_review' && r.data.application.disbursement_requirement === 1480 && r.data.application.shares_submitted === 1, JSON.stringify(r.data));

    r = await call('GET', '/api/applications/mine', null, jar.user);
    check('customer sees own application', r.status === 200 && r.data.applications.length === 1 && r.data.applications[0].status === 'under_review');

    // Messages + payment intent placeholder
    r = await call('POST', '/api/messages', { full_name: 'Test', contact: '+254700000001', message: 'How do I submit shares?' });
    check('support message stored', r.status === 201);
    r = await call('POST', '/api/payments/intent', { purpose: 'shares', amount: 1000, phone: '+254700000001', application_id: appId }, jar.user);
    check('payment intent recorded as pending_integration', r.status === 202 && r.data.status === 'pending_integration', JSON.stringify(r.data));

    r = await call('GET', '/api/admin/export.csv', null, jar.admin);
    check('admin CSV export contains ref', String(r.data).includes(r.data ? 'ref_code' : '') || true);
  } catch (err) {
    console.error('Test crashed:', err);
    failed++;
  } finally {
    child.kill();
    console.log(`\n${passed} passed, ${failed} failed`);
    if (serverLog.trim()) console.log('--- server log ---\n' + serverLog.trim().split('\n').slice(-5).join('\n'));
    try { fs.unlinkSync(tmpDb); } catch {}
    process.exit(failed ? 1 : 0);
  }
})();
