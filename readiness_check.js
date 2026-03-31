require('dotenv').config();
const config  = require('./config');
const utils   = require('./utils');
const Scorer  = require('./scorer');
const { hasAiEnabled } = require('./ai');

const checks = [];

// 1. Config
checks.push(['AI Model gpt-5.4',       config.AI_MODEL === 'gpt-5.4']);
checks.push(['Poll interval 60s',      config.POLL_INTERVAL_MS === 60000]);
checks.push(['Auto-bid min score 80',  config.FILTERS.AUTO_BID_MIN_SCORE === 80]);
checks.push(['Payment filter ON',      config.FILTERS.REQUIRE_PAYMENT_VERIFIED === true]);
checks.push(['Max bid count 30',       config.FILTERS.MAX_BID_COUNT === 30]);
checks.push(['Min budget $75',         config.FILTERS.MIN_BUDGET_USD === 75]);

// 2. Env
checks.push(['OpenAI key',             !!process.env.OPENAI_API_KEY]);
checks.push(['Telegram token',         !!process.env.TELEGRAM_BOT_TOKEN]);
const chatId = (process.env.TELEGRAM_CHAT_ID || '').replace(/"/g, '');
checks.push(['Telegram chat ID',       chatId.length > 3]);

// 3. AI
checks.push(['AI enabled',             hasAiEnabled]);

// 4. Period logic
const bugFix = utils.calculatePeriod({ title: 'fix bug', description: 'fix a bug in my form', budgetUSD: 50 });
const api    = utils.calculatePeriod({ title: 'REST API', description: 'build a crud rest api', budgetUSD: 200 });
const saas   = utils.calculatePeriod({ title: 'SaaS', description: 'full stack saas platform multi-tenant', budgetUSD: 1000 });
checks.push(['Period: bug fix = 1 gun', bugFix === 1]);
checks.push(['Period: REST API = 3 gun', api === 3]);
checks.push(['Period: SaaS = 5 gun',    saas === 5]);

// 5. Scorer — ghost proje elensin
const scorer = new Scorer();
const ghostProject = {
  id: 1, title: 'Test API', description: 'node.js rest api backend',
  jobs: [{ id: 7, name: 'Node.js' }],
  budget: { minimum: 100, maximum: 300 },
  currency: { code: 'USD' },
  bid_stats: { bid_count: 2 },
  type: 'fixed',
  time_submitted: Math.floor(Date.now() / 1000) - 300,
  _employerInfo: { paymentVerified: false, reviewCount: 0, projectCount: 0 },
};
const r = scorer.score(ghostProject);
checks.push(['Ghost project elenyor', !!r.skipReason]);

// 6. Score esigi
const realProject = { ...ghostProject, _employerInfo: { paymentVerified: true, reviewCount: 5, projectCount: 10 } };
const r2 = scorer.score(realProject);
checks.push(['Real project puan aliyor', r2.score > 0 && !r2.skipReason]);

// --- Rapor ---
console.log('\n=== HAZIRLIK RAPORU ===\n');

let allOk = true;
for (const [label, ok] of checks) {
  if (!ok) allOk = false;
  console.log('  ' + (ok ? 'OK' : 'XX') + '  ' + label);
}

console.log('');
if (allOk) {
  console.log('Durum: HAZIR\n');
  console.log('Baslat:');
  console.log('  npm run start       -> dashboard + worker bir arada');
  console.log('  npm run scan:auto   -> sadece scanner, auto bid ON');
} else {
  console.log('Durum: EKSIK -- ustteki XX leri duzelt');
}
console.log('');
