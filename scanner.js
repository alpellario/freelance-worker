const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const FreelancerAPI = require('./api');
const { parseEmployerInfo } = require('./api');
const ProjectScorer = require('./scorer');
const config = require('./config');
const { generateBidWithAI, hasAiEnabled } = require('./ai');
const { calculateBidAmount, calculatePeriod, generateFallbackBidText, BID_RATE_LIMIT_MS } = require('./utils');
const { notifyBidPlaced } = require('./telegram');

// --- State ---
const STATE_FILE = path.join(__dirname, '.seen_projects.json');
const LOG_FILE = path.join(__dirname, 'scanner.log');
const MATCHES_FILE = path.join(__dirname, 'matches.json');

let seenProjectIds = new Set();
let allMatches = [];

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
      seenProjectIds = new Set(data.seenIds || []);
      log(`📂 ${seenProjectIds.size} daha önce görülmüş proje yüklendi.`);
    }
  } catch (e) {
    log(`⚠️ State yüklenemedi: ${e.message}`);
  }

  try {
    if (fs.existsSync(MATCHES_FILE)) {
      allMatches = JSON.parse(fs.readFileSync(MATCHES_FILE, 'utf-8'));
      log(`📂 ${allMatches.length} önceki match yüklendi.`);
    }
  } catch (e) {
    allMatches = [];
  }
}

function saveState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify({
    seenIds: [...seenProjectIds],
    lastUpdate: new Date().toISOString(),
  }));
  fs.writeFileSync(MATCHES_FILE, JSON.stringify(allMatches, null, 2));
}

function log(msg) {
  const ts = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const line = `[${ts}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, line + '\n');
}

function notify(title, message, sound = 'default') {
  try {
    const escapedTitle = title.replace(/"/g, '\\"').replace(/'/g, "'");
    const escapedMsg = message.replace(/"/g, '\\"').replace(/'/g, "'").replace(/\n/g, ' ');
    execSync(`osascript -e 'display notification "${escapedMsg}" with title "${escapedTitle}" sound name "${sound}"'`);
  } catch (e) {}
}

function playAlert() {
  try { execSync('afplay /System/Library/Sounds/Glass.aiff &'); } catch (e) {}
}

// --- Ana Tarama ve Bid ---
const api = new FreelancerAPI();
const scorer = new ProjectScorer();
const AUTO_BID = process.argv.includes('--auto');

async function placeBidsForMatches(newMatches) {
  let successCount = 0;
  let failCount = 0;

  for (const match of newMatches) {
    const bidAmount = calculateBidAmount(match);
    const period = calculatePeriod(match);

    let bidText;
    if (hasAiEnabled) {
      try {
        bidText = await generateBidWithAI(match, '', bidAmount);
        log(`   🤖 AI bid yazısı (${bidText.split(' ').length} kelime)`);
      } catch (e) {
        log(`   ❌ AI hata — bu proje atlanıyor: ${e.message}`);
        failCount++;
        continue;
      }
    } else {
      log(`   ❌ AI Key yok — bid atılamaz, atlıyorum.`);
      failCount++;
      continue;
    }

    log(`   💵 Bid: ${bidAmount} ${match.currency} | ⏱️ ${period} gün`);

    try {
      const result = await api.placeBid(match.id, bidAmount, period, bidText);

      if (result.status === 'success') {
        log(`   ✅ BID BAŞARILI! ID: ${result.result?.id || 'N/A'}`);
        match.bidPlaced = true;
        match.bidAt = new Date().toISOString();
        match.bidAmount = bidAmount;
        match.bidPeriod = period;
        match.bidText = bidText;
        successCount++;
        notify('✅ Bid Atıldı!', `${match.title} — ${bidAmount} ${match.currency}`, 'Glass');
        // Telegram bildirimi + bids.json kaydı
        notifyBidPlaced(match, {
          bidAmount, bidPeriod: period, bidText,
          bidId: result.result?.id || null,
          bidAt: match.bidAt,
        }).catch(() => {});
      } else {
        const errMsg = result.message || result.error_code || JSON.stringify(result).slice(0, 200);
        log(`   ❌ BID HATA: ${errMsg}`);
        match.bidError = errMsg;
        failCount++;
      }
    } catch (err) {
      log(`   ❌ BID EXCEPTION: ${err.message}`);
      match.bidError = err.message;
      failCount++;
    }

    await new Promise(r => setTimeout(r, BID_RATE_LIMIT_MS));
  }

  return { successCount, failCount };
}

async function scan() {
  log('🔍 Tarama başlıyor...');

  try {
    const allSkillIds = [
      ...Object.keys(config.MY_CORE_SKILLS).map(Number),
      ...Object.keys(config.MY_SECONDARY_SKILLS).map(Number),
    ];

    const response = await api.getActiveProjects(allSkillIds, config.MAX_RESULTS);
    if (!response.result?.projects) {
      log('❌ API yanıtında proje bulunamadı.');
      return;
    }

    const projects = response.result.projects;
    const usersMap = response.result.users || {};
    log(`📋 ${projects.length} aktif proje bulundu.`);

    const newProjects = projects.filter(p => !seenProjectIds.has(p.id));
    log(`🆕 ${newProjects.length} yeni proje.`);

    if (newProjects.length === 0) {
      log('💤 Yeni proje yok, bekliyorum...');
      return;
    }

    // Employer bilgisini projelere ekle
    for (const p of newProjects) {
      p._employerInfo = parseEmployerInfo(p, usersMap);
    }

    const { scored, skipped } = scorer.analyze(newProjects);
    for (const p of newProjects) seenProjectIds.add(p.id);

    log(`✅ ${scored.length} uygun proje | ❌ ${skipped.length} elendi`);

    if (scored.length > 0) {
      const newMatches = scored.map(s => ({
        id: s.project.id,
        title: s.project.title,
        score: s.score,
        budgetUSD: s.budgetUSD,
        budgetMin: s.project.budget?.minimum || 0,
        budgetMax: s.project.budget?.maximum || 0,
        currency: s.project.currency?.code || 'USD',
        type: s.project.type,
        bidCount: s.project.bid_stats?.bid_count || 0,
        matchedSkills: s.matchedSkills,
        coreMatchCount: s.coreMatchCount,
        reasons: s.reasons,
        description: s.project.description,
        jobs: (s.project.jobs || []).map(j => j.name),
        url: `https://www.freelancer.com/projects/${s.project.seo_url || s.project.id}`,
        foundAt: new Date().toISOString(),
        bidPlaced: false,
        projectAgeMinutes: s.projectAgeMinutes,
        freshnessScore: s.freshnessScore,
        matchedPortfolio: s.matchedPortfolio ? {
          key: s.matchedPortfolio.key,
          name: s.matchedPortfolio.name,
          summary: s.matchedPortfolio.summary,
          keywordHits: s.matchedPortfolio.keywordHits,
        } : null,
        isUrgent: s.isUrgent,
        urgencyHits: s.urgencyHits,
        isSweetSpot: s.isSweetSpot,
        employerInfo: s.project._employerInfo || null,
      }));

      allMatches.push(...newMatches);

      log('');
      log('🎯 ═══════════════════════════════════════════════════════');
      log(`🎯 ${newMatches.length} YENİ UYGUN PROJE BULUNDU!`);
      log('🎯 ═══════════════════════════════════════════════════════');

      for (const m of newMatches) {
        const suggestedBid = calculateBidAmount(m);
        log('');
        log(`  📌 [${m.id}] ${m.title}`);
        log(`     💰 Bütçe: ${m.budgetMin}-${m.budgetMax} ${m.currency} (~$${m.budgetUSD.toFixed(0)}) → Bid: ${suggestedBid}`);
        log(`     📊 Puan: ${m.score} | 👥 Bid: ${m.bidCount} | 📁 ${m.type}`);
        log(`     🔧 ${m.matchedSkills.join(', ')}`);
        log(`     📝 ${m.reasons.join(' | ')}`);
        if (m.isUrgent) log(`     🚨 ACİL: ${m.urgencyHits.join(', ')}`);
        if (m.matchedPortfolio) log(`     📂 Portfolio: ${m.matchedPortfolio.name}`);
        if (m.employerInfo?.paymentVerified) log(`     ✅ Payment Verified`);
        if (m.projectAgeMinutes !== null) log(`     ⏱️ ${m.projectAgeMinutes}dk önce`);
        log(`     🔗 ${m.url}`);
      }
      log('');

      const topProject = newMatches[0];
      if (AUTO_BID) {
        const minScore = config.FILTERS.AUTO_BID_MIN_SCORE;
        const bidWorthy = newMatches.filter(m => m.score >= minScore);
        const dashboardOnly = newMatches.filter(m => m.score < minScore);

        if (dashboardOnly.length > 0) {
          log(`📋 ${dashboardOnly.length} proje puan eşiği altında (< ${minScore}) — sadece dashboard'a eklendi, bid atılmadı.`);
          for (const m of dashboardOnly) log(`   ⏭️  [${m.score}] ${m.title}`);
        }

        if (bidWorthy.length > 0) {
          notify(`🎯 ${bidWorthy.length} Yeni İlan — Bid Atılıyor!`, `${bidWorthy[0].title} — $${bidWorthy[0].budgetUSD.toFixed(0)}`, 'Glass');
          log(`🤖 AUTO-BID aktif — ${bidWorthy.length} proje için bid atılıyor (puan ≥ ${minScore})...`);
          const { successCount, failCount } = await placeBidsForMatches(bidWorthy);
          log(`📊 Bid sonuç: ${successCount} başarılı, ${failCount} başarısız`);
        } else {
          log(`⚠️  Tüm projeler puan eşiği altında (< ${minScore}), bid atılmadı.`);
          notify(`📋 ${newMatches.length} İlan Eklendi`, `Puan eşiği altında — dashboard'dan kontrol et`, 'Glass');
        }
      } else {
        notify(`🎯 ${newMatches.length} Yeni Uygun İlan!`, `${topProject.title} — $${topProject.budgetUSD.toFixed(0)}`, 'Glass');
        log('ℹ️  Bid atmak için: npm run bid');
      }


      playAlert();
    }

    saveState();
    log(`📊 Görülen: ${seenProjectIds.size} | Match: ${allMatches.length}`);
  } catch (err) {
    log(`❌ Tarama hatası: ${err.message}`);
  }
}

// --- Başlat ---
async function main() {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║   🚀 FREELANCER TARAYICI v2.1 — Cerrahi Mod             ║');
  console.log(`║   Mod: ${AUTO_BID ? '🤖 OTOMATİK BID' : '👀 SADECE İZLE'}                           ║`);
  console.log(`║   AI: ${hasAiEnabled ? '✅ AKTİF (' + (config.AI_MODEL || 'gpt-4o') + ')' : '❌ KAPALI'}                   ║`);
  console.log(`║   Poll: ${config.POLL_INTERVAL_MS / 1000}s | MaxBid: ${config.FILTERS.MAX_BID_COUNT} | Limit: ${config.MAX_RESULTS}        ║`);
  console.log(`║   Employer Filter: ${config.FILTERS.REQUIRE_PAYMENT_VERIFIED ? '✅ Payment Verified Only' : '❌ OFF'}       ║`);
  console.log('║   Ctrl+C ile durdurabilirsin                             ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');

  loadState();
  await scan();

  setInterval(async () => { await scan(); }, config.POLL_INTERVAL_MS);
  log(`⏰ Sonraki tarama ${config.POLL_INTERVAL_MS / 1000}s sonra...`);
}

process.on('SIGINT', () => {
  log('');
  log('🛑 Durduruluyor...');
  saveState();
  log(`📊 Final: ${seenProjectIds.size} proje, ${allMatches.length} match, ${allMatches.filter(m=>m.bidPlaced).length} bid.`);
  process.exit(0);
});

process.on('uncaughtException', (err) => { log(`💥 Hata: ${err.message}`); });

main();
