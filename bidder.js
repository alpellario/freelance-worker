const fs = require('fs');
const path = require('path');
const FreelancerAPI = require('./api');
const config = require('./config');
const { generateBidWithAI, hasAiEnabled } = require('./ai');
const { calculateBidAmount, calculatePeriod, generateFallbackBidText, BID_RATE_LIMIT_MS } = require('./utils');

const MATCHES_FILE = path.join(__dirname, 'matches.json');
const BID_LOG_FILE = path.join(__dirname, 'bids.log');
const api = new FreelancerAPI();

function logBid(msg) {
  const ts = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const line = `[${ts}] ${msg}`;
  console.log(line);
  fs.appendFileSync(BID_LOG_FILE, line + '\n');
}

async function main() {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║   💰 FREELANCER BID ATICI v2.1 — Cerrahi Mod            ║');
  console.log(`║   AI: ${hasAiEnabled ? '✅ AKTİF (' + (config.AI_MODEL || 'gpt-4o') + ')' : '❌ KAPALI (fallback)'}                ║`);
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');

  if (!fs.existsSync(MATCHES_FILE)) {
    logBid('❌ matches.json bulunamadı. Önce scanner\'ı çalıştır: npm run scan');
    return;
  }

  const matches = JSON.parse(fs.readFileSync(MATCHES_FILE, 'utf-8'));
  const unbid = matches.filter(m => !m.bidPlaced);

  logBid(`📋 ${matches.length} toplam match, ${unbid.length} bid atılmamış.`);

  if (unbid.length === 0) {
    logBid('✅ Tüm uygun projelere bid atılmış!');
    return;
  }

  unbid.sort((a, b) => b.score - a.score);

  let successCount = 0;
  let failCount = 0;

  for (const match of unbid) {
    logBid('');
    logBid(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    logBid(`📌 [${match.id}] ${match.title}`);
    logBid(`   💰 Bütçe: ${match.budgetMin}-${match.budgetMax} ${match.currency} (~$${(match.budgetUSD || 0).toFixed(0)})`);
    logBid(`   📊 Puan: ${match.score} | 🔧 ${match.matchedSkills.join(', ')}`);
    if (match.isUrgent) logBid(`   🚨 ACİL: ${(match.urgencyHits || []).join(', ')}`);
    if (match.matchedPortfolio) logBid(`   📂 Portfolio: ${match.matchedPortfolio.name}`);

    const bidAmount = calculateBidAmount(match);
    const period = calculatePeriod(match);
    match.suggestedPeriod = period; // AI prompt'un delivery timeframe kullanması için

    let bidText;
    if (hasAiEnabled) {
      try {
        logBid(`   🤖 AI bid yazılıyor...`);
        bidText = await generateBidWithAI(match, '', bidAmount);
        logBid(`   ✅ AI bid hazır (${bidText.split(' ').length} kelime)`);
      } catch (e) {
        logBid(`   ❌ AI hata — bu proje atlanıyor: ${e.message}`);
        match.bidError = `AI error: ${e.message}`;
        failCount++;
        continue;
      }
    } else {
      logBid(`   ❌ AI Key yok — bid atılamaz, atlıyorum.`);
      failCount++;
      continue;
    }

    logBid(`   💵 Bid: ${bidAmount} ${match.currency} | ⏱️ ${period} gün`);
    logBid(`   📝 Bid (${bidText.split(' ').length} kelime):`);
    logBid(`   ${bidText.split('\n').join('\n   ')}`);

    try {
      const result = await api.placeBid(match.id, bidAmount, period, bidText);

      if (result.status === 'success') {
        logBid(`   ✅ BID BAŞARILI! ID: ${result.result?.id || 'N/A'}`);
        match.bidPlaced = true;
        match.bidAt = new Date().toISOString();
        match.bidAmount = bidAmount;
        match.bidPeriod = period;
        match.bidText = bidText;
        successCount++;
      } else {
        const errMsg = result.message || result.error_code || JSON.stringify(result).slice(0, 200);
        logBid(`   ❌ BID HATA: ${errMsg}`);
        match.bidError = errMsg;
        failCount++;
      }
    } catch (err) {
      logBid(`   ❌ BID EXCEPTION: ${err.message}`);
      match.bidError = err.message;
      failCount++;
    }

    fs.writeFileSync(MATCHES_FILE, JSON.stringify(matches, null, 2));
    await new Promise(r => setTimeout(r, BID_RATE_LIMIT_MS));
  }

  logBid('');
  logBid('═══════════════════════════════════════════════════════');
  logBid(`📊 Sonuç: ${successCount} başarılı, ${failCount} başarısız`);
  logBid('═══════════════════════════════════════════════════════');
}

main().catch(err => {
  logBid(`💥 Kritik hata: ${err.message}`);
  process.exit(1);
});
