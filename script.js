/* ═══════════════════════════════════════
   LeakLens – Main Script
   ═══════════════════════════════════════ */

'use strict';

// ─── State ────────────────────────────────────────────────────────────────────
let uploadedFile = null;
let analysisData = null;
let spendingChart = null;
let filteredTxns = [];
let currentPage = 1;
const PAGE_SIZE = 12;

// ─── DOM ──────────────────────────────────────────────────────────────────────
const uploadZone    = document.getElementById('uploadZone');
const fileInput     = document.getElementById('fileInput');
const fileSelected  = document.getElementById('fileSelected');
const fileNameEl    = document.getElementById('fileName');
const removeFileBtn = document.getElementById('removeFile');
const analyzeBtn    = document.getElementById('analyzeBtn');
const newAnalysisBtn= document.getElementById('newAnalysisBtn');
const loadingOverlay= document.getElementById('loadingOverlay');
const pageHome      = document.getElementById('page-home');
const pageDash      = document.getElementById('page-dashboard');

// ─── Navigation ───────────────────────────────────────────────────────────────
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

// ─── File Upload ──────────────────────────────────────────────────────────────
uploadZone.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleFileSelect(file);
});

uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('dragover');
});
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) handleFileSelect(file);
});

function handleFileSelect(file) {
  uploadedFile = file;
  fileNameEl.textContent = file.name;
  fileSelected.style.display = 'block';
  uploadZone.style.opacity = '0.5';
}

removeFileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  uploadedFile = null;
  fileInput.value = '';
  fileSelected.style.display = 'none';
  uploadZone.style.opacity = '1';
});

// ─── Analyze ──────────────────────────────────────────────────────────────────
analyzeBtn.addEventListener('click', () => {
  runAnalysis();
});

newAnalysisBtn.addEventListener('click', () => {
  showPage('page-home');
  uploadedFile = null;
  fileInput.value = '';
  fileSelected.style.display = 'none';
  uploadZone.style.opacity = '1';
});

async function runAnalysis() {
  showLoading();

  // If a file is provided, try to parse it; otherwise use demo data
  if (uploadedFile) {
    try {
      const text = await uploadedFile.text();
      const rows = parseCSV(text);
      if (rows && rows.length > 0) {
        analysisData = buildAnalysis(rows);
      } else {
        analysisData = generateDemoData();
      }
    } catch {
      analysisData = generateDemoData();
    }
  } else {
    analysisData = generateDemoData();
  }

  // Simulate loading steps
  await simulateLoading();

  hideLoading();
  renderDashboard(analysisData);
  showPage('page-dashboard');
}

// ─── CSV Parser ───────────────────────────────────────────────────────────────
function parseCSV(text) {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return null;

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(',').map(v => v.trim().replace(/"/g, ''));
    if (vals.length < 2) continue;
    const row = {};
    headers.forEach((h, idx) => row[h] = vals[idx] || '');
    rows.push(row);
  }

  // Try to normalize to {date, description, amount, category}
  return rows.map(r => {
    const dateKey = Object.keys(r).find(k => k.includes('date'));
    const descKey = Object.keys(r).find(k => k.includes('desc') || k.includes('name') || k.includes('merchant'));
    const amtKey  = Object.keys(r).find(k => k.includes('amount') || k.includes('amt') || k.includes('debit'));
    const catKey  = Object.keys(r).find(k => k.includes('cat') || k.includes('type'));

    const rawAmt = parseFloat((r[amtKey] || '0').replace(/[^0-9.-]/g, '')) || 0;
    return {
      date:        r[dateKey] || new Date().toISOString().slice(0, 10),
      description: r[descKey] || 'Unknown',
      amount:      Math.abs(rawAmt),
      category:    r[catKey]  || categorize(r[descKey] || '')
    };
  }).filter(r => r.amount > 0);
}

// ─── Category Guesser ─────────────────────────────────────────────────────────
const CAT_RULES = [
  { cat: 'Food & Dining',     keywords: ['uber eat','doordash','grubhub','mcdonald','starbucks','chipotle','restaurant','cafe','pizza','sushi','food','diner','kitchen'] },
  { cat: 'Subscriptions',     keywords: ['netflix','spotify','hulu','disney','amazon prime','apple','youtube','peacock','hbo','paramount','crunchyroll','duolingo','subscription'] },
  { cat: 'Transportation',    keywords: ['uber','lyft','grab','bolt','transit','subway','metro','gas','shell','chevron','bp','parking','toll'] },
  { cat: 'Groceries',         keywords: ['walmart','target','kroger','trader joe','whole food','safeway','costco','aldi','publix','instacart','grocery'] },
  { cat: 'Shopping',          keywords: ['amazon','ebay','etsy','shop','fashion','clothing','zara','h&m','nike','adidas','mall'] },
  { cat: 'Health & Fitness',  keywords: ['gym','fitness','planet fitness','peloton','cvs','walgreen','pharmacy','doctor','clinic','health','medical'] },
  { cat: 'Entertainment',     keywords: ['cinema','movie','theater','ticketmaster','eventbrite','concert','game','xbox','playstation','steam'] },
  { cat: 'Utilities',         keywords: ['electric','water','internet','comcast','at&t','verizon','t-mobile','phone','utility','pg&e'] },
  { cat: 'Travel',            keywords: ['airbnb','hotel','motel','airlines','flight','expedia','booking','marriott','hilton'] },
];

function categorize(desc) {
  const d = desc.toLowerCase();
  for (const rule of CAT_RULES) {
    if (rule.keywords.some(k => d.includes(k))) return rule.cat;
  }
  return 'Other';
}

// ─── Build Analysis ───────────────────────────────────────────────────────────
function buildAnalysis(rows) {
  const transactions = rows.map((r, i) => ({
    id: i,
    date: r.date,
    description: r.description,
    category: r.category || categorize(r.description),
    amount: r.amount,
    flag: detectFlag(r.description, r.amount)
  }));

  return computeMetrics(transactions);
}

function detectFlag(desc, amount) {
  const d = desc.toLowerCase();
  const subKeywords = ['netflix','spotify','hulu','disney','amazon prime','apple','youtube','peacock','hbo','subscription','monthly'];
  if (subKeywords.some(k => d.includes(k))) return 'subscription';
  if (amount > 200) return 'unusual';
  return null;
}

function computeMetrics(transactions) {
  const total = transactions.reduce((s, t) => s + t.amount, 0);
  const subs  = transactions.filter(t => t.flag === 'subscription');
  const subTotal = subs.reduce((s, t) => s + t.amount, 0);

  // Categories
  const catMap = {};
  transactions.forEach(t => {
    catMap[t.category] = (catMap[t.category] || 0) + t.amount;
  });
  const categories = Object.entries(catMap)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  // Score
  const subPct = subTotal / total;
  const topCatPct = categories[0] ? categories[0].amount / total : 0;
  let score = 100 - Math.round(subPct * 80) - Math.round(topCatPct * 30);
  score = Math.max(20, Math.min(100, score));

  // Insights
  const insights = generateInsights(transactions, categories, subTotal, total);

  // Daily spending for chart
  const dailyMap = {};
  transactions.forEach(t => {
    dailyMap[t.date] = (dailyMap[t.date] || 0) + t.amount;
  });
  const dailyData = Object.entries(dailyMap).sort((a, b) => a[0].localeCompare(b[0]));

  // Unique subscriptions
  const uniqueSubs = deduplicateSubs(subs);

  const leakTotal = insights.reduce((s, i) => s + (i.saving || 0), 0);

  return {
    transactions,
    totalSpending: total,
    subscriptions: uniqueSubs,
    subTotal,
    categories,
    score,
    insights,
    dailyData,
    leakTotal,
    potentialSavings: leakTotal * 0.7
  };
}

function deduplicateSubs(subs) {
  const seen = {};
  subs.forEach(s => {
    const key = s.description.toLowerCase().slice(0, 15);
    if (!seen[key] || s.amount > seen[key].amount) seen[key] = s;
  });
  return Object.values(seen);
}

function generateInsights(transactions, categories, subTotal, total) {
  const insights = [];

  if (subTotal > 100) {
    insights.push({
      type: 'critical',
      title: 'High Subscription Spend',
      desc: `You're spending $${subTotal.toFixed(2)}/mo on subscriptions. Review unused services.`,
      saving: subTotal * 0.3
    });
  }

  const foodCat = categories.find(c => c.name === 'Food & Dining');
  if (foodCat && foodCat.amount > 300) {
    insights.push({
      type: 'warning',
      title: 'Food Spending Above Average',
      desc: `$${foodCat.amount.toFixed(2)} on dining. Cooking at home 3x/week could save ~40%.`,
      saving: foodCat.amount * 0.4
    });
  }

  const topCat = categories[0];
  if (topCat && topCat.amount / total > 0.35) {
    insights.push({
      type: 'warning',
      title: `${topCat.name} Dominates Budget`,
      desc: `${Math.round(topCat.amount / total * 100)}% of spending in one category. Consider rebalancing.`,
      saving: topCat.amount * 0.15
    });
  }

  const unusual = transactions.filter(t => t.amount > 300);
  if (unusual.length > 0) {
    insights.push({
      type: 'info',
      title: 'Large Transactions Detected',
      desc: `${unusual.length} transaction${unusual.length > 1 ? 's' : ''} over $300. Verify these are intentional.`,
      saving: 0
    });
  }

  if (categories.length > 6) {
    insights.push({
      type: 'info',
      title: 'Diversified Spending Pattern',
      desc: `Spending spread across ${categories.length} categories — good for budget tracking.`,
      saving: 0
    });
  }

  if (insights.length === 0) {
    insights.push({
      type: 'info',
      title: 'Spending Looks Healthy',
      desc: 'No major leaks detected. Keep monitoring to maintain your financial health.',
      saving: 0
    });
  }

  return insights.slice(0, 6);
}

// ─── Demo Data ────────────────────────────────────────────────────────────────
function generateDemoData() {
  const today = new Date();
  const txns = [
    // Subscriptions
    { description: 'Netflix Monthly', category: 'Subscriptions', amount: 15.99,  flag: 'subscription' },
    { description: 'Spotify Premium',  category: 'Subscriptions', amount: 9.99,   flag: 'subscription' },
    { description: 'Disney+ Monthly', category: 'Subscriptions', amount: 10.99,  flag: 'subscription' },
    { description: 'Hulu Streaming',   category: 'Subscriptions', amount: 12.99,  flag: 'subscription' },
    { description: 'Apple iCloud',     category: 'Subscriptions', amount: 2.99,   flag: 'subscription' },
    { description: 'Amazon Prime',     category: 'Subscriptions', amount: 14.99,  flag: 'subscription' },
    { description: 'HBO Max',          category: 'Subscriptions', amount: 15.99,  flag: 'subscription' },
    // Food
    { description: 'DoorDash Delivery', category: 'Food & Dining', amount: 42.30, flag: null },
    { description: 'Starbucks Coffee',  category: 'Food & Dining', amount: 7.85,  flag: null },
    { description: 'Chipotle Mexican',  category: 'Food & Dining', amount: 14.20, flag: null },
    { description: 'Uber Eats Order',   category: 'Food & Dining', amount: 38.50, flag: null },
    { description: 'Local Restaurant',  category: 'Food & Dining', amount: 67.40, flag: null },
    { description: 'Grubhub Lunch',     category: 'Food & Dining', amount: 29.99, flag: null },
    { description: 'Pizza Palace',      category: 'Food & Dining', amount: 32.00, flag: null },
    { description: 'Morning Bagel Co.', category: 'Food & Dining', amount: 8.50,  flag: null },
    // Groceries
    { description: 'Whole Foods Market',category: 'Groceries', amount: 143.20, flag: null },
    { description: 'Trader Joes',       category: 'Groceries', amount: 87.60,  flag: null },
    { description: 'Instacart Order',   category: 'Groceries', amount: 112.40, flag: null },
    { description: 'Costco Wholesale',  category: 'Groceries', amount: 198.30, flag: 'unusual' },
    // Transport
    { description: 'Uber Ride',         category: 'Transportation', amount: 18.40, flag: null },
    { description: 'Lyft Rideshare',    category: 'Transportation', amount: 22.10, flag: null },
    { description: 'Shell Gas Station', category: 'Transportation', amount: 65.20, flag: null },
    { description: 'Metro Monthly Pass',category: 'Transportation', amount: 120.00, flag: 'subscription' },
    // Shopping
    { description: 'Amazon Purchase',   category: 'Shopping', amount: 89.99,  flag: null },
    { description: 'Target Retail',     category: 'Shopping', amount: 76.30,  flag: null },
    { description: 'Nike Outlet',       category: 'Shopping', amount: 135.00, flag: null },
    { description: 'Zara Online',       category: 'Shopping', amount: 94.50,  flag: null },
    // Fitness
    { description: 'Planet Fitness',    category: 'Health & Fitness', amount: 24.99, flag: 'subscription' },
    { description: 'Peloton App',       category: 'Health & Fitness', amount: 12.99, flag: 'subscription' },
    { description: 'CVS Pharmacy',      category: 'Health & Fitness', amount: 43.20, flag: null },
    // Utilities
    { description: 'AT&T Mobile Bill',  category: 'Utilities', amount: 95.00, flag: 'subscription' },
    { description: 'Comcast Internet',  category: 'Utilities', amount: 79.99, flag: 'subscription' },
    { description: 'Electric Bill',     category: 'Utilities', amount: 112.30,flag: null },
    // Entertainment
    { description: 'AMC Movies',        category: 'Entertainment', amount: 28.50, flag: null },
    { description: 'Steam Game',        category: 'Entertainment', amount: 39.99, flag: null },
  ];

  // Assign dates over last 30 days
  const transactions = txns.map((t, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - Math.floor(Math.random() * 30));
    return {
      id: i,
      date: d.toISOString().slice(0, 10),
      ...t
    };
  }).sort((a, b) => b.date.localeCompare(a.date));

  return computeMetrics(transactions);
}

// ─── Loading Simulation ───────────────────────────────────────────────────────
function showLoading() {
  loadingOverlay.classList.add('active');
  // Reset steps
  document.querySelectorAll('.l-step').forEach(s => {
    s.classList.remove('active', 'done');
  });
  document.getElementById('loadingBar').style.width = '0%';
}

function hideLoading() {
  loadingOverlay.classList.remove('active');
}

async function simulateLoading() {
  const steps = document.querySelectorAll('.l-step');
  const bar = document.getElementById('loadingBar');
  const durations = [600, 700, 600, 500];

  for (let i = 0; i < steps.length; i++) {
    steps[i].classList.add('active');
    bar.style.width = `${((i + 1) / steps.length) * 100}%`;
    await sleep(durations[i]);
    steps[i].classList.remove('active');
    steps[i].classList.add('done');
  }
  await sleep(200);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── Render Dashboard ─────────────────────────────────────────────────────────
function renderDashboard(data) {
  renderStatCards(data);
  renderHealthScore(data.score);
  renderChart(data.dailyData);
  renderCategories(data.categories, data.totalSpending);
  renderSubscriptions(data.subscriptions);
  renderInsights(data.insights);
  renderTransactions(data.transactions);

  document.getElementById('txnCount').textContent = data.transactions.length;
}

function renderStatCards(data) {
  animateValue('totalSpending', 0, data.totalSpending, 800, true);
  animateValue('totalSubscriptions', 0, data.subTotal, 800, true);
  animateValue('totalLeaks', 0, data.leakTotal, 800, true);
  animateValue('potentialSavings', 0, data.potentialSavings, 800, true);

  document.getElementById('subCount').textContent = `${data.subscriptions.length} active`;
  document.getElementById('leakCount').textContent = `${data.insights.filter(i=>i.type==='critical').length} critical`;
  document.getElementById('spendingChange').textContent = `${data.categories.length} categories`;
}

function animateValue(id, from, to, duration, isMoney) {
  const el = document.getElementById(id);
  const start = performance.now();
  function update(now) {
    const p = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    const val = from + (to - from) * ease;
    el.textContent = isMoney ? `$${val.toFixed(2)}` : Math.round(val);
    if (p < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

// Health score ring
function renderHealthScore(score) {
  document.getElementById('healthScore').textContent = score;
  const circumference = 326.7;
  const offset = circumference - (score / 100) * circumference;
  setTimeout(() => {
    document.getElementById('scoreArc').style.strokeDashoffset = offset;

    // Color
    let color = '#10b981';
    if (score < 60) color = '#0ea5e9';
    if (score < 40) color = '#f59e0b';
    if (score < 20) color = '#ef4444';
    document.getElementById('scoreArc').style.stroke = color;

    // Bands
    ['excellent','good','fair','poor'].forEach(b => document.getElementById(`band-${b}`).classList.remove('active'));
    if (score >= 80)      document.getElementById('band-excellent').classList.add('active');
    else if (score >= 60) document.getElementById('band-good').classList.add('active');
    else if (score >= 40) document.getElementById('band-fair').classList.add('active');
    else                  document.getElementById('band-poor').classList.add('active');
  }, 300);
}

// Spending chart
function renderChart(dailyData) {
  if (spendingChart) { spendingChart.destroy(); }

  const ctx = document.getElementById('spendingChart').getContext('2d');
  const labels = dailyData.map(([d]) => {
    const dt = new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  });
  const values = dailyData.map(([, v]) => v);

  // Gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 220);
  grad.addColorStop(0, 'rgba(45, 212, 191, 0.3)');
  grad.addColorStop(1, 'rgba(45, 212, 191, 0.0)');

  spendingChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: '#2dd4bf',
        backgroundColor: grad,
        borderWidth: 2,
        pointRadius: 3,
        pointBackgroundColor: '#2dd4bf',
        pointHoverRadius: 5,
        fill: true,
        tension: 0.4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: {
        backgroundColor: '#1f2937',
        borderColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        titleColor: '#94a3b8',
        bodyColor: '#f0f4ff',
        callbacks: {
          label: ctx => `$${ctx.parsed.y.toFixed(2)}`
        }
      }},
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#4b5563', font: { size: 11 }, maxTicksLimit: 8 }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#4b5563', font: { size: 11 }, callback: v => `$${v}` }
        }
      }
    }
  });
}

// Categories
const CAT_ICONS = {
  'Food & Dining':    { emoji: '🍔', color: '#f87171', bg: 'rgba(248,113,113,0.12)' },
  'Subscriptions':    { emoji: '📱', color: '#2dd4bf', bg: 'rgba(45,212,191,0.12)' },
  'Transportation':   { emoji: '🚗', color: '#38bdf8', bg: 'rgba(56,189,248,0.12)' },
  'Groceries':        { emoji: '🛒', color: '#34d399', bg: 'rgba(52,211,153,0.12)' },
  'Shopping':         { emoji: '🛍️', color: '#a78bfa', bg: 'rgba(167,139,250,0.12)' },
  'Health & Fitness': { emoji: '💪', color: '#fb923c', bg: 'rgba(251,146,60,0.12)' },
  'Entertainment':    { emoji: '🎬', color: '#f472b6', bg: 'rgba(244,114,182,0.12)' },
  'Utilities':        { emoji: '⚡', color: '#fbbf24', bg: 'rgba(251,191,36,0.12)' },
  'Travel':           { emoji: '✈️', color: '#818cf8', bg: 'rgba(129,140,248,0.12)' },
  'Other':            { emoji: '📦', color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
};

function getCatStyle(name) {
  return CAT_ICONS[name] || { emoji: '📦', color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' };
}

function renderCategories(categories, total) {
  const container = document.getElementById('categoryList');
  document.getElementById('categoryCount').textContent = `${categories.length} categories`;
  container.innerHTML = '';

  const top = categories.slice(0, 6);
  const maxAmt = top[0]?.amount || 1;

  top.forEach(cat => {
    const style = getCatStyle(cat.name);
    const pct = Math.round(cat.amount / total * 100);
    const barPct = Math.round(cat.amount / maxAmt * 100);

    const row = document.createElement('div');
    row.className = 'category-row';
    row.innerHTML = `
      <div class="category-icon" style="background:${style.bg};">${style.emoji}</div>
      <div class="category-info">
        <div class="category-name">${cat.name}</div>
        <div class="category-bar-wrap">
          <div class="category-bar" style="width:0%;background:${style.color}" data-width="${barPct}%"></div>
        </div>
      </div>
      <div class="category-amount" style="color:${style.color}">$${cat.amount.toFixed(2)}</div>
    `;
    container.appendChild(row);
  });

  // Animate bars
  setTimeout(() => {
    container.querySelectorAll('.category-bar').forEach(b => {
      b.style.width = b.dataset.width;
    });
  }, 100);

  // Also update category filter
  const sel = document.getElementById('categoryFilter');
  sel.innerHTML = '<option value="">All categories</option>';
  categories.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.name;
    opt.textContent = c.name;
    sel.appendChild(opt);
  });
}

// Subscriptions
const SUB_COLORS = ['#0ea5e9','#2dd4bf','#10b981','#f59e0b','#f87171','#a78bfa','#fb923c','#f472b6'];

function renderSubscriptions(subs) {
  const container = document.getElementById('subList');
  document.getElementById('subBadge').textContent = subs.length;
  container.innerHTML = '';

  if (subs.length === 0) {
    container.innerHTML = '<div style="color:var(--text-muted);font-size:13px;text-align:center;padding:20px 0;">No subscriptions detected</div>';
    return;
  }

  subs.slice(0, 6).forEach((sub, i) => {
    const color = SUB_COLORS[i % SUB_COLORS.length];
    const initials = sub.description.slice(0, 2).toUpperCase();
    const item = document.createElement('div');
    item.className = 'sub-item';
    item.innerHTML = `
      <div class="sub-logo" style="background:${color}22;color:${color}">${initials}</div>
      <div class="sub-info">
        <div class="sub-name">${sub.description}</div>
        <div class="sub-freq">Monthly</div>
      </div>
      <div class="sub-price">$${sub.amount.toFixed(2)}</div>
    `;
    container.appendChild(item);
  });
}

// Insights
function renderInsights(insights) {
  const container = document.getElementById('insightsList');
  container.innerHTML = '';

  insights.forEach(ins => {
    const item = document.createElement('div');
    item.className = `insight-item ${ins.type}`;
    item.innerHTML = `
      <div class="insight-header">
        <span class="insight-type ${ins.type}">${ins.type.toUpperCase()}</span>
        ${ins.saving > 0 ? `<span class="insight-saving">Save $${ins.saving.toFixed(0)}/mo</span>` : ''}
      </div>
      <div class="insight-title">${ins.title}</div>
      <div class="insight-desc">${ins.desc}</div>
    `;
    container.appendChild(item);
  });
}

// Transactions
function renderTransactions(txns) {
  filteredTxns = [...txns].sort((a, b) => b.date.localeCompare(a.date));
  currentPage = 1;
  renderTable();
}

document.getElementById('tableSearch').addEventListener('input', filterTable);
document.getElementById('categoryFilter').addEventListener('change', filterTable);

function filterTable() {
  const query = document.getElementById('tableSearch').value.toLowerCase();
  const cat   = document.getElementById('categoryFilter').value;

  filteredTxns = (analysisData?.transactions || []).filter(t => {
    const matchQ = !query || t.description.toLowerCase().includes(query) || t.category.toLowerCase().includes(query);
    const matchC = !cat || t.category === cat;
    return matchQ && matchC;
  });

  currentPage = 1;
  renderTable();
}

function renderTable() {
  const tbody = document.getElementById('txnTableBody');
  tbody.innerHTML = '';

  const total = filteredTxns.length;
  const start = (currentPage - 1) * PAGE_SIZE;
  const page  = filteredTxns.slice(start, start + PAGE_SIZE);

  document.getElementById('tableSubtitle').textContent = `${total} transactions`;
  document.getElementById('tableInfo').textContent = `Showing ${Math.min(start+1, total)}–${Math.min(start+PAGE_SIZE, total)} of ${total}`;

  if (page.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:32px;">No transactions found</td></tr>`;
    return;
  }

  page.forEach(t => {
    const style = getCatStyle(t.category);
    const flagHtml = t.flag
      ? `<span class="flag-badge ${t.flag}">${t.flag}</span>`
      : '<span style="color:var(--text-muted);font-size:12px;">—</span>';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="txn-date">${t.date}</span></td>
      <td><div class="txn-desc">${t.description}</div></td>
      <td>
        <span class="txn-cat">
          ${style.emoji} ${t.category}
        </span>
      </td>
      <td><span class="txn-amount expense">-$${t.amount.toFixed(2)}</span></td>
      <td>${flagHtml}</td>
    `;
    tbody.appendChild(tr);
  });

  renderPagination(total);
}

function renderPagination(total) {
  const pages = Math.ceil(total / PAGE_SIZE);
  const container = document.getElementById('pagination');
  container.innerHTML = '';

  if (pages <= 1) return;

  const addBtn = (label, page, active) => {
    const btn = document.createElement('button');
    btn.className = `page-btn${active ? ' active' : ''}`;
    btn.textContent = label;
    btn.onclick = () => { currentPage = page; renderTable(); };
    container.appendChild(btn);
  };

  addBtn('←', Math.max(1, currentPage - 1), false);

  const start = Math.max(1, currentPage - 2);
  const end   = Math.min(pages, start + 4);
  for (let i = start; i <= end; i++) addBtn(i, i, i === currentPage);

  addBtn('→', Math.min(pages, currentPage + 1), false);
}

// ─── Dashboard Tabs (UI only) ─────────────────────────────────────────────────
document.querySelectorAll('.dash-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.dash-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
  });
});

// ─── Init ─────────────────────────────────────────────────────────────────────
// Show demo on load with a subtle hint
analyzeBtn.addEventListener('mouseenter', () => {
  if (!uploadedFile) {
    analyzeBtn.querySelector('.btn-text').textContent = 'Run Demo Analysis';
  }
});
analyzeBtn.addEventListener('mouseleave', () => {
  if (!uploadedFile) {
    analyzeBtn.querySelector('.btn-text').textContent = 'Analyze My Finances';
  }
});
