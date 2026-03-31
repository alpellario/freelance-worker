/**
 * Freelancer Bot — Telegram Bildirim Modülü
 *
 * Kullanım:
 *   1. Bot'a Telegram'dan /start yaz
 *   2. node telegram.js setup → chat ID otomatik kaydedilir
 *   3. Sonraki bid'lerde bildirim otomatik gelir
 */
require('dotenv').config();
const https = require('https');
const fs = require('fs');
const path = require('path');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const BIDS_FILE = path.join(__dirname, 'bids.json');

// Chat ID: .env'den veya runtime'da kaydedilmiş
let chatId = process.env.TELEGRAM_CHAT_ID || null;

// ─── Core API ────────────────────────────────────────────────────────────────

function apiRequest(method, body = {}) {
  return new Promise((resolve, reject) => {
    if (!BOT_TOKEN) return resolve({ ok: false, error: 'No token' });

    const bodyStr = JSON.stringify(body);
    const options = {
      hostname: 'api.telegram.org',
      path: `/bot${BOT_TOKEN}/${method}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve({ ok: false }); }
      });
    });

    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.setTimeout(10000, () => { req.destroy(); resolve({ ok: false, error: 'timeout' }); });
    req.write(bodyStr);
    req.end();
  });
}

// ─── Chat ID Setup ───────────────────────────────────────────────────────────

async function setupChatId() {
  console.log('🔍 Bot\'a henüz mesaj attın mı? Atmadıysan önce /start yaz...');
  console.log('🔄 Telegram\'dan güncelleme bekleniyor...');

  const result = await apiRequest('getUpdates', { limit: 10, timeout: 30 });
  if (!result.ok || !result.result?.length) {
    console.log('❌ Güncelleme bulunamadı. Lütfen bot\'a /start mesajı at ve tekrar dene.');
    return null;
  }

  const update = result.result[result.result.length - 1];
  const id = update.message?.chat?.id || update.callback_query?.message?.chat?.id;

  if (!id) {
    console.log('❌ Chat ID bulunamadı. Bot\'a /start yaz ve tekrar dene.');
    return null;
  }

  // .env'e kaydet
  const envPath = path.join(__dirname, '.env');
  let envContent = fs.readFileSync(envPath, 'utf-8');
  if (envContent.includes('TELEGRAM_CHAT_ID=""')) {
    envContent = envContent.replace('TELEGRAM_CHAT_ID=""', `TELEGRAM_CHAT_ID="${id}"`);
  } else if (envContent.includes('TELEGRAM_CHAT_ID=')) {
    envContent = envContent.replace(/TELEGRAM_CHAT_ID=.*/, `TELEGRAM_CHAT_ID="${id}"`);
  } else {
    envContent += `\nTELEGRAM_CHAT_ID="${id}"\n`;
  }
  fs.writeFileSync(envPath, envContent);
  chatId = String(id);

  console.log(`✅ Chat ID bulundu ve .env'e kaydedildi: ${id}`);
  await sendMessage('✅ <b>Freelancer Bot bağlandı!</b>\n\nArtık her bid atıldığında buraya bildirim gelecek.');
  return id;
}

// ─── Telegram HTML Template ──────────────────────────────────────────────────

function buildBidNotification(match, bidResult) {
  const {
    title, url, budgetMin, budgetMax, currency,
    bidCount, matchedSkills = [], score, reasons = [],
    projectAgeMinutes, isUrgent, urgencyHits = [],
    isSweetSpot, matchedPortfolio,
  } = match;

  const {
    bidAmount, bidPeriod, bidText, bidAt,
  } = bidResult;

  // Bid yazısının ilk 200 karakteri
  const bidPreview = (bidText || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .slice(0, 220)
    .trim() + (bidText?.length > 220 ? '…' : '');

  // Skill listesi (maks 4)
  const skills = matchedSkills.slice(0, 4).join(', ');

  // Öne çıkan sinyaller (icon'lu, maks 3)
  const highlights = reasons.slice(0, 3).join('  ·  ');

  // Yaş
  let freshness = '';
  if (projectAgeMinutes !== null && projectAgeMinutes !== undefined) {
    if (projectAgeMinutes < 60) freshness = `${projectAgeMinutes}dk önce`;
    else freshness = `${Math.floor(projectAgeMinutes / 60)}s önce`;
  }

  // Zaman
  const bidTime = bidAt ? new Date(bidAt).toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }) : new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });

  const lines = [
    `<b>BID ATILDI</b>`,
    ``,
    `<b><a href="${url}">${escapeHtml(title)}</a></b>`,
    ``,
    `<b>Bütçe:</b> ${budgetMin}–${budgetMax} ${currency}  |  <b>Teklifim:</b> ${bidAmount} ${currency}`,
    `<b>Teslim:</b> ${bidPeriod} gün  |  <b>Rakip:</b> ${bidCount || 0} bid`,
    skills ? `<b>Skill:</b> ${skills}` : null,
    `<b>Puan:</b> ${score}${isSweetSpot ? '  · Sweet spot' : ''}${isUrgent ? '  · Acil' : ''}`,
    highlights ? `<i>${highlights}</i>` : null,
    freshness ? `<i>${freshness}</i>` : null,
    matchedPortfolio ? `<i>Portfolio: ${escapeHtml(matchedPortfolio.name)}</i>` : null,
    ``,
    `<blockquote>${bidPreview}</blockquote>`,
    ``,
    `<code>${bidTime}</code>`,
  ].filter(l => l !== null);


  return lines.join('\n');
}

function escapeHtml(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ─── Public API ──────────────────────────────────────────────────────────────

async function sendMessage(text) {
  const cid = chatId || process.env.TELEGRAM_CHAT_ID;
  if (!cid || !BOT_TOKEN) return;

  return apiRequest('sendMessage', {
    chat_id: cid,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
  });
}

/**
 * Bid atıldıktan sonra çağrılır.
 * Hem Telegram bildirim gönderir hem bids.json'a kaydeder.
 */
async function notifyBidPlaced(match, bidResult) {
  // 1. Telegram bildirimi
  try {
    const msg = buildBidNotification(match, bidResult);
    await sendMessage(msg);
  } catch (e) {
    console.error('Telegram notify error:', e.message);
  }

  // 2. bids.json'a kaydet
  saveBidToHistory(match, bidResult);
}

function saveBidToHistory(match, bidResult) {
  let history = [];
  try {
    if (fs.existsSync(BIDS_FILE)) {
      history = JSON.parse(fs.readFileSync(BIDS_FILE, 'utf-8'));
    }
  } catch (e) {}

  history.unshift({
    id: match.id,
    title: match.title,
    url: match.url,
    score: match.score,
    budgetMin: match.budgetMin,
    budgetMax: match.budgetMax,
    currency: match.currency,
    bidCount: match.bidCount,
    matchedSkills: match.matchedSkills,
    isUrgent: match.isUrgent,
    isSweetSpot: match.isSweetSpot,
    matchedPortfolio: match.matchedPortfolio?.key || null,
    bidAmount: bidResult.bidAmount,
    bidPeriod: bidResult.bidPeriod,
    bidText: bidResult.bidText,
    bidId: bidResult.bidId || null,
    bidAt: bidResult.bidAt || new Date().toISOString(),
  });

  fs.writeFileSync(BIDS_FILE, JSON.stringify(history, null, 2));
}

function getBidHistory() {
  try {
    if (fs.existsSync(BIDS_FILE)) {
      return JSON.parse(fs.readFileSync(BIDS_FILE, 'utf-8'));
    }
  } catch (e) {}
  return [];
}

module.exports = {
  sendMessage,
  notifyBidPlaced,
  getBidHistory,
  setupChatId,
};

// ─── CLI: node telegram.js setup ─────────────────────────────────────────────

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === 'setup') {
    setupChatId().then(id => {
      if (id) process.exit(0);
      else process.exit(1);
    });
  } else {
    console.log('Kullanım: node telegram.js setup');
  }
}
