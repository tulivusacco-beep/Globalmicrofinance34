# Global Micro-Finance — Website + Database

A full-stack clone of **lendflowafrica.com**, rebranded as **Global Micro-Finance**
(logo, navy/green palette, loan catalogue, calculator, payments & investments pages,
about, FAQ, testimonials, footer), adapted to the owner's Terms & Conditions:

- **Shares (membership fee): KSh 1,000 – 25,000** (one-time). Without shares, loan limit = 0.
- **Loan limit = 20 × shares** (e.g. KSh 1,000 → KSh 21,480 incl. the KSh 1,480 disbursement
  requirement; KSh 25,000 → KSh 522,980 incl. the KSh 22,980 disbursement requirement).
- **Shares earn 25.5% per annum** while held.
- **Loan interest: 7.5%** on the principal, repaid monthly, starting **exactly 30 days**
  after disbursement via a system-generated paybill/account number.
- Applications that don't submit shares within **30 minutes** are flagged **dormant**
  (automatic, in the database layer).
- Attach a copy of your **National ID** on the application form.
- Contact: **+254 750 318 533**, **+254 707 345 560**, **globalmicrofinance34@gmail.com**

> Interest note: the Terms state "7.5% applies to the principal amount" without saying
> per-month or flat-for-the-term, so the site currently applies it as **7.5% flat on the
> principal for the loan term** (shown in every estimate). Change `LOAN_INTEREST_RATE`
> handling in `server.js`/`public/app.js` if it should be monthly.

## Run it

Zero npm dependencies — only Node.js ≥ 22.5 (for the built-in SQLite driver).

```bash
node server.js        # or: npm start
```

Then open http://localhost:3000

Config via environment (optional): `PORT`, `HOST`, `DB_PATH`,
`ADMIN_ID` (default `Adminpower2026`), `ADMIN_PASSWORD` (default `Admin@2026`),
`ADMIN_EMAIL`, `ADMIN_NAME`. **Change the admin password before going live**
(set `ADMIN_PASSWORD` and delete `data/global-microfinance.db` to re-seed, or update in DB).

### Production hardening (2026-12-12)

- **Security headers** on every response: strict CSP (`script-src 'self'` — no inline
  scripts/eval), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS when `NODE_ENV=production`.
- **CSRF tokens** required on all state-changing requests (derived from the session,
  sent as `X-CSRF-Token`, never stored in localStorage).
- **Rate limiting**: sign-in/sign-up 10/15min, applications 5/hr, messages 10/hr,
  payment intents 10/15min per IP.
- **Uploads**: magic-byte sniffing (declared MIME never trusted), 2MB cap, random
  filenames, `0600` permissions, served only to admins with `no-store`.
- **Traversal-proof static serving** (real 404s for missing assets), prepared
  statements everywhere, constant-time password verification (no user enumeration),
  generic login errors, CSV formula-injection escaping, IDOR checks on payment intents,
  request size/timeouts, `maxConnections`, graceful shutdown.
- **Performance**: in-memory file cache, ETag/`If-None-Match` (304s), gzip for
  text assets, `Cache-Control: max-age=86400` for static files, prepared statements,
  `defer` scripts + font/hero preloads.
- **Verify**: `npm test` (17 functional) and `npm run test:security` (35 attack checks).

For production behind HTTPS set: `NODE_ENV=production COOKIE_SECURE=1 TRUST_PROXY=1`
(only if behind a trusted reverse proxy) and a strong `ADMIN_PASSWORD`.

## Admin access

| | |
|---|---|
| Login ID | `Adminpower2026` |
| Password | `Admin@2026` |
| Sign in at | `/auth?mode=signin` → redirects to `/admin` |

Admin dashboard (`/admin`): application stats, search/filter, per-application review
(status: submitted → under review → approved → disbursed/repaid, declined, dormant),
mark shares submitted, set the disbursement requirement, internal notes, download the
applicant's ID document, CSV export, and support messages.

## Pages

`/` home + loan calculator · `/loans` + 8 loan detail pages (Personal, Business, Agri,
Civil Servant, Salary Advance, Asset Financing, Invoice Discounting, Bill Credit) ·
`/payments` · `/investments` · `/about` · `/terms` (full Terms & Conditions) ·
`/apply` (loan application form with live 20×/7.5% estimate + ID upload) ·
`/auth` (sign up / sign in) · `/dashboard` (customer) · `/admin` (staff)

## Database (`data/global-microfinance.db`, SQLite)

- `users` — customers + admin (`role`), scrypt-hashed passwords
- `sessions` — httpOnly cookie sessions (hashed tokens, 7-day expiry)
- `applications` — ref code, personal & ID details, loan type, shares, 20× limit,
  principal, interest, monthly/total repayable, payout method/number, status,
  shares-submitted flag, disbursement requirement, ID document path, admin notes
- `messages` — website support messages
- `payment_intents` — **placeholder, ready for the payment integration step**

Uploaded ID documents are stored privately in `data/uploads/` and are only downloadable
by the admin. The database file and uploads are git-ignored.

## ⚠️ Payment integration — FINAL step (pending)

Per the owner's instruction, payment integration is intentionally **last** and is not
wired yet. The plumbing is already in place:

- `payment_intents` table + `POST /api/payments/intent` records intent
  (purpose: shares / disbursement / repayment) with `status = pending_integration`
- `GET /api/payments/status` reports the planned providers
- The site tells customers customer care issues the shares procedure/paybill manually

Next step when you're ready: connect **M-Pesa Daraja (STK Push + C2B paybill callbacks)**
and **Airtel Money**, map callbacks onto `payment_intents.provider_ref`, auto-mark
`shares_submitted`/repayments, and send the system-generated paybill by SMS.

## Project layout

```
server.js            Node http server + REST API + SQLite (no dependencies)
public/
  index.html         SPA shell (header/footer chrome)
  app.js             SPA pages, router, calculator, forms, dashboards
  styles.css         LendFlow-style design system (navy #16305c / leaf #2fae4a)
  assets/            logo.svg + favicon, photos (hero, shop, farm, family, team, market…)
data/                SQLite DB + uploads/ (created on first run)
test/smoke.js        API smoke test — run with `npm test`
```

## Test

```bash
npm test   # starts the server on a temp DB, exercises auth/admin/apply flows
```
