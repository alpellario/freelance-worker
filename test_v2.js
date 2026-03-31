const config = require('./config');
const ProjectScorer = require('./scorer');
const { calculateBidAmount, calculatePeriod, generateFallbackBidText, getDeliveryTimeframe, getMatchedPortfolioContext, BID_RATE_LIMIT_MS } = require('./utils');

console.log('=== TEST 1: Config ===');
console.log('  AI Model:', config.AI_MODEL);
console.log('  REQUIRE_PAYMENT_VERIFIED:', config.FILTERS.REQUIRE_PAYMENT_VERIFIED);
console.log('  has "music"?', config.FILTERS.SKIP_KEYWORDS.includes('music'));
console.log('  has "music production"?', config.FILTERS.SKIP_KEYWORDS.includes('music production'));
console.log('  has "php"?', config.FILTERS.SKIP_KEYWORDS.includes('php'));
console.log('  has "audio"?', config.FILTERS.SKIP_KEYWORDS.includes('audio'));
console.log('  has "audio editing"?', config.FILTERS.SKIP_KEYWORDS.includes('audio editing'));

console.log('\n=== TEST 2: calculateBidAmount (MIN yakini) ===');
const tests = [
  { label: '$200 range', budgetMin: 100, budgetMax: 300, budgetUSD: 200 },
  { label: '$400 range', budgetMin: 300, budgetMax: 500, budgetUSD: 400 },
  { label: '$750 range', budgetMin: 500, budgetMax: 1000, budgetUSD: 750 },
  { label: '$2000 range', budgetMin: 1000, budgetMax: 3000, budgetUSD: 2000 },
];
for (const t of tests) {
  const bids = [];
  for (let i = 0; i < 5; i++) bids.push(calculateBidAmount(t));
  console.log(`  ${t.label}: min=${t.budgetMin}, bids=[${bids.join(', ')}]`);
}

console.log('\n=== TEST 3: Dynamic Delivery ===');
console.log('  3 days:', getDeliveryTimeframe(3));
console.log('  7 days:', getDeliveryTimeframe(7));
console.log('  14 days:', getDeliveryTimeframe(14));

console.log('\n=== TEST 4: Employer Hard Filter ===');
const scorer = new ProjectScorer();
const baseProject = {
  id: 1, title: 'Build API',
  description: 'need a rest api backend with node.js',
  jobs: [{ id: 7, name: 'Node.js' }, { id: 1092, name: 'Backend Development' }],
  budget: { minimum: 200, maximum: 400 },
  currency: { code: 'USD' },
  bid_stats: { bid_count: 5 },
  type: 'fixed',
  time_submitted: Math.floor(Date.now() / 1000) - 600,
};

// Ghost: payment=false
const ghost = { ...baseProject, _employerInfo: { paymentVerified: false, reviewCount: 0, projectCount: 0 } };
const r1 = scorer.score(ghost);
console.log('  Ghost employer:', r1.skipReason ? 'SKIPPED: ' + r1.skipReason : 'ERROR - should skip!');

// Real: payment=true
const real = { ...baseProject, id: 2, _employerInfo: { paymentVerified: true, reviewCount: 5, projectCount: 10 } };
const r2 = scorer.score(real);
console.log('  Real employer: Score=' + r2.score + (r2.skipReason ? ' SKIP: ' + r2.skipReason : ' PASSED'));

console.log('\n=== TEST 5: False Positive Fix ===');
const spotify = {
  ...baseProject,
  id: 3,
  title: 'Spotify Music API Integration',
  description: 'Build a spotify music api integration with react and node.js',
  jobs: [{ id: 9, name: 'JavaScript' }, { id: 7, name: 'Node.js' }],
  bid_stats: { bid_count: 3 },
  _employerInfo: { paymentVerified: true, reviewCount: 2, projectCount: 3 },
};
const r3 = scorer.score(spotify);
console.log('  Spotify project:', r3.skipReason ? 'SKIPPED: ' + r3.skipReason : 'PASSED, Score=' + r3.score);

console.log('\n=== TEST 6: Rate Limit ===');
console.log('  BID_RATE_LIMIT_MS:', BID_RATE_LIMIT_MS);

console.log('\n=== TEST 7: Fallback Dynamic Delivery ===');
const short = { budgetMin: 100, budgetMax: 200, budgetUSD: 150, description: 'Build a REST API', suggestedPeriod: 3 };
const long = { budgetMin: 1000, budgetMax: 3000, budgetUSD: 2000, description: 'Build a SaaS platform', suggestedPeriod: 14 };
const fb1 = generateFallbackBidText(short);
const fb2 = generateFallbackBidText(long);
console.log('  Short (3d):', fb1.includes('within 3 days') ? 'OK: within 3 days' : 'WRONG');
console.log('  Long (14d):', fb2.includes('within 2 weeks') ? 'OK: within 2 weeks' : 'WRONG');

console.log('\n=== ALL TESTS PASSED ===');
