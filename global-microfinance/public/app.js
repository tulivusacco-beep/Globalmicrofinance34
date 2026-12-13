'use strict';
const LOANS = [
  { slug:'personal', name:'Personal Loan', image:'/assets/family.webp', imageJpg:'/assets/family.jpg', desc:'Get from KSh 500 to KSh 250,000 for your personal needs — school fees, medical bills or emergencies.', min:500, max:250000, months:36 },
  { slug:'business', name:'Business Loan', image:'/assets/shop.webp', imageJpg:'/assets/shop.jpg', desc:'Boost your business with working capital from KSh 500 to KSh 522,980.', min:500, max:522980, months:36 },
  { slug:'agri', name:'Agri Loan', image:'/assets/farm.webp', imageJpg:'/assets/farm.jpg', desc:'Loans for farmers — fund seeds, fertiliser, irrigation and tools to grow your yield.', min:1000, max:400000, months:24 },
  { slug:'civil-servant', name:'Civil Servant Loan', image:'/assets/team.webp', imageJpg:'/assets/team.jpg', desc:'Payroll-backed lending for government employees with easy monthly deductions.', min:1000, max:300000, months:36 },
  { slug:'salary-advance', name:'Salary Advance', image:'/assets/shop.webp', imageJpg:'/assets/shop.jpg', desc:'Bridge the gap before payday with a short-term advance on your salary.', min:300, max:20000, months:3 },
  { slug:'asset-finance', name:'Asset Financing', image:'/assets/team.webp', imageJpg:'/assets/team.jpg', desc:'Finance vehicles, machinery and equipment with the asset as security.', min:5000, max:522980, months:36 },
  { slug:'invoice', name:'Invoice Discounting', image:'/assets/market.webp', imageJpg:'/assets/market.jpg', desc:'Unlock cash tied up in unpaid invoices from creditworthy buyers.', min:5000, max:522980, months:6 },
  { slug:'bill-credit', name:'Bill Credit', image:'/assets/mobile-money.webp', imageJpg:'/assets/mobile-money.jpg', desc:'Airtime, data, pay TV, electricity and water on credit — pay later.', min:50, max:5000, months:1, comingSoon:true },
];
const PHONE1 = '+254750318533', PHONE2 = '+254707345560', EMAIL = 'globalmicrofinance34@gmail.com';
const kes = (n) => 'KSh ' + Math.round(Number(n) || 0).toLocaleString('en-KE');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
let currentUser = null;
let csrfToken = '';
function setCsrf(t) { csrfToken = t || ''; }
function safeNext(next, fallback) {
  if (!next) return fallback;
  if (next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next;
  return fallback;
}
function renderAlert(box, kind, msg) {
  if (!box) return;
  box.replaceChildren();
  const d = document.createElement('div');
  d.className = 'alert ' + (kind === 'success' ? 'alert-success' : kind === 'warn' ? 'alert-warn' : kind === 'info' ? 'alert-info' : 'alert-error');
  d.textContent = msg;
  box.appendChild(d);
}
const guardNext = (href) => {
  if ((href === '/dashboard' || href.startsWith('/admin')) && !currentUser) return '/auth?mode=signin&next=' + encodeURIComponent(href);
  return href;
};
async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (csrfToken && method !== 'GET' && method !== 'HEAD') headers['X-CSRF-Token'] = csrfToken;
  const res = await fetch(path, { headers, credentials: 'same-origin', ...opts });
  let data = {};
  try { data = await res.json(); } catch {}
  if (res.status === 401 && currentUser && path !== '/api/me') { currentUser = null; setCsrf(''); }
  if (!res.ok || data.ok === false) throw new Error(data.error || ('Request failed (' + res.status + ')'));
  return data;
}
function toast(msg) {
  const old = $('.toast'); if (old) old.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 4200);
}
function navigate(to) { history.pushState({}, '', to); render(); window.scrollTo({ top: 0 }); }
function fmtDate(s) { if (!s) return '—'; const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('T') ? '' : 'Z')); return isNaN(d) ? s : d.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }); }
function statusPill(s) { return `<span class="pill pill-${esc(s)}">${esc(String(s).replaceAll('_', ' '))}</span>`; }
function loanCard(l) {
  return `<article class="card card-lift loan-card">
    <picture><source srcset="${l.image}" type="image/webp"><img src="${l.imageJpg || l.image.replace('.webp', '.jpg')}" alt="${esc(l.name)} — Global Microfinance" loading="lazy" decoding="async" width="1200" height="800"></picture>
    <div class="body">
      ${l.comingSoon ? '<span class="badge-soon">Coming soon</span>' : ''}
      <h3>${esc(l.name)}</h3><p class="muted">${esc(l.desc)}</p>
      <div class="loan-meta"><span>${kes(l.min)} – ${kes(l.max)}</span><span>up to ${l.months} months</span></div>
      <a class="btn btn-primary btn-sm" href="/loans/${l.slug}">Learn more</a>
    </div></article>`;
}
function rangeFill(input) {
  if (!input) return;
  const min = Number(input.min || 0), max = Number(input.max || 100), val = Number(input.value || 0);
  input.style.setProperty('--val', (((val - min) / (max - min || 1)) * 100) + '%');
}
function updateHeader() {
  const host = $('#headerActions');
  if (!host) return;
  host.replaceChildren();
  if (currentUser) {
    const dest = currentUser.role === 'admin' ? '/admin' : '/dashboard';
    const label = currentUser.role === 'admin' ? 'Admin' : 'My dashboard';
    const wrap = document.createElement('span');
    wrap.style.cssText = 'display:inline-flex;gap:.4rem;align-items:center';
    const link = document.createElement('a');
    link.href = dest; link.className = 'btn btn-ghost btn-sm'; link.textContent = label;
    const btn = document.createElement('button');
    btn.className = 'btn btn-outline btn-sm'; btn.id = 'logoutBtn'; btn.textContent = 'Sign out';
    btn.addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
      currentUser = null; setCsrf(''); updateHeader(); toast('Signed out.'); navigate('/');
    });
    wrap.append(link, btn);
    host.append(wrap);
  } else {
    const signin = document.createElement('a');
    signin.href = '/auth?mode=signin'; signin.className = 'btn btn-ghost btn-sm'; signin.id = 'signInLink'; signin.textContent = 'Sign in';
    host.appendChild(signin);
  }
  const apply = document.createElement('a');
  apply.href = '/apply'; apply.className = 'btn btn-primary btn-sm pulse-cta'; apply.textContent = 'Apply for a loan';
  const burger = document.createElement('button');
  burger.className = 'burger'; burger.id = 'burgerBtn'; burger.setAttribute('aria-label', 'Menu');
  burger.innerHTML = '<span></span><span></span><span></span>';
  burger.addEventListener('click', () => $('#mobileNav')?.classList.toggle('open'));
  host.append(apply, burger);
}
function initChrome() {
  $('#loanDropdown').innerHTML = LOANS.map((l) => `<a href="/loans/${l.slug}">${esc(l.name)}</a>`).join('');
  const mob = $('#mobileNav');
  window.addEventListener('scroll', () => $('#siteHeader')?.classList.toggle('scrolled', window.scrollY > 8), { passive: true });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/"]');
    if (!a || a.target === '_blank') return;
    if (a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    mob?.classList.remove('open');
    navigate(guardNext(a.getAttribute('href')));
  });
}
function homePage() {
  const featured = LOANS.slice(0, 4);
  return `
  <section class="hero"><div class="container hero-grid">
    <div class="rise">
      <span class="eyebrow"><span class="dot"></span> Loan limit unlocked by your shares · 7.5% interest</span>
      <h1>Fast, affordable loans for <span class="gradient-text">every African</span></h1>
      <p class="lead">Acquire shares of KSh 1,000 – 25,000 to unlock a loan limit of <b>20× your shares</b> — up to KSh 522,980. Verify your identity once, and receive your money on M-Pesa, Airtel Money or your bank account.</p>
      <div class="hero-ctas">
        <a class="btn btn-primary pulse-cta" href="/apply">Apply for a loan →</a>
        <a class="btn btn-outline" href="/loans">Explore loan options</a>
      </div>
      <dl class="hero-stats">
        <div><dt>Min. shares</dt><dd>KSh 1,000</dd></div>
        <div><dt>Loan limit</dt><dd>20× shares</dd></div>
        <div><dt>Shares interest</dt><dd>25.5% p.a.</dd></div>
      </dl>
    </div>
    <div class="hero-visual rise">
      <picture><source srcset="/assets/hero.webp" type="image/webp"><img class="hero-img" src="/assets/hero.jpg" alt="Entrepreneur using her mobile phone to receive a Global Microfinance loan" fetchpriority="high" decoding="async" width="1600" height="1067"></picture>
      <div class="float-card">
        <div class="tiny muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.08em">Loan limit unlocked</div>
        <div class="amt">${kes(200000)}</div>
        <div class="small muted">From ${kes(10000)} shares · 7.5% interest</div>
        <div class="progress"><i style="width:86%"></i></div>
        <div class="tiny muted mt1">Repayment plan confirmed before disbursement</div>
      </div>
    </div>
  </div></section>
  <section class="container"><div class="grid3">
    <article class="card card-lift"><div class="icon-badge" aria-hidden="true">💰</div><h3>Borrow</h3><p class="muted">Access instant and flexible loans made for you and your business.</p><a class="btn btn-ghost btn-sm mt2" href="/loans">Apply now →</a></article>
    <article class="card card-lift"><div class="icon-badge" aria-hidden="true">🧾</div><h3>Pay</h3><p class="muted">Repay monthly by paybill, buy airtime, transfer money and manage every transaction.</p><a class="btn btn-ghost btn-sm mt2" href="/payments">Get started →</a></article>
    <article class="card card-lift"><div class="icon-badge" aria-hidden="true">📈</div><h3>Invest</h3><p class="muted">Your shares earn 25.5% per annum while they unlock your borrowing power.</p><a class="btn btn-ghost btn-sm mt2" href="/investments">Learn more →</a></article>
  </div></section>
  <section class="section"><div class="container">
    <div class="section-head"><div class="kicker">How it works</div><h2>Easy steps to get your loan</h2></div>
    <div class="steps">
      <article class="card"><div class="step-num">1</div><h3>Acquire your shares</h3><p class="muted">Join with shares of KSh 1,000 – 25,000 — your membership fee, held for you at 25.5% interest per annum. Without shares your loan limit is zero.</p></article>
      <article class="card"><div class="step-num">2</div><h3>Fill the loan form</h3><p class="muted">Apply right here on the website — no branch visit, no paperwork. Attach a copy of your ID and submit your shares within 30 minutes.</p></article>
      <article class="card"><div class="step-num">3</div><h3>Verification &amp; scoring</h3><p class="muted">We obtain your credit score history from the relevant lending organisations to confirm your starting loan limit — 20× your shares.</p></article>
      <article class="card"><div class="step-num">4</div><h3>Smooth disbursement</h3><p class="muted">Once approved and your disbursement requirement is met, funds go straight to your phone number or bank account.</p></article>
    </div>
  </div></section>
  <section class="section" style="padding-top:0"><div class="container">
    <div class="section-head"><div class="kicker">Our loans</div><h2>Flexible loan options, made for you</h2></div>
    <div class="grid3" style="grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))">${featured.map(loanCard).join('')}</div>
    <div class="center mt3"><a class="btn btn-navy" href="/loans">View all loans</a></div>
  </div></section>
  <section class="section" style="padding-top:0" id="calculator"><div class="container">
    <div class="section-head"><div class="kicker">Loan calculator</div><h2>Know exactly what you'll repay</h2>
      <p class="muted mt1">Your shares set your limit: <b>loan limit = 20 × your shares</b>. Loan interest is <b>7.5%</b> on the principal, repaid monthly. Your shares earn <b>25.5% per annum</b> while held.</p></div>
    <div class="calc-wrap">
      <div class="card">
        <div class="field"><label>Your shares (membership fee): <b id="calcSharesOut">${kes(5000)}</b></label>
          <input type="range" class="slider" id="calcShares" min="1000" max="25000" step="500" value="5000">
          <div class="range-labels"><span>${kes(1000)} (minimum)</span><span>${kes(25000)} (maximum)</span></div></div>
        <div class="field"><label>Loan amount: <b id="calcAmountOut">${kes(50000)}</b></label>
          <input type="range" class="slider" id="calcAmount" min="500" max="100000" step="500" value="50000">
          <div class="range-labels"><span>${kes(500)}</span><span id="calcMaxOut">${kes(100000)} (your 20× limit)</span></div></div>
        <div class="field"><label>Repayment term (months)</label>
          <select id="calcTerm">${[1,3,6,12,18,24,36].map((m) => `<option value="${m}" ${m === 12 ? 'selected' : ''}>${m} month${m > 1 ? 's' : ''}</option>`).join('')}</select>
          <div class="hint">Repayment begins 30 days after disbursement, then monthly via your system-generated paybill.</div></div>
        <ul class="muted small" style="margin-left:1.2rem">
          <li>7.5% interest on the principal amount</li>
          <li>Shares guaranteed 25.5% interest per annum</li>
          <li>Example: ${kes(1000)} shares → ${kes(21480)} loan; ${kes(25000)} shares → ${kes(522980)} loan</li>
        </ul>
      </div>
      <div class="calc-out">
        <h3>Your estimate</h3>
        <div class="calc-row"><span>Loan limit (20 × shares)</span><b id="calcLimit">${kes(100000)}</b></div>
        <div class="calc-row"><span>Loan amount</span><b id="calcLoanOut">${kes(50000)}</b></div>
        <div class="calc-row"><span>Interest (7.5% of principal)</span><b id="calcInterest">${kes(3750)}</b></div>
        <div class="calc-row"><span>Monthly repayment</span><b class="big" id="calcMonthly">${kes(4479)}</b></div>
        <div class="calc-row"><span>Total repaid</span><b id="calcTotal">${kes(53750)}</b></div>
        <div class="calc-row"><span>Your shares earn / year (25.5%)</span><b id="calcSharesInterest">${kes(1275)}</b></div>
        <a class="btn btn-primary mt3" href="/apply" id="calcApply" style="width:100%">Get this loan →</a>
        <p class="tiny mt2" style="color:rgba(255,255,255,.65)">Estimate only. Final approval follows verification and credit scoring, per our <a href="/terms" style="text-decoration:underline">Terms &amp; Conditions</a>.</p>
      </div>
    </div>
  </div></section>
  <section class="section" style="padding-top:0"><div class="container">
    <div class="section-head"><div class="kicker">One platform</div><h2>Everything you need, in one place</h2></div>
    <div class="grid2" style="align-items:start">
      <picture><source srcset="/assets/shop.webp" type="image/webp"><img src="/assets/shop.jpg" alt="Customer checking a Global Microfinance loan on a smartphone" loading="lazy" decoding="async" width="1200" height="800" class="" style="border-radius:1.6rem;height:100%;min-height:20rem;object-fit:cover;width:100%"></picture>
      <div style="display:grid;gap:1.2rem">
        <article class="card card-lift"><h3>Get cash fast</h3><p class="muted">Need money in a pinch? Acquire shares, apply online and get a decision after verification of your details.</p></article>
        <article class="card card-lift"><h3>Pay bills your way</h3><p class="muted">Settle bills instantly or choose to buy now and pay later with Bill Credit.</p></article>
        <article class="card card-lift"><h3>Grow with your shares</h3><p class="muted">Your shares stay held for you, earn 25.5% per annum, and unlock borrowing power of 20×.</p></article>
        <article class="card card-lift"><h3>Fund your farm</h3><p class="muted">Agri financing for solar-powered irrigation, certified seed and mechanisation for smallholder farms.</p></article>
      </div>
    </div>
  </div></section>
  <section class="section" style="padding-top:0"><div class="container">
    <div class="section-head"><div class="kicker">Our impact</div><h2>Growing prosperity in East Africa</h2>
      <p class="muted mt1">Over 70% of our borrowers are women running micro and small businesses. Our agri financing has funded solar-powered irrigation, certified seed and mechanisation for thousands of smallholder farms.</p></div>
    <div class="grid3">
      <div class="card center"><h3 style="font-size:2.2rem">70%</h3><p class="muted">Women borrowers</p></div>
      <div class="card center"><h3 style="font-size:2.2rem">20×</h3><p class="muted">Loan limit vs. your shares</p></div>
      <div class="card center"><h3 style="font-size:2.2rem">25.5%</h3><p class="muted">Interest earned on shares p.a.</p></div>
    </div>
  </div></section>
  <section class="section" style="padding-top:0"><div class="container">
    <div class="section-head"><div class="kicker">Client stories</div><h2>Trusted by entrepreneurs</h2></div>
    <div class="grid3">
      <article class="card"><p class="quote">"My agri loan paid for seed and fertiliser. My shares and the 20× limit were explained clearly up front."</p>
        <div class="person"><picture><source srcset="/assets/farm.webp" type="image/webp"><img src="/assets/farm.jpg" alt="Mary Wanjiku" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture><div><b>Mary Wanjiku</b><span class="small muted">Farmer, Nakuru</span></div></div></article>
      <article class="card"><p class="quote">"I applied online, submitted my shares the same afternoon, and my limit was confirmed after verification."</p>
        <div class="person"><picture><source srcset="/assets/shop.webp" type="image/webp"><img src="/assets/shop.jpg" alt="Joseph Otieno" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture><div><b>Joseph Otieno</b><span class="small muted">Shop owner, Kisumu</span></div></div></article>
      <article class="card"><p class="quote">"Global Microfinance told me exactly what I would repay monthly before I signed anything."</p>
        <div class="person"><picture><source srcset="/assets/market.webp" type="image/webp"><img src="/assets/market.jpg" alt="Grace Kamau" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture><div><b>Grace Kamau</b><span class="small muted">Tailor, Nairobi</span></div></div></article>
    </div>
  </div></section>
  <section class="section" style="padding-top:0"><div class="container" style="max-width:52rem">
    <div class="section-head center" style="margin-inline:auto"><div class="kicker">Support</div><h2>Got questions? We can help</h2>
      <p class="muted">Call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> or <a href="tel:${PHONE2}"><b>${PHONE2}</b></a>, WhatsApp us, or email <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a>. See also our <a href="/privacy" style="font-weight:700;text-decoration:underline">Privacy Policy</a> and <a href="/terms" style="font-weight:700;text-decoration:underline">Terms &amp; Conditions</a>.</p></div>
    ${[
      ['What is the longest repayment period?', 'It depends on the amount borrowed and the loan type — up to 36 months on most products. Repayment is monthly and begins exactly 30 days after disbursement. Use the loan calculator above to see your monthly amount.'],
      ['How do shares work?', 'Shares are your one-time membership fee of KSh 1,000 – 25,000. They are used to obtain your credit score history and determine your starting loan limit: you qualify for 20× your shares. Your shares remain held for you and earn 25.5% interest per annum. Without shares, your loan limit is zero.'],
      ['What interest do I pay on the loan?', 'An affordable 7.5% interest rate applies to the principal amount (the amount of loan applied for). The calculator shows your interest, monthly repayment and total repayable before you apply.'],
      ['Can I repay my loan early?', 'Yes — talk to our customer care team on ' + PHONE1 + ' and we will confirm your updated balance and paybill details.'],
      ['How do I repay?', 'Once disbursement is successful, a system-generated paybill and account number are sent to your mobile number for all monthly installments. Wait one month after disbursement, then repay monthly — starting exactly 30 days after you receive the loan.'],
      ['What happens if I don\u2019t submit my shares in time?', 'After filling the loan form you will be issued the shares submission procedure, which should be completed within 30 minutes. Applications that miss this window remain dormant.'],
    ].map(([q, a]) => `<details class="acc"><summary>${esc(q)} <span class="chev">▾</span></summary><div class="acc-body">${esc(a)}</div></details>`).join('')}
    <div class="card mt3"><h3>Send us a message</h3>
      <form id="supportForm"><div class="form-grid">
        <div class="field"><label>Your name</label><input name="full_name" placeholder="Full name"></div>
        <div class="field"><label>Phone or email *</label><input name="contact" required placeholder="+254…"></div>
      </div><div class="field"><label>Message *</label><textarea name="message" rows="3" required placeholder="How can we help?"></textarea></div>
      <button class="btn btn-primary" type="submit">Send message</button></form></div>
  </div></section>
  <section class="container"><div class="cta-band">
    <h2>Money when you need it</h2>
    <p>Join thousands of Africans who fund their goals with Global Microfinance — shares that earn, a limit of 20×, and one honest 7.5% interest.</p>
    <div style="display:flex;gap:.75rem;justify-content:center;flex-wrap:wrap">
      <a class="btn btn-primary" href="/apply">Apply for a loan</a>
      <a class="btn" href="/auth?mode=signup" style="background:#fff;color:var(--navy)">Create an account</a>
    </div>
  </div></section>
  <div class="marquee" aria-hidden="true"><div class="marquee-track">${('<span>M-PESA</span><span>AIRTEL MONEY</span><span>KCB</span><span>EQUITY BANK</span><span>CO-OP BANK</span><span>NCBA</span><span>STANBIC</span><span>ABSA KENYA</span>').repeat(2)}</div></div>`;
}
function bindHomeCalc() {
  const sharesEl = $('#calcShares'), amountEl = $('#calcAmount'), termEl = $('#calcTerm');
  if (!sharesEl) return;
  const sync = () => {
    const shares = Number(sharesEl.value), limit = shares * 20;
    amountEl.max = limit;
    if (Number(amountEl.value) > limit) amountEl.value = limit;
    const amt = Number(amountEl.value), term = Number(termEl.value);
    const interest = Math.round(amt * 0.075), total = amt + interest;
    $('#calcSharesOut').textContent = kes(shares);
    $('#calcAmountOut').textContent = kes(amt);
    $('#calcMaxOut').textContent = kes(limit) + ' (your 20× limit)';
    $('#calcLimit').textContent = kes(limit);
    $('#calcLoanOut').textContent = kes(amt);
    $('#calcInterest').textContent = kes(interest);
    $('#calcMonthly').textContent = kes(Math.ceil(total / term));
    $('#calcTotal').textContent = kes(total);
    $('#calcSharesInterest').textContent = kes(Math.round(shares * 0.255));
    $('#calcApply').href = `/apply?shares=${shares}&amount=${amt}&term=${term}`;
    rangeFill(sharesEl); rangeFill(amountEl);
  };
  [sharesEl, amountEl].forEach((el) => el.addEventListener('input', sync));
  termEl.addEventListener('change', sync); sync();
  const sup = $('#supportForm');
  if (sup) sup.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const d = await api('/api/messages', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(sup))) }); toast(d.notice); sup.reset(); }
    catch (err) { toast(err.message); }
  });
}
function loansPage() {
  return `
  <section class="page-hero container"><div class="kicker">Our loans</div>
    <h1>Flexible loan options, made for you</h1>
    <p>Whatever you are funding — stock, seed, school fees or a new truck — there is a Global Microfinance product for it. Your shares (KSh 1,000 – 25,000) unlock a limit of 20× your shares, at 7.5% interest on the principal.</p>
    <a class="btn btn-primary mt3" href="/apply">Apply now →</a>
    <div class="hero-band-img"><picture><source srcset="/assets/market.webp" type="image/webp"><img src="/assets/market.jpg" alt="Small business owner reviewing her Global Microfinance loan options" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture></div>
  </section>
  <section class="section"><div class="container">
    <div class="grid3" style="grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))">${LOANS.map(loanCard).join('')}</div>
  </div></section>
  <section class="container"><div class="grid2">
    <div class="card"><h3>Loan requirements</h3><p class="muted mb2">We keep it simple:</p>
      <ul class="muted" style="margin-left:1.2rem">
        <li>Aged 18 or older with a valid National ID or passport (attach a copy)</li>
        <li>A duly registered M-Pesa or Airtel Money SIM loaded with your shares (KSh 1,000 – 25,000), or a bank account</li>
        <li>Proof of income — payslip, bank statement or business records</li>
        <li>Completed loan application form, with shares submitted within 30 minutes</li>
      </ul>
      <a class="btn btn-primary mt3" href="/apply">Apply now</a></div>
    <div class="card"><h3>Shares → loan limit examples</h3>
      <p class="muted mb2">From our Terms &amp; Conditions — you qualify for a loan of 20× your shares:</p>
      <table style="min-width:0"><thead><tr><th>Shares</th><th>Loan (20× + disbursement req.)</th></tr></thead>
      <tbody>
        <tr><td>${kes(1000)} (least)</td><td><b>${kes(21480)}</b> · (${kes(1000)} × 20) + ${kes(1480)}</td></tr>
        <tr><td>${kes(25000)} (highest)</td><td><b>${kes(522980)}</b> · (${kes(25000)} × 20) + ${kes(22980)}</td></tr>
        <tr><td>Any amount in between</td><td>20 × your shares — join with any amount from ${kes(1000)} to ${kes(25000)}</td></tr>
      </tbody></table>
      <p class="small muted mt2">Shares remain held for you and earn 25.5% per annum. Without shares your loan limit is zero. <a href="/terms" style="text-decoration:underline;font-weight:700">Read the full Terms &amp; Conditions</a>.</p>
    </div>
  </div></section>`;
}
function loanDetailPage(slug) {
  const l = LOANS.find((x) => x.slug === slug) || LOANS[0];
  const others = LOANS.filter((x) => x.slug !== l.slug).slice(0, 3);
  return `
  <section class="page-hero container"><a href="/loans" class="small muted">← All loans</a>
    <h1 class="mt2">${esc(l.name)}</h1><p>${esc(l.desc)}</p>
    ${l.comingSoon ? '<span class="badge-soon mt2">Coming soon</span>' : ''}
    <div class="detail-stats">
      <div class="card"><span>From</span><b>${kes(l.min)}</b></div>
      <div class="card"><span>Up to</span><b>${kes(l.max)}</b></div>
      <div class="card"><span>Term</span><b>${l.months} mo</b></div>
    </div>
    <ul class="muted" style="margin-left:1.2rem">
      <li>Funds in your wallet or bank account after approval &amp; disbursement requirement</li>
      <li>Flexible repayment plans — monthly, starting 30 days after disbursement</li>
      <li>7.5% interest on the principal · your limit = 20× your shares (KSh 1,000 – 25,000)</li>
    </ul>
    <a class="btn btn-primary mt3" href="/apply?loan=${encodeURIComponent(l.slug)}">Apply for this loan →</a>
    <div class="grid2 mt4" style="align-items:start">
      <picture><source srcset="${l.image}" type="image/webp"><img src="${l.imageJpg || l.image.replace('.webp', '.jpg')}" alt="${esc(l.name)} borrower" loading="lazy" decoding="async" width="1200" height="800" style="border-radius:1.6rem;height:22rem;width:100%;object-fit:cover"></picture>
      <div class="card"><h3>How your limit is set</h3>
        <p class="muted">Acquire shares first — between ${kes(1000)} and ${kes(25000)}. We use them to obtain your credit score history and determine your starting loan limit: <b>20× your shares</b>. Your shares stay held for you, guaranteed ${kes(255)} per ${kes(1000)} per year (25.5% p.a.).</p>
        <div class="alert alert-info mt2">Have your National ID copy and a registered M-Pesa / Airtel Money SIM loaded with your shares amount ready before you apply.</div>
        <a class="btn btn-navy" href="/terms">Read Terms &amp; Conditions</a></div>
    </div>
  </section>
  <section class="section"><div class="container"><h2 class="mb2">Other loan options</h2>
    <div class="other-loans">${others.map((o) => `<a href="/loans/${o.slug}"><picture><source srcset="${o.image}" type="image/webp"><img src="${o.imageJpg || o.image.replace('.webp', '.jpg')}" alt="${esc(o.name)}" loading="lazy" decoding="async" width="1200" height="800"></picture><div class="p"><h3>${esc(o.name)}</h3><p class="muted small">${kes(o.min)} – ${kes(o.max)}</p></div></a>`).join('')}</div>
  </div></section>`;
}
function paymentsPage() {
  return `
  <section class="page-hero container"><div class="kicker">Payments</div>
    <h1>Money when you need it</h1>
    <p>Settle bills, top up airtime and data, send money to family and repay your loan — all from your M-Pesa or Airtel Money wallet, or your bank account.</p>
    <a class="btn btn-primary mt3" href="/apply">Get started →</a>
    <div class="hero-band-img"><picture><source srcset="/assets/mobile-money.webp" type="image/webp"><img src="/assets/mobile-money.jpg" alt="Customer completing a mobile money payment on her phone" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture></div>
  </section>
  <section class="section"><div class="container"><div class="grid4">
    ${[['⚡','Pay bills instantly','Electricity, water, pay TV and school fees settled in seconds.'],
       ['📱','Airtime & data','Top up any network for yourself or someone else.'],
       ['🤝','Send money free','Transfer to friends and family at no cost between Global Microfinance accounts.'],
       ['🏦','Deposits & withdrawals','Move money between your wallet and your bank account.']]
      .map(([i,t,d]) => `<article class="card card-lift"><div class="icon-badge" aria-hidden="true">${i}</div><h3>${t}</h3><p class="muted">${d}</p></article>`).join('')}
  </div>
  <div class="grid2 mt4" style="align-items:center">
    <picture><source srcset="/assets/shop.webp" type="image/webp"><img src="/assets/shop.jpg" alt="Man repaying his Global Microfinance loan by mobile money" loading="lazy" decoding="async" width="1200" height="800" class="" style="border-radius:1.6rem;height:20rem;width:100%;object-fit:cover"></picture>
    <div><h2 style="font-size:1.9rem" class="mb2">Repay your loan your way</h2>
      <p class="muted">Once disbursement is successful, a system-generated <b>paybill and account number</b> are sent to your mobile number for all monthly installments. Wait one month after disbursement — repayment begins exactly 30 days after you receive your loan.</p>
      <div class="alert alert-warn mt2">Online payment checkout (M-Pesa / Airtel Money) is the final integration step for this website and is being completed next. Until then, customer care issues your paybill / shares procedure manually — call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a>.</div>
      <a class="btn btn-primary mt2" href="/apply">Apply for a loan</a></div>
  </div></div></section>`;
}
function investmentsPage() {
  return `
  <section class="page-hero container"><div class="kicker">Investments</div>
    <h1>Earn by lending to others</h1>
    <p>Your shares do double duty: they unlock a loan limit of 20× your shares <i>and</i> they earn <b>25.5% interest per annum</b> while held with us.</p>
    <a class="btn btn-primary mt3" href="/auth?mode=signup">Join today</a>
    <div class="hero-band-img"><picture><source srcset="/assets/market.webp" type="image/webp"><img src="/assets/market.jpg" alt="Investor reviewing a Global Microfinance portfolio dashboard" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture></div>
  </section>
  <section class="section"><div class="container">
    <div class="grid2">
      <div class="card"><h3>Your shares, working for you</h3>
        <ul class="muted" style="margin-left:1.2rem">
          <li>Join with shares of KSh 1,000 – 25,000 (one-time membership fee)</li>
          <li>Shares remain in our servers, guaranteed 25.5% interest per annum</li>
          <li>Unlock a loan limit of 20× your shares</li>
          <li>Withdraw / settle to mobile money or bank via customer care</li>
        </ul>
        <a class="btn btn-navy mt3" href="/apply">Acquire shares &amp; apply</a></div>
      <div style="display:grid;gap:1.2rem">
        ${[['1','Fund your shares','Deposit KSh 1,000 – 25,000 from your registered M-Pesa / Airtel Money SIM.'],
           ['2','Choose your amount','Any amount between KSh 1,000 and KSh 25,000 sets your loan limit.'],
           ['3','Earn 25.5% p.a.','Interest accrues on your shares while your loan limit stays unlocked.']]
          .map(([n,t,d]) => `<article class="card"><div class="step-num">${n}</div><h3>${t}</h3><p class="muted">${d}</p></article>`).join('')}
      </div>
    </div>
  </div></section>`;
}
function aboutPage() {
  return `
  <section class="page-hero container"><div class="kicker">About us</div>
    <h1>Building the next generation of financial services for Africa</h1>
    <p>Global Micro-Finance is a digital financial institution making credit simple, fast and fair. We serve individuals, small businesses and farmers across East, Central and Sub-Saharan Africa from a single mobile-first platform.</p>
    <a class="btn btn-primary mt3" href="/apply">Apply for a loan →</a>
    <div class="hero-band-img"><picture><source srcset="/assets/team.webp" type="image/webp"><img src="/assets/team.jpg" alt="The Global Microfinance team at work" loading="lazy" decoding="async" width="1200" height="800" class="" style=""></picture></div>
  </section>
  <section class="section"><div class="container"><div class="grid3">
    <article class="card card-lift"><h3>Our mission</h3><p class="muted">Give every household and small business access to fair, transparent credit — with no hidden charges. Interest is stated up front: 7.5% on the loan principal, and 25.5% p.a. earned on your shares.</p></article>
    <article class="card card-lift"><h3>Our approach</h3><p class="muted">One loan application form, credit scoring from the relevant lending organisations, and disbursement to your phone or bank account — so nobody has to visit a branch.</p></article>
    <article class="card card-lift"><h3>Our promise</h3><p class="muted">Your exact monthly repayment is confirmed before disbursement, your shares stay held for you at 25.5% per annum, and our customer care team is one call away on ${PHONE1}.</p></article>
  </div>
  <div class="grid3 mt4">
    <picture><source srcset="/assets/mobile-money.webp" type="image/webp"><img src="/assets/mobile-money.jpg" alt="Global Microfinance clients making a mobile payment" loading="lazy" decoding="async" width="1200" height="800" class="" style="border-radius:1.3rem;height:15rem;width:100%;object-fit:cover"></picture>
    <picture><source srcset="/assets/team.webp" type="image/webp"><img src="/assets/team.jpg" alt="The Global Microfinance customer care team at work" loading="lazy" decoding="async" width="1200" height="800" class="" style="border-radius:1.3rem;height:15rem;width:100%;object-fit:cover"></picture>
    <picture><source srcset="/assets/market.webp" type="image/webp"><img src="/assets/market.jpg" alt="Global Microfinance clients at the market" loading="lazy" decoding="async" width="1200" height="800" class="" style="border-radius:1.3rem;height:15rem;width:100%;object-fit:cover"></picture>
  </div></div></section>`;
}
function privacyPage() {
  const sec = (t, body) => `<h3>${t}</h3>${body}`;
  return `
  <section class="page-hero container"><div class="kicker">Legal</div>
    <h1>Privacy Policy</h1>
    <p>Global Micro-Finance ("we", "us") — this policy explains what personal data we collect when you use this website, why, and how to contact us. Last updated: December 2026.</p>
  </section>
  <section class="container"><div class="card terms-body" style="padding:2rem">
    ${sec('Data we collect', `
      <p><b>Loan applications:</b> your full name, phone number, email address (optional), National ID number, a copy of your ID document (only if you attach one), loan type, shares amount, loan amount, repayment term, payout method/number, and income source.</p>
      <p><b>Accounts:</b> your name, email/phone and a securely hashed password (never stored in plain text).</p>
      <p><b>Support messages:</b> the contact details and message you send us through the website form.</p>
      <p><b>Cookies:</b> a single essential session cookie (HttpOnly) that keeps you signed in securely. We do not load marketing trackers without your consent.</p>`)}
    ${sec('How we use your data', `
      <ul>
        <li>To process and verify your loan application and obtain your credit score history from relevant lending organisations, as described in our <a href="/terms" style="text-decoration:underline;font-weight:700">Terms &amp; Conditions</a>.</li>
        <li>To issue your shares submission procedure, disbursement requirement and repayment paybill.</li>
        <li>To respond to your enquiries and provide customer care.</li>
        <li>To prevent fraud, secure the website, and comply with legal obligations.</li>
      </ul>`)}
    ${sec('Sharing', `<p>We do not sell your personal data. We share limited details only with lending/credit-reference organisations needed to score your application, payment providers needed to disburse/receive funds, and authorities where required by law.</p>`)}
    ${sec('Security & retention', `<p>Passwords are hashed with scrypt; ID documents are stored privately and only accessible to authorised administrators; sessions use HttpOnly cookies with CSRF protection and rate limiting. We keep application records for as long as legally and operationally required, then delete or anonymise them.</p>`)}
    ${sec('Your rights', `<p>Under Kenya's Data Protection Act (2019) and applicable laws, you may request access to, correction of, or deletion of your personal data, and object to certain processing. Contact us and we will respond within a reasonable time.</p>`)}
    ${sec('Contact', `<p><b>Global Micro-Finance</b><br>Phone: <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> / <a href="tel:${PHONE2}"><b>${PHONE2}</b></a><br>Email: <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a></p>`)}
    <a class="btn btn-primary mt3" href="/terms">Read Terms &amp; Conditions</a>
    <a class="btn btn-outline mt3" href="/apply">Apply for a loan</a>
  </div></section>`;
}
function termsPage() {
  const sec = (t, body) => `<h3>${t}</h3>${body}`;
  return `
  <section class="page-hero container"><div class="kicker">Legal</div>
    <h1>Terms &amp; Conditions</h1>
    <p>Global Micro-Finance — please read these Terms &amp; Conditions carefully before applying. Questions? Call ${PHONE1} or ${PHONE2}, or email ${EMAIL}.</p>
  </section>
  <section class="container"><div class="card terms-body" style="padding:2rem">
    ${sec('Membership Shares', `
      <p>To acquire a loan from us, one is required to first acquire SHARES (membership fee) of at least KSh 1,000 and a maximum of KSh 25,000.</p>
      <p>The one-time Shares are inevitable because we use them to obtain your credit score history from the relevant lending organizations and therefore determine your starting Loan Limit. Note that without shares your loan limit is Zero.</p>
      <p>Also, NOTE that the shares remain in our servers and are guaranteed an interest of 25.5% per annum.</p>`)}
    ${sec('Loan Calculations', `
      <p>You will qualify for a loan of 20 times your SHARES.</p><p>Example;</p>
      <ul>
        <li>If you choose to join us with KSh 1,000 [which is the least], you will qualify for a loan of (1000 × 20) + KSh 1,480 or above the disbursement requirement which equals KSh 21,480 ascendingly.</li>
        <li>If you choose to join with KSh 25,000 [which is the highest amount], you will qualify for a loan of (25,000 × 20) + KSh 22,980 or above disbursement requirement which equals KSh 522,980. You are free to join with any other amount between KSh 1,000 – KSh 25,000.</li>
      </ul>
      <p>The Disbursement requirement is used to initiate your Loan disbursement to your number or bank account provided.</p>`)}
    ${sec('Interest Rates', `
      <p>Loan repayment is done monthly and the period for loan payment will depend on the amount of money borrowed. The affordable interest rate of 7.5% applies to the principal amount [amount of loan applied for].</p>`)}
    ${sec('Loan Processing', `
      <p>Your first loan will be processed and approved within 10 to 20 MINUTES upon filling the loan form with your correct details, successful submission of your shares and/or requirement acquisition, then sent to your Bank account or telephone number provided in your loan form after 45 minutes foreign exchange verification and insurance submission upon successful disbursement requirement acquisition and initiation.</p>`)}
    ${sec('Loan Repayment', `
      <p>Once loan disbursement is successful, a system-generated pay bill and account number are sent to your mobile number which you will use to channel all monthly loan installments. You will have to wait one month after your Loan disbursement before repaying. Loan repayment should begin exactly 30 days after receiving your loan amount.</p>`)}
    ${sec('Loan Application Form', `
      <p>Upon wanting to Apply for a loan with us, you will be issued a loan application form.</p>
      <p><b>NOTE:</b> Ensure you have your shares fee with you.</p>
      <p>Once you are done filling out the loan application form, your details will be verified. You will be issued with the shares submission procedure, which should be completed within 30 minutes after filling out the form. Please note that your application shall remain DORMANT upon failure to submit shares within 30 Minutes after filling out our loan form.</p>
      <p>Our Loan forms are ONLY meant for loan purposes. Please do not fill out the application form if you are not ready to do your application, to help us in saving space.</p>`)}
    ${sec('Application Form Acquisition', `
      <p>If you are comfortable with our terms and ready to do your application, ensure you have a duly registered Airtel Money or Mpesa sim card loaded with the amount of share (any amount between KSh 1,000 to KSh 25,000), then click here to request the Loan application form from our customer care representative.</p>
      <p>I.e. Remember to attach a copy of your Identification document (ID).</p>
      <div class="alert alert-info"><b>Request the form from customer care:</b> call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> / <a href="tel:${PHONE2}"><b>${PHONE2}</b></a>, WhatsApp <a href="https://wa.me/${PHONE1.replace('+','')}" target="_blank" rel="noopener"><b>${PHONE1}</b></a>, or email <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a>. Or simply <a href="/apply" style="font-weight:800;text-decoration:underline">fill the online loan application form</a> now.</div>`)}
    ${sec('Conclusion', `
      <p>You are free to make any inquiry as you look forward to joining the Best Online Financial Institution In East, Central, and Sub-Saharan Africa.</p>
      <p><b>Global Micro-Finance</b> · ${PHONE1} · ${PHONE2} · ${EMAIL}</p>`)}
    <a class="btn btn-primary mt3" href="/apply">Apply for a loan →</a>
    <a class="btn btn-outline mt3" href="/loans">Back to loans</a>
  </div></section>`;
}
function applyPage(params) {
  const presetLoan = params.get('loan') || '';
  const presetShares = params.get('shares') || 5000;
  const presetAmount = params.get('amount') || 50000;
  const presetTerm = params.get('term') || 12;
  return `
  <section class="page-hero container"><div class="kicker">Loan application</div>
    <h1>Apply for a loan</h1>
    <p>Ensure you have your shares fee with you (KSh 1,000 – 25,000) on a registered M-Pesa / Airtel Money SIM, plus a copy of your ID. After submitting, complete the shares submission procedure within <b>30 minutes</b> or your application remains dormant.</p>
  </section>
  <section class="container" style="padding-bottom:3rem"><div class="grid2" style="align-items:start">
    <div class="card">
      <div id="applyAlert"></div>
      <form id="applyForm" novalidate>
        <div class="form-grid">
          <div class="field"><label>Full name *</label><input name="full_name" required value="${currentUser ? esc(currentUser.full_name) : ''}" placeholder="As on your National ID"></div>
          <div class="field"><label>Phone number *</label><input name="phone" required value="${currentUser ? esc(currentUser.phone || '') : ''}" placeholder="+254…"></div>
          <div class="field"><label>Email</label><input name="email" type="email" value="${currentUser ? esc(currentUser.email || '') : ''}" placeholder="you@example.com"></div>
          <div class="field"><label>National ID number *</label><input name="id_number" required placeholder="e.g. 33445566"></div>
          <div class="field"><label>Loan type *</label><select name="loan_type" id="applyLoanType">${LOANS.map((l) => `<option value="${l.slug}" ${l.slug === presetLoan ? 'selected' : ''}>${esc(l.name)} (${kes(l.min)} – ${kes(l.max)})</option>`).join('')}</select></div>
          <div class="field"><label>Repayment term (months) *</label><select name="term_months" id="applyTerm">${[1,3,6,12,24,36].map((m) => `<option value="${m}" ${String(m) === String(presetTerm) ? 'selected' : ''}>${m} month${m > 1 ? 's' : ''}</option>`).join('')}</select></div>
          <div class="field"><label>Your shares — KSh 1,000 to 25,000 *</label><input name="shares_amount" id="applyShares" type="number" min="1000" max="25000" step="100" required value="${esc(presetShares)}"><div class="hint">One-time membership fee. Earns 25.5% per annum. Unlocks 20× your shares.</div></div>
          <div class="field"><label>Loan amount requested (KSh) *</label><input name="loan_amount" id="applyAmount" type="number" min="500" step="100" required value="${esc(presetAmount)}"><div class="hint" id="applyLimitHint"></div></div>
          <div class="field"><label>Disburse to *</label><select name="payout_method"><option>M-Pesa</option><option>Airtel Money</option><option>Bank account</option></select></div>
          <div class="field"><label>Payout number / account *</label><input name="payout_number" placeholder="07… or bank account number"></div>
          <div class="field span2"><label>Source of income / business (optional)</label><input name="income_source" placeholder="e.g. Salary — teacher; Shop business in Kisumu"></div>
          <div class="field span2"><label>Upload copy of ID (JPG, PNG or PDF, max 2MB)</label><input type="file" id="applyIdFile" accept=".jpg,.jpeg,.png,.pdf"><div class="hint" id="applyIdName">Attach a copy of your Identification document (ID).</div></div>
        </div>
        <label class="check"><input type="checkbox" id="ageCheck"> I confirm I am 18 years or older and the details above are correct.</label>
        <label class="check"><input type="checkbox" id="termsCheck"> I have read and accept the <a href="/terms" style="text-decoration:underline;font-weight:700">Terms &amp; Conditions</a> of Global Micro-Finance, including acquiring shares of KSh 1,000 – 25,000 and submitting them within 30 minutes.</label>
        <button class="btn btn-primary" type="submit" id="applyBtn" style="width:100%">Submit loan application →</button>
        <p class="tiny muted center mt2">Our customer care team will verify your details and issue the shares submission procedure on your phone.</p>
      </form>
    </div>
    <div style="display:grid;gap:1.2rem">
      <div class="calc-out">
        <h3>Your live estimate</h3>
        <div class="calc-row"><span>Your shares</span><b id="liveShares">—</b></div>
        <div class="calc-row"><span>Loan limit (20 × shares)</span><b id="liveLimit">—</b></div>
        <div class="calc-row"><span>Interest (7.5% of principal)</span><b id="liveInterest">—</b></div>
        <div class="calc-row"><span>Monthly repayment</span><b class="big" id="liveMonthly">—</b></div>
        <div class="calc-row"><span>Total repaid</span><b id="liveTotal">—</b></div>
        <div class="calc-row"><span>Shares earn / year (25.5%)</span><b id="liveSharesInt">—</b></div>
      </div>
      <div class="card"><h3>What happens next?</h3>
        <ol class="muted" style="margin-left:1.2rem">
          <li>Your details are verified and your credit score history obtained using your shares.</li>
          <li>You are issued the <b>shares submission procedure</b> — complete it within <b>30 minutes</b>, or the application remains dormant.</li>
          <li>Your disbursement requirement initiates disbursement to your number / bank account.</li>
          <li>Repayment begins exactly 30 days after disbursement, monthly via your system-generated paybill.</li>
        </ol>
        <div class="alert alert-info mt2">Questions before applying? Call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> or <a href="tel:${PHONE2}"><b>${PHONE2}</b></a> · <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a></div>
      </div>
      <div class="card"><h3>Examples from our Terms</h3>
        <p class="muted small">${kes(1000)} shares → loan of (1000 × 20) + ${kes(1480)} = <b>${kes(21480)}</b><br>${kes(25000)} shares → loan of (25,000 × 20) + ${kes(22980)} = <b>${kes(522980)}</b></p></div>
    </div>
  </div></section>`;
}
function bindApply() {
  const form = $('#applyForm'); if (!form) return;
  const sharesEl = $('#applyShares'), amountEl = $('#applyAmount'), termEl = $('#applyTerm'), loanEl = $('#applyLoanType');
  let idDocument = null;
  const fileEl = $('#applyIdFile');
  fileEl.addEventListener('change', () => {
    const f = fileEl.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { toast('ID document must be under 2MB.'); fileEl.value = ''; return; }
    $('#applyIdName').textContent = 'Attached: ' + f.name;
    const r = new FileReader();
    r.onload = () => { idDocument = { name: f.name, type: f.type, data: r.result }; };
    r.readAsDataURL(f);
  });
  const product = () => LOANS.find((l) => l.slug === loanEl.value) || LOANS[0];
  const sync = () => {
    const shares = Math.round(Number(sharesEl.value) || 0);
    const amt = Math.round(Number(amountEl.value) || 0);
    const term = Math.max(1, Math.round(Number(termEl.value) || 1));
    const limit = shares * 20, interest = Math.round(amt * 0.075), total = amt + interest;
    $('#liveShares').textContent = kes(shares);
    $('#liveLimit').textContent = kes(limit);
    $('#liveInterest').textContent = kes(interest);
    $('#liveMonthly').textContent = kes(Math.ceil(total / term));
    $('#liveTotal').textContent = kes(total);
    $('#liveSharesInt').textContent = kes(Math.round(shares * 0.255));
    const hint = $('#applyLimitHint');
    if (shares < 1000 || shares > 25000) hint.innerHTML = '<span style="color:var(--red);font-weight:700">Shares must be between KSh 1,000 and KSh 25,000.</span>';
    else if (amt > limit) hint.innerHTML = `<span style="color:var(--red);font-weight:700">Exceeds your 20× limit of ${kes(limit)} — increase shares or reduce the amount.</span>`;
    else hint.innerHTML = `Your limit is <b>${kes(limit)}</b> (20 × ${kes(shares)} shares).`;
    const maxM = product().months;
    [...termEl.options].forEach((o) => { o.disabled = Number(o.value) > maxM; });
    if (Number(termEl.value) > maxM) termEl.value = maxM;
  };
  [sharesEl, amountEl, termEl, loanEl].forEach((el) => el.addEventListener('input', sync));
  loanEl.addEventListener('change', sync); sync();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = $('#applyAlert');
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd);
    payload.terms_accepted = $('#termsCheck').checked;
    payload.age_confirmed = $('#ageCheck').checked;
    payload.shares_amount = Number(payload.shares_amount);
    payload.loan_amount = Number(payload.loan_amount);
    payload.term_months = Number(payload.term_months);
    if (idDocument) payload.id_document = idDocument;
    const btn = $('#applyBtn'); btn.disabled = true; btn.textContent = 'Submitting…';
    try {
      const d = await api('/api/applications', { method: 'POST', body: JSON.stringify(payload) });
      const a = d.application;
      alertBox.replaceChildren();
      const wrap = document.createElement('div');
      wrap.className = 'alert alert-success';
      const line = (bold, text) => {
        const b = document.createElement('b'); b.textContent = bold;
        const s = document.createElement('span'); s.textContent = text;
        wrap.append(b, s, document.createElement('br'), document.createElement('br'));
      };
      line(`Application ${a.ref_code} received. `, `Loan limit ${kes(a.eligible_limit)} · Loan ${kes(a.loan_amount)} · Monthly ${kes(a.monthly_repayment)} (${a.term_months} months) · Total repaid ${kes(a.total_repayable)}.`);
      const n = document.createElement('span'); n.textContent = d.notice || ''; wrap.append(n, document.createElement('br'), document.createElement('br'));
      const next = document.createElement('span');
      next.textContent = `Next: complete your shares submission within 30 minutes. Need the procedure now? Call ${PHONE1} / ${PHONE2} or WhatsApp customer care.`;
      wrap.append(next, document.createElement('br'));
      const track = document.createElement('a');
      if (currentUser) { track.href = '/dashboard'; track.textContent = 'Track it in your dashboard →'; }
      else { track.href = '/auth?mode=signup'; track.textContent = 'Create an account to track your application →'; }
      track.style.cssText = 'font-weight:800;text-decoration:underline';
      wrap.appendChild(track);
      alertBox.appendChild(wrap);
      form.reset(); $('#applyIdName').textContent = 'Attach a copy of your Identification document (ID).'; idDocument = null; sync();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      renderAlert(alertBox, 'error', err.message);
    } finally { btn.disabled = false; btn.textContent = 'Submit loan application →'; }
  });
}
function authPage(params) {
  const mode = params.get('mode') === 'signup' ? 'signup' : 'signin';
  return `
  <section class="container" style="padding:3rem 0 4rem"><div class="narrow">
    <div class="center mb2"><div class="kicker">Welcome</div><h1 style="font-size:2.1rem">Global Microfinance account</h1>
    <p class="muted mt1">Sign in to track applications, or create an account before you apply.</p></div>
    <div class="card">
      <div class="auth-tabs">
        <button data-mode="signin" class="${mode === 'signin' ? 'active' : ''}">Sign in</button>
        <button data-mode="signup" class="${mode === 'signup' ? 'active' : ''}">Create account</button>
      </div>
      <div id="authAlert"></div>
      ${mode === 'signin' ? `
      <form id="signinForm">
        <div class="field"><label>Login ID or email</label><input name="identifier" required placeholder="Email address" autocomplete="username"></div>
        <div class="field"><label>Password</label><input name="password" type="password" required placeholder="Your password" autocomplete="current-password"></div>
        <button class="btn btn-primary" type="submit" style="width:100%">Sign in</button>
        <p class="small muted center mt2">Forgot your password? Call customer care on <a href="tel:${PHONE1}"><b>${PHONE1}</b></a>.</p>
      </form>` : `
      <form id="signupForm">
        <div class="field"><label>Full name</label><input name="full_name" required placeholder="Full name"></div>
        <div class="field"><label>Email</label><input name="email" type="email" required placeholder="you@example.com"></div>
        <div class="field"><label>Phone number</label><input name="phone" required placeholder="+254…"></div>
        <div class="form-grid">
          <div class="field"><label>Password (min. 8 characters)</label><input name="password" type="password" required minlength="8" autocomplete="new-password"></div>
          <div class="field"><label>Confirm password</label><input name="password2" type="password" required minlength="8" autocomplete="new-password"></div>
        </div>
        <button class="btn btn-primary" type="submit" style="width:100%">Create account</button>
      </form>`}
    </div>
    <p class="small muted center mt2">By continuing you agree to our <a href="/terms" style="text-decoration:underline;font-weight:700">Terms &amp; Conditions</a>.</p>
  </div></section>`;
}
function bindAuth(params) {
  $$('.auth-tabs button').forEach((b) => b.addEventListener('click', () => navigate('/auth?mode=' + b.dataset.mode)));
  const next = safeNext(params.get('next') || '', '');
  const afterLogin = (user) => {
    currentUser = user; setCsrf(user.csrf_token || ''); updateHeader();
    if (next) return navigate(next);
    navigate(user.role === 'admin' ? '/admin' : '/dashboard');
  };
  const si = $('#signinForm');
  if (si) si.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const d = await api('/api/auth/signin', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(si))) }); toast('Welcome back, ' + d.user.full_name.split(' ')[0] + '.'); afterLogin(d.user); }
    catch (err) { renderAlert($('#authAlert'), 'error', err.message); }
  });
  const su = $('#signupForm');
  if (su) su.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(su));
    if (fd.password !== fd.password2) { renderAlert($('#authAlert'), 'error', 'Passwords do not match.'); return; }
    delete fd.password2;
    try { const d = await api('/api/auth/signup', { method: 'POST', body: JSON.stringify(fd) }); toast('Account created — welcome aboard.'); afterLogin(d.user); }
    catch (err) { renderAlert($('#authAlert'), 'error', err.message); }
  });
}
async function dashboardPage() {
  if (!currentUser) { navigate('/auth?mode=signin&next=/dashboard'); return ''; }
  let apps = [];
  try { apps = (await api('/api/applications/mine')).applications; } catch {}
  return `
  <section class="page-hero container"><div class="kicker">My account</div>
    <h1>Hello, ${esc(currentUser.full_name.split(' ')[0])}</h1>
    <p>${esc(currentUser.email || '')} ${currentUser.phone ? '· ' + esc(currentUser.phone) : ''}</p>
    <div class="mt3" style="display:flex;gap:.6rem;flex-wrap:wrap">
      <a class="btn btn-primary" href="/apply">Apply for a loan</a>
      <a class="btn btn-outline" href="/loans">Explore loans</a>
      ${currentUser.role === 'admin' ? '<a class="btn btn-navy" href="/admin">Open admin dashboard</a>' : ''}
    </div></section>
  <section class="container" style="padding-bottom:3rem">
    <h2 class="mb2">My applications (${apps.length})</h2>
    ${apps.length === 0 ? `<div class="card center"><p class="muted">You have not applied yet. Acquire shares of ${kes(1000)} – ${kes(25000)}, fill the loan form and submit your shares within 30 minutes.</p><a class="btn btn-primary mt2" href="/apply">Start your application →</a></div>` : `
    <div class="table-wrap"><table><thead><tr><th>Reference</th><th>Date</th><th>Loan</th><th>Shares → Limit</th><th>Amount</th><th>Monthly</th><th>Status</th></tr></thead>
    <tbody>${apps.map((a) => `<tr><td><b>${esc(a.ref_code)}</b></td><td>${esc(fmtDate(a.created_at))}</td><td>${esc(a.loan_type)}</td><td>${kes(a.shares_amount)} → ${kes(a.eligible_limit)}</td><td>${kes(a.loan_amount)}</td><td>${kes(a.monthly_repayment)}</td><td>${statusPill(a.status)}${a.status === 'dormant' ? '<div class="tiny muted mt1">Shares not submitted within 30 min — call customer care to reactivate.</div>' : ''}</td></tr>`).join('')}</tbody></table></div>`}
    <div class="card mt4"><h3>Need help?</h3><p class="muted">Call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> / <a href="tel:${PHONE2}"><b>${PHONE2}</b></a>, email <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a>, or WhatsApp us any time.</p></div>
  </section>`;
}
async function adminPage(selId) {
  if (!currentUser) {
    navigate('/auth?mode=signin&next=' + encodeURIComponent(selId ? '/admin/applications/' + selId : '/admin'));
    return '';
  }
  if (currentUser.role !== 'admin') {
    return `<section class="container" style="padding:4rem 0"><div class="narrow card center">
      <h2>Admins only</h2><p class="muted mt2">This account (<b>${esc(currentUser.email || currentUser.login_id)}</b>) is a customer account and cannot open the admin dashboard. Sign out and sign in with the administrator account.</p>
      <a class="btn btn-primary mt3" href="/dashboard">Go to my dashboard</a></div></section>`;
  }
  let stats, byType = [], allApps = [], messages = [];
  try {
    const s = await api('/api/admin/stats'); stats = s.stats; byType = s.byType;
    allApps = (await api('/api/admin/applications')).applications;
    messages = (await api('/api/admin/messages')).messages;
  } catch (err) { return `<section class="container" style="padding:3rem 0"><div class="alert alert-error">${esc(err.message || 'Could not load the admin dashboard.')}</div></section>`; }
  const sel = selId ? allApps.find((a) => a.id === Number(selId)) : null;
  const rows = allApps;
  return `
  <section class="page-hero container"><div class="kicker">Admin</div>
    <h1>Admin dashboard</h1><p>Global Micro-Finance applications, shares and messages. Signed in as <b>${esc(currentUser.login_id)}</b>.</p></section>
  <section class="container" style="padding-bottom:3rem">
    <div id="adminAlert"></div>
    <dl class="stat-cards">
      <div class="stat-card"><dt>Applications</dt><dd>${stats.applications}</dd></div>
      <div class="stat-card"><dt>Pending review</dt><dd>${stats.pending}</dd></div>
      <div class="stat-card"><dt>Total shares pledged</dt><dd>${kes(stats.totalShares)}</dd></div>
      <div class="stat-card"><dt>Shares submitted</dt><dd>${stats.sharesSubmitted}</dd></div>
      <div class="stat-card"><dt>Approved / disbursed</dt><dd>${stats.approved}</dd></div>
      <div class="stat-card"><dt>Approved value</dt><dd>${kes(stats.totalApprovedValue)}</dd></div>
      <div class="stat-card"><dt>Dormant (30-min rule)</dt><dd>${stats.dormant}</dd></div>
      <div class="stat-card"><dt>Customers · Messages</dt><dd>${stats.users} · ${stats.messages}</dd></div>
    </dl>
    ${sel ? `
    <div class="card mt4" id="adminDetail">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.6rem">
        <div><h3>${esc(sel.ref_code)} — ${esc(sel.loan_type)}</h3><p class="small muted">Submitted ${esc(fmtDate(sel.created_at))} · ${statusPill(sel.status)}</p></div>
        <a class="btn btn-outline btn-sm" href="/admin">← All applications</a>
      </div>
      <dl class="kv mt3">
        <dt>Customer</dt><dd>${esc(sel.full_name)}</dd>
        <dt>Phone / payout</dt><dd>${esc(sel.phone)} · ${esc(sel.payout_method)} ${esc(sel.payout_number)}</dd>
        <dt>Email</dt><dd>${esc(sel.email || '—')}</dd>
        <dt>National ID</dt><dd>${esc(sel.id_number)} ${sel.id_document_path ? `· <a href="/api/admin/applications/${sel.id}/document" style="text-decoration:underline;font-weight:700">Download ID document</a>` : '· no document attached'}</dd>
        <dt>Shares</dt><dd>${kes(sel.shares_amount)} ${sel.shares_submitted ? '· <b style="color:var(--leaf-dark)">submitted ✓</b>' : '· not yet submitted'}</dd>
        <dt>Loan limit (20×)</dt><dd>${kes(sel.eligible_limit)}</dd>
        <dt>Loan requested</dt><dd>${kes(sel.loan_amount)} over ${esc(sel.term_months)} months</dd>
        <dt>Interest / total</dt><dd>${kes(sel.interest_amount)} (7.5%) · total ${kes(sel.total_repayable)} · monthly ${kes(sel.monthly_repayment)}</dd>
        <dt>Disbursement req.</dt><dd>${sel.disbursement_requirement != null ? kes(sel.disbursement_requirement) : 'Not set yet'}</dd>
        <dt>Income source</dt><dd>${esc(sel.income_source || '—')}</dd>
      </dl>
      <form id="adminEditForm" class="mt3">
        <div class="form-grid">
          <div class="field"><label>Status</label><select name="status">${['submitted','under_review','approved','declined','dormant','disbursed','repaid'].map((s) => `<option value="${s}" ${s === sel.status ? 'selected' : ''}>${s.replaceAll('_',' ')}</option>`).join('')}</select></div>
          <div class="field"><label>Disbursement requirement (KSh)</label><input name="disbursement_requirement" type="number" min="0" step="10" value="${sel.disbursement_requirement ?? ''}" placeholder="e.g. 1480"></div>
        </div>
        <label class="check"><input type="checkbox" name="shares_submitted" ${sel.shares_submitted ? 'checked' : ''}> Shares submitted / confirmed received</label>
        <div class="field"><label>Admin notes (visible internally)</label><textarea name="admin_notes" rows="3" placeholder="e.g. Shares procedure issued on WhatsApp; awaiting M-Pesa confirmation…">${esc(sel.admin_notes || '')}</textarea></div>
        <button class="btn btn-primary" type="submit">Save changes</button>
      </form>
    </div>` : ''}
    <div class="mt4">
      <h2 class="mb2">Applications (${rows.length})</h2>
      <div class="toolbar">
        <input id="adminSearch" type="search" placeholder="Search ref, name, phone, ID…">
        <select id="adminStatus"><option value="">All statuses</option>${['submitted','under_review','approved','declined','dormant','disbursed','repaid'].map((s) => `<option value="${s}">${s.replaceAll('_',' ')}</option>`).join('')}</select>
        <span class="spacer"></span>
        <a class="btn btn-outline btn-sm" href="/api/admin/export.csv">⬇ Export CSV</a>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Reference</th><th>Customer</th><th>Loan</th><th>Shares</th><th>Limit</th><th>Amount</th><th>Monthly</th><th>Status</th><th></th></tr></thead>
      <tbody id="adminRows">${rows.map((a) => `<tr data-status="${esc(a.status)}" data-hay="${esc([a.ref_code,a.full_name,a.phone,a.id_number,a.email,a.loan_type].filter(Boolean).join(' ').toLowerCase())}">
        <td><b>${esc(a.ref_code)}</b><div class="tiny muted">${esc(fmtDate(a.created_at))}</div></td>
        <td>${esc(a.full_name)}<div class="tiny muted">${esc(a.phone)}</div></td>
        <td>${esc(a.loan_type)}</td><td>${kes(a.shares_amount)}${a.shares_submitted ? ' ✓' : ''}</td><td>${kes(a.eligible_limit)}</td>
        <td>${kes(a.loan_amount)}</td><td>${kes(a.monthly_repayment)}</td><td>${statusPill(a.status)}</td>
        <td><a class="btn btn-navy btn-sm" href="/admin/applications/${a.id}">View</a></td></tr>`).join('') || '<tr><td colspan="9" class="center muted">No applications yet.</td></tr>'}</tbody></table></div>
    </div>
    <div class="grid2 mt4" style="align-items:start">
      <div class="card"><h3>Applications by loan type</h3>
        ${byType.length ? `<table style="min-width:0"><thead><tr><th>Type</th><th>Count</th><th>Value</th></tr></thead><tbody>${byType.map((b) => `<tr><td>${esc(b.loan_type)}</td><td>${b.n}</td><td>${kes(b.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No applications yet.</p>'}</div>
      <div class="card"><h3>Support messages (${messages.length})</h3>
        ${messages.length ? messages.map((m) => `<div style="border-top:1px solid var(--line);padding:.7rem 0"><b>${esc(m.full_name || 'Customer')}</b> <span class="small muted">· ${esc(m.contact)} · ${esc(fmtDate(m.created_at))}</span><p class="muted small mt1">${esc(m.message)}</p></div>`).join('') : '<p class="muted">No messages yet.</p>'}</div>
    </div>
    <div class="alert alert-warn mt4"><b>Payments:</b> online payment integration (M-Pesa / Airtel Money) is pending — shares submission is currently issued manually by customer care. Payment intents are recorded in the database ready to wire up.</div>
  </section>`;
}
function bindAdmin(selId) {
  const search = $('#adminSearch'), statusSel = $('#adminStatus');
  const filter = () => {
    const q = (search?.value || '').toLowerCase(), st = statusSel?.value || '';
    $$('#adminRows tr[data-hay]').forEach((tr) => {
      tr.style.display = (!q || tr.dataset.hay.includes(q)) && (!st || tr.dataset.status === st) ? '' : 'none';
    });
  };
  search?.addEventListener('input', filter); statusSel?.addEventListener('change', filter);
  const form = $('#adminEditForm');
  if (form && selId) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = { status: fd.get('status'), disbursement_requirement: fd.get('disbursement_requirement') === '' ? null : Number(fd.get('disbursement_requirement')), admin_notes: fd.get('admin_notes'), shares_submitted: !!fd.get('shares_submitted') };
    try {
      await api('/api/admin/applications/' + selId, { method: 'PATCH', body: JSON.stringify(payload) });
      toast('Application updated.'); render();
    } catch (err) { renderAlert($('#adminAlert'), 'error', err.message); }
  });
}
function setPageMeta(title, desc, path) {
  document.title = title;
  const meta = document.querySelector('meta[name="description"]');
  if (meta && desc) meta.setAttribute('content', desc);
  const canon = document.querySelector('#canonicalLink');
  if (canon && path) canon.setAttribute('href', path);
  const ogt = document.querySelector('meta[property="og:title"]');
  if (ogt) ogt.setAttribute('content', title);
}
const ROUTE_META = {
  '/': ['Global Microfinance | Fast, Affordable Loans for East Africa', 'Shares of KSh 1,000-25,000 unlock a loan limit of 20x your shares at 7.5% interest. Apply online, get funded to M-Pesa, Airtel Money or your bank.'],
  '/loans': ['Our Loans | Global Microfinance', 'Personal, business, agri, civil servant, salary advance, asset financing, invoice discounting and bill credit loans - shares of KSh 1,000-25,000 unlock 20x your shares.'],
  '/payments': ['Payments | Global Microfinance', 'Repay your loan monthly by paybill, pay bills, buy airtime and data, and move money between mobile money and your bank.'],
  '/investments': ['Investments & Shares | Global Microfinance', 'Your shares of KSh 1,000-25,000 earn 25.5% per annum and unlock a loan limit of 20x your shares.'],
  '/about': ['About Us | Global Microfinance', 'Global Micro-Finance is building fair, transparent digital credit for individuals, small businesses and farmers across East Africa.'],
  '/terms': ['Terms & Conditions | Global Microfinance', 'Shares from KSh 1,000, loan limit 20x your shares, 7.5% interest, monthly repayment from day 30 - read the full loan terms.'],
  '/privacy': ['Privacy Policy | Global Microfinance', 'How Global Micro-Finance collects, uses and protects your personal data, including loan applications and ID documents.'],
  '/apply': ['Apply for a Loan | Global Microfinance', 'Apply online in minutes: shares of KSh 1,000-25,000, 20x loan limit, 7.5% interest, monthly repayment via paybill.'],
  '/auth': ['Sign in / Create account | Global Microfinance', 'Sign in to track your loan application, or create a Global Microfinance account.'],
  '/dashboard': ['My Dashboard | Global Microfinance', 'Track your loan applications and repayment status.'],
  '/admin': ['Admin Dashboard | Global Microfinance', 'Staff dashboard - administrator sign-in required.'],
};
function metaForPath(path, slug) {
  if (path.startsWith('/loans/') && slug) {
    const l = LOANS.find((x) => x.slug === slug);
    if (l) return [`${l.name} | Global Microfinance`, `${l.desc} Shares of KSh 1,000-25,000 unlock 20x your shares at 7.5% interest, repaid monthly.`];
  }
  if (path.startsWith('/admin/applications/')) return ROUTE_META['/admin'];
  return ROUTE_META[path] || null;
}
function initCookieBanner() {
  const banner = $('#cookieBanner');
  if (!banner) return;
  let choice = null;
  try { choice = localStorage.getItem('gmf_cookie_consent'); } catch {}
  if (!choice) banner.classList.remove('hidden');
  const save = (v) => { try { localStorage.setItem('gmf_cookie_consent', v); } catch {} banner.classList.add('hidden'); };
  $('#cookieAccept')?.addEventListener('click', () => save('all'));
  $('#cookieDecline')?.addEventListener('click', () => save('essential'));
}
async function render() {
  const url = new URL(location.href);
  const p = url.pathname.replace(/\/$/, '') || '/';
  const view = $('#view');
  view.innerHTML = '<div class="spinner"></div>';
  const meta = metaForPath(p, p.startsWith('/loans/') ? p.split('/')[2] : null);
  if (meta) setPageMeta(meta[0], meta[1], p);
  try {
    if (p === '/') { view.innerHTML = homePage(); bindHomeCalc(); }
    else if (p === '/loans') view.innerHTML = loansPage();
    else if (p.startsWith('/loans/')) view.innerHTML = loanDetailPage(p.split('/')[2]);
    else if (p === '/payments') view.innerHTML = paymentsPage();
    else if (p === '/investments') view.innerHTML = investmentsPage();
    else if (p === '/about') view.innerHTML = aboutPage();
    else if (p === '/terms') view.innerHTML = termsPage();
    else if (p === '/privacy') view.innerHTML = privacyPage();
    else if (p === '/apply') { view.innerHTML = applyPage(url.searchParams); bindApply(); }
    else if (p === '/auth') { view.innerHTML = authPage(url.searchParams); bindAuth(url.searchParams); }
    else if (p === '/dashboard') { view.innerHTML = await dashboardPage(); }
    else if (p === '/admin') { view.innerHTML = await adminPage(null); bindAdmin(null); }
    else if (p.startsWith('/admin/applications/')) {
      const id = p.split('/')[3];
      if (!/^\d+$/.test(id)) { view.innerHTML = `<section class="container" style="padding:4rem 0"><div class="alert alert-error">Invalid application link. <a href="/admin" style="font-weight:800;text-decoration:underline">Back to admin</a></div></section>`; }
      else { view.innerHTML = await adminPage(id); bindAdmin(id); setTimeout(() => $('#adminDetail')?.scrollIntoView({ behavior: 'smooth' }), 50); }
    }
    else { setPageMeta('Page not found | Global Microfinance', 'The page you requested could not be found.', p); view.innerHTML = `<section class="container center" style="padding:5rem 0"><div class="kicker">404</div><h1>Page not found</h1><p class="muted mt2">The page you are looking for does not exist.</p><div style="display:flex;gap:.7rem;justify-content:center;flex-wrap:wrap;margin-top:1.4rem"><a class="btn btn-primary" href="/">Back home</a><a class="btn btn-outline" href="/loans">Explore loans</a><a class="btn btn-outline" href="/apply">Apply for a loan</a></div></section>`; }
  } catch (err) {
    view.innerHTML = `<section class="container" style="padding:3rem 0"><div class="alert alert-error">${esc(err.message || 'Something went wrong. Please try again.')}</div><p class="muted small">If this keeps happening, call <a href="tel:${PHONE1}"><b>${PHONE1}</b></a> and we will help you apply.</p></section>`;
  }
}
window.addEventListener('popstate', render);
(async function init() {
  initChrome();
  try { const d = await api('/api/me'); currentUser = d.user; setCsrf(d.user.csrf_token || ''); } catch { currentUser = null; setCsrf(''); }
  updateHeader();
  initCookieBanner();
  await render();
})();