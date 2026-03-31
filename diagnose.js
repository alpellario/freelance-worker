require('dotenv').config();
const FreelancerAPI = require('./api');
const { parseEmployerInfo } = require('./api');
const ProjectScorer = require('./scorer');
const config = require('./config');

async function diagnose() {
  const api = new FreelancerAPI();
  console.log('\n=== SKIP REASON ANALİZİ ===\n');

  let projects;
  try {
    const skillIds = [
      ...Object.keys(config.MY_CORE_SKILLS),
      ...Object.keys(config.MY_SECONDARY_SKILLS),
    ].map(Number);
    const response = await api.getActiveProjects(skillIds, config.MAX_RESULTS);
    projects = response.result?.projects || [];
    const usersMap = response.result?.users || {};
    // Inject employer info immediately
    for (const p of projects) {
      if (!p._employerInfo) {
        p._employerInfo = parseEmployerInfo(p, usersMap);
      }
    }
  } catch (e) {
    console.log('API HATA:', e.message);
    return;
  }

  console.log('API den gelen proje sayisi:', projects.length);

  const scorer = new ProjectScorer();
  const reasons = {};
  const passed = [];

  for (const p of projects) {
    // Mock was here, removed.

    const result = scorer.score(p);
    if (result.skipReason) {
      // Kök nedeni al (ilk kelime grubu)
      const key = result.skipReason.split(':')[0].trim();
      reasons[key] = (reasons[key] || 0) + 1;
    } else {
      passed.push({ title: p.title, score: result.score, budget: result.budgetUSD });
    }
  }

  console.log('\nELENME SEBEPLERİ:');
  Object.entries(reasons)
    .sort((a, b) => b[1] - a[1])
    .forEach(([r, c]) => console.log('  ' + String(c).padStart(3) + 'x  ' + r));

  console.log('\nGEÇEN PROJELER:', passed.length);
  passed.sort((a, b) => b.score - a.score).slice(0, 5).forEach(p => {
    console.log('  [' + p.score + '] $' + p.budget.toFixed(0) + '  ' + p.title);
  });

  // Eğer payment verified sorunsa — payment verified olmayan kaç tane var?
  const unverified = projects.filter(p =>
    p._employerInfo?.paymentVerified === false ||
    p._employerInfo?.paymentVerified === null
  );
  console.log('\nPayment verified OLMAYAN:', unverified.length, '/', projects.length);
  const verified = projects.filter(p => p._employerInfo?.paymentVerified === true);
  console.log('Payment verified OLAN   :', verified.length, '/', projects.length);
  const unknown = projects.filter(p => p._employerInfo?.paymentVerified === null || p._employerInfo?.paymentVerified === undefined);
  console.log('Payment verified BILINMIYOR:', unknown.length, '/', projects.length);
}

diagnose();
