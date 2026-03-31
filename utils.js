/**
 * Freelancer Bot — Paylaşılan Utility Fonksiyonları
 * scanner.js, bidder.js ve server.js bu modülü kullanır.
 * Tek kaynak = tek değişiklik yeterli.
 * 
 * NOT: Bu modül ai.js'e bağımlı DEĞİL — circular dependency riski yok.
 */
const config = require('./config');

/**
 * Portfolio-Proje matching — projenin açıklamasına en uygun portfolio projesini bul
 * ai.js'deki getMatchedPortfolioContext ile aynı mantık ama bağımsız.
 */
function getMatchedPortfolioContext(match) {
  if (match.matchedPortfolio && match.matchedPortfolio.summary) {
    return {
      name: match.matchedPortfolio.name,
      summary: match.matchedPortfolio.summary,
    };
  }

  const desc = (match.description || '').toLowerCase();
  const title = (match.title || '').toLowerCase();
  const fullText = `${title} ${desc}`;

  let bestMatch = null;
  let bestScore = 0;

  for (const [key, portfolio] of Object.entries(config.PORTFOLIO)) {
    let matchCount = 0;
    for (const keyword of portfolio.keywords) {
      if (fullText.includes(keyword)) {
        matchCount++;
      }
    }
    if (matchCount > bestScore) {
      bestScore = matchCount;
      bestMatch = portfolio;
    }
  }

  if (bestMatch && bestScore >= 2) {
    return { name: bestMatch.name, summary: bestMatch.summary };
  }

  return {
    name: 'Multiple Production Systems',
    summary: 'three live production systems: a real-time fintech payment gateway, an AI WhatsApp support agent, and a corporate CMS platform — all currently serving real users',
  };
}

// Döviz kurları (yaklaşık, USD'ye çevirmek için)
const EXCHANGE_RATES = {
  USD: 1, EUR: 1.08, GBP: 1.26, AUD: 0.65, CAD: 0.74,
  INR: 0.012, BRL: 0.20, SGD: 0.74, HKD: 0.13, NZD: 0.60,
};

/**
 * Agresif Bid Bütçe Stratejisi
 * 
 * YENİ HESAP = review toplama öncelikli.
 * Budget MIN'e yakın bid at. Müşteri 10 bid görünce,
 * 0 review'lu hesabı seçmesi için fiyat avantajı şart.
 * 
 * İlk 5 iş 5 yıldız review = sonraki 90 bid'in 10x etkili.
 */
function calculateBidAmount(match) {
  const budgetMin = match.budgetMin || 0;
  const budgetMax = match.budgetMax || 0;
  const budgetUSD = match.budgetUSD || 0;

  let bidAmount;

  if (budgetUSD <= 300) {
    // $100-300: MIN'e yapış — review toplama modu
    // budgetMin + %0~10 margin
    bidAmount = Math.round(budgetMin * (1.0 + Math.random() * 0.10));
  } else if (budgetUSD <= 500) {
    // $300-500: MIN + küçük margin
    // budgetMin + %5~15 margin
    bidAmount = Math.round(budgetMin * (1.05 + Math.random() * 0.10));
  } else if (budgetUSD <= 1000) {
    // $500-1000: Alt çeyreğe bid
    // budgetMin + (range * %15~25)
    const range = budgetMax - budgetMin;
    bidAmount = Math.round(budgetMin + range * (0.15 + Math.random() * 0.10));
  } else {
    // $1000+: Alt üçte birlik
    // budgetMin + (range * %25~35)
    const range = budgetMax - budgetMin;
    bidAmount = Math.round(budgetMin + range * (0.25 + Math.random() * 0.10));
  }

  // Clamp to budget range
  bidAmount = Math.max(bidAmount, budgetMin);
  bidAmount = Math.min(bidAmount, budgetMax);
  return bidAmount;
}

/**
 * Proje karmaşıklığına göre teslim süresi (gün)
 *
 * Simple  (bug fix, script, single API)         = 1 gün
 * Medium  (dashboard, CRUD, bot, scraper)        = 3 gün
 * Complex (multi-service, payment, SaaS, platform) = 5 gün
 *
 * Bütçe sadece tiebreaker olarak kullanılır.
 */
function calculatePeriod(match) {
  const desc = (match.description || '').toLowerCase();
  const title = (match.title || '').toLowerCase();
  const fullText = `${title} ${desc}`;
  const budgetUSD = match.budgetUSD || 0;

  // --- Complex sinyaller (3-5 gün) ---
  const complexSignals = [
    'payment gateway', 'payment system', 'payment integration',
    'multi-service', 'microservice', 'micro service',
    'saas', 'platform', 'marketplace',
    'e-commerce', 'ecommerce', 'online store',
    'full stack', 'fullstack', 'end-to-end',
    'real-time', 'realtime', 'websocket',
    'multi-tenant', 'enterprise', 'erp', 'crm',
    'authentication system', 'auth system', 'sso',
    'ai agent', 'llm pipeline', 'rag system',
  ];

  // --- Medium sinyaller (2-3 gün) ---
  const mediumSignals = [
    'dashboard', 'admin panel', 'admin dashboard',
    'crud', 'rest api', 'graphql api',
    'bot', 'chatbot', 'telegram bot', 'discord bot',
    'scraper', 'crawler', 'web scraping',
    'automation', 'workflow', 'n8n', 'zapier',
    'landing page', 'website', 'web app',
    'integration', 'webhook', 'api integration',
    'backend', 'frontend', 'full page',
  ];

  // --- Simple sinyaller (1 gün) ---
  const simpleSignals = [
    'bug fix', 'bugfix', 'fix the bug', 'fix an error', 'fix issue',
    'fix a bug', 'debug', 'debugging',
    'small script', 'simple script', 'quick script',
    'single endpoint', 'one endpoint', 'one api',
    'small change', 'minor change', 'minor update',
    'quick task', 'simple task', 'small task',
    'convert ', 'parse ', 'extract data',
  ];

  const isComplex = complexSignals.some(s => fullText.includes(s));
  const isMedium  = mediumSignals.some(s => fullText.includes(s));
  const isSimple  = simpleSignals.some(s => fullText.includes(s));

  // Önce keyword sinyalleri, bütçe tiebreaker
  if (isComplex) return 5;
  if (isSimple && !isMedium) return 1;
  if (isMedium) return 3;

  // Keyword yoksa bütçeye bak
  if (budgetUSD >= 800) return 5;
  if (budgetUSD >= 200) return 3;
  return 1;
}

/**
 * Period'a göre insan-okunur teslim süresi (AI prompt ve bid text için)
 */
function getDeliveryTimeframe(period) {
  if (period <= 1) return 'within 24 hours';
  if (period <= 2) return 'within 2 days';
  if (period <= 3) return 'within 3 days';
  if (period <= 5) return 'within 5 days';
  return 'within a week';
}


/**
 * Fallback bid text — AI yoksa veya hata verirse kullanılır.
 * Period'a göre dinamik teslim süresi.
 */
function generateFallbackBidText(match, customNotes = '') {
  const desc = (match.description || '').toLowerCase();
  const portfolio = getMatchedPortfolioContext(match);
  const period = match.suggestedPeriod || match.bidPeriod || calculatePeriod(match);
  const deliveryTimeframe = getDeliveryTimeframe(period);

  const highlights = [];

  if (desc.includes('api') || desc.includes('backend') || desc.includes('rest')) {
    highlights.push('designing and building robust REST APIs');
  }
  if (desc.includes('automat') || desc.includes('n8n') || desc.includes('workflow') || desc.includes('zapier')) {
    highlights.push('building production-grade automation workflows with n8n');
  }
  if (desc.includes('ai') || desc.includes('chatbot') || desc.includes('bot') || desc.includes('llm') || desc.includes('gpt')) {
    highlights.push('building AI-powered agents and chatbots');
  }
  if (desc.includes('react') || desc.includes('next.js') || desc.includes('nextjs') || desc.includes('frontend') || desc.includes('dashboard')) {
    highlights.push('building modern web interfaces with React.js and Next.js');
  }
  if (desc.includes('full stack') || desc.includes('fullstack') || desc.includes('web app') || desc.includes('saas')) {
    highlights.push('end-to-end full-stack development');
  }
  if (desc.includes('payment') || desc.includes('stripe') || desc.includes('fintech')) {
    highlights.push('payment system integration');
  }
  if (desc.includes('scrap') || desc.includes('crawl') || desc.includes('data extract')) {
    highlights.push('building reliable web scrapers and data pipelines');
  }

  if (highlights.length === 0) {
    highlights.push('building clean, production-grade web applications');
  }

  // Proje spesifik hook
  let hook = '';
  if (match.description && match.description.length > 50) {
    const firstSentence = match.description.split(/[.!?\n]/)[0].trim();
    if (firstSentence.length > 20 && firstSentence.length < 180) {
      hook = ` I noticed you're looking to ${firstSentence.charAt(0).toLowerCase() + firstSentence.slice(1).replace(/^I('m| am| need| want|'d like to) /, '')}.`;
    }
  }

  let customSection = '';
  if (customNotes && customNotes.trim()) {
    customSection = `\n\n${customNotes.trim()}`;
  }

  return `Hi!${hook}

I specialize in ${highlights.slice(0, 2).join(' and ')}. I've recently built ${portfolio.summary} — directly relevant to what you need.

I can start immediately and deliver ${deliveryTimeframe}. Let's discuss your requirements — I'd love to help bring this to life.${customSection}`;
}

// Bid arası bekleme süresi (ms)
const BID_RATE_LIMIT_MS = 1500; // 1.5 saniye — Freelancer API 1req/s, 50% margin

module.exports = {
  EXCHANGE_RATES,
  calculateBidAmount,
  calculatePeriod,
  getDeliveryTimeframe,
  generateFallbackBidText,
  getMatchedPortfolioContext,
  BID_RATE_LIMIT_MS,
};
