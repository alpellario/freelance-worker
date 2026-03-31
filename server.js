const express = require('express');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const FreelancerAPI = require('./api');
const { parseEmployerInfo } = require('./api');
const ProjectScorer = require('./scorer');
const config = require('./config');
const { generateBidWithAI, analyzeProjectWithAI, hasAiEnabled } = require('./ai');
const { calculateBidAmount, calculatePeriod, generateFallbackBidText, BID_RATE_LIMIT_MS } = require('./utils');
const { notifyBidPlaced, getBidHistory } = require('./telegram');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3000;
const MATCHES_FILE = path.join(__dirname, 'matches.json');
const STATE_FILE = path.join(__dirname, '.seen_projects.json');
const LOG_FILE = path.join(__dirname, 'scanner.log');

const api = new FreelancerAPI();
const scorer = new ProjectScorer();

// --- State ---
let seenProjectIds = new Set();
let allMatches = [];
let scannerRunning = false;
let autoBidEnabled = false;
let scanInterval = null;
let scanStats = { lastScan: null, totalScanned: 0, totalMatches: 0, totalBids: 0 };

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
      seenProjectIds = new Set(data.seenIds || []);
    }
  } catch (e) {}
  try {
    if (fs.existsSync(MATCHES_FILE)) {
      allMatches = JSON.parse(fs.readFileSync(MATCHES_FILE, 'utf-8'));
    }
  } catch (e) { allMatches = []; }
  scanStats.totalMatches = allMatches.length;
  scanStats.totalBids = allMatches.filter(m => m.bidPlaced).length;
  scanStats.totalScanned = seenProjectIds.size;
}

function saveState() {
  fs.writeFileSync(STATE_FILE, JSON.stringify({ seenIds: [...seenProjectIds], lastUpdate: new Date().toISOString() }));
  fs.writeFileSync(MATCHES_FILE, JSON.stringify(allMatches, null, 2));
}

function slog(msg) {
  const ts = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const line = `[${ts}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG_FILE, line + '\n');
}

function notify(title, message) {
  try {
    const t = title.replace(/"/g, '\\"').replace(/'/g, "'");
    const m = message.replace(/"/g, '\\"').replace(/'/g, "'").replace(/\n/g, ' ');
    execSync(`osascript -e 'display notification "${m}" with title "${t}" sound name "Glass"'`);
  } catch (e) {}
}

// --- Scanner ---
async function scan() {
  slog('🔍 Tarama başlıyor...');
  try {
    const allSkillIds = [
      ...Object.keys(config.MY_CORE_SKILLS).map(Number),
      ...Object.keys(config.MY_SECONDARY_SKILLS).map(Number),
    ];
    const response = await api.getActiveProjects(allSkillIds, config.MAX_RESULTS);
    if (!response.result?.projects) { slog('❌ API yanıtında proje yok.'); return; }

    const projects = response.result.projects;
    const usersMap = response.result.users || {};
    const newProjects = projects.filter(p => !seenProjectIds.has(p.id));
    slog(`📋 ${projects.length} proje, ${newProjects.length} yeni.`);

    if (newProjects.length === 0) { slog('💤 Yeni proje yok.'); return; }

    // Employer bilgisini projelere ekle
    for (const p of newProjects) {
      p._employerInfo = parseEmployerInfo(p, usersMap);
    }

    const { scored, skipped } = scorer.analyze(newProjects);
    for (const p of newProjects) seenProjectIds.add(p.id);

    scanStats.lastScan = new Date().toISOString();
    scanStats.totalScanned = seenProjectIds.size;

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
        suggestedBid: null,
        suggestedPeriod: null,
        bidText: null,
        customNotes: '',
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

      // Suggest amounts & generate bid text
      for (const m of newMatches) {
        m.suggestedBid = calculateBidAmount(m);
        m.suggestedPeriod = calculatePeriod(m);

        if (hasAiEnabled) {
          try {
            m.aiAnalysis = await analyzeProjectWithAI(m);
            m.bidText = await generateBidWithAI(m, '', m.suggestedBid);
          } catch(e) { 
            slog('AI Hatası: ' + e.message);
            m.bidText = null; // AI yazamadı — bid atılmayacak
            m.aiError = e.message;
          }
        } else {
          m.bidText = null;
        }
      }

      allMatches.push(...newMatches);
      scanStats.totalMatches = allMatches.length;

      slog(`🎯 ${newMatches.length} yeni uygun proje!`);
      for (const m of newMatches) {
        slog(`  📌 [${m.id}] ${m.title} — Puan: ${m.score} | $${m.budgetUSD.toFixed(0)} → Bid: ${m.suggestedBid} | ${m.bidCount} bid`);
      }

      notify(`🎯 ${newMatches.length} Yeni İlan!`, `${newMatches[0].title} — $${newMatches[0].budgetUSD.toFixed(0)}`);

      // Auto-bid
      if (autoBidEnabled) {
        const minScore = config.FILTERS.AUTO_BID_MIN_SCORE;
        const bidWorthy = newMatches.filter(m => m.score >= minScore);
        const dashboardOnly = newMatches.filter(m => m.score < minScore);

        if (dashboardOnly.length > 0) {
          slog(`📋 ${dashboardOnly.length} proje puan eşiği altında (< ${minScore}) — sadece dashboard'a eklendi.`);
        }

        slog(`🤖 Auto-bid aktif — ${bidWorthy.length} proje için bid atılıyor (puan ≥ ${minScore})...`);
        for (const m of bidWorthy) {
          try {
            if (hasAiEnabled && !m.bidText) {
              try { m.bidText = await generateBidWithAI(m, '', m.suggestedBid); } catch (e) {
                slog(`❌ AI hata — ${m.title} atlanıyor: ${e.message}`);
                continue;
              }
            }
            if (!m.bidText) {
              slog(`❌ AI metin yok — ${m.title} atlanıyor.`);
              continue;
            }

            const result = await api.placeBid(m.id, m.suggestedBid, m.suggestedPeriod, m.bidText);
            if (result.status === 'success') {
              m.bidPlaced = true;
              m.bidAt = new Date().toISOString();
              m.bidAmount = m.suggestedBid;
              m.bidPeriod = m.suggestedPeriod;
              scanStats.totalBids++;
              slog(`✅ Bid: ${m.title} — ${m.suggestedBid} ${m.currency}`);
              notify('✅ Bid Atıldı', `${m.title} — ${m.suggestedBid} ${m.currency}`);
              notifyBidPlaced(m, {
                bidAmount: m.suggestedBid, bidPeriod: m.suggestedPeriod,
                bidText: m.bidText, bidId: result.result?.id || null, bidAt: m.bidAt,
              }).catch(() => {});
            } else {
              m.bidError = result.message || JSON.stringify(result).slice(0, 200);
              slog(`❌ Bid hata: ${m.bidError}`);
            }
          } catch (e) { m.bidError = e.message; }
          await new Promise(r => setTimeout(r, BID_RATE_LIMIT_MS));
        }
      }

    }
    saveState();
    slog(`📊 Görülen: ${seenProjectIds.size} | Match: ${allMatches.length} | Bid: ${scanStats.totalBids}`);
  } catch (err) {
    slog(`❌ Hata: ${err.message}`);
  }
}

// --- API Endpoints ---

app.get('/api/status', (req, res) => {
  res.json({
    scannerRunning,
    autoBidEnabled,
    stats: scanStats,
    matchCount: allMatches.length,
    bidCount: allMatches.filter(m => m.bidPlaced).length,
    pendingCount: allMatches.filter(m => !m.bidPlaced).length,
    aiEnabled: hasAiEnabled,
    config: {
      pollInterval: config.POLL_INTERVAL_MS,
      maxBidCount: config.FILTERS.MAX_BID_COUNT,
      maxResults: config.MAX_RESULTS,
      aiModel: config.AI_MODEL || 'gpt-4o',
      requirePaymentVerified: config.FILTERS.REQUIRE_PAYMENT_VERIFIED,
        autoBidMinScore: config.FILTERS.AUTO_BID_MIN_SCORE,

    },
  });
});

app.get('/api/matches', (req, res) => {
  const sorted = [...allMatches].sort((a, b) => {
    if (!a.bidPlaced && b.bidPlaced) return -1;
    if (a.bidPlaced && !b.bidPlaced) return 1;
    return b.score - a.score;
  });
  res.json(sorted);
});

app.get('/api/matches/:id', (req, res) => {
  const m = allMatches.find(x => x.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Not found' });
  res.json(m);
});

app.post('/api/matches/:id/preview', async (req, res) => {
  const m = allMatches.find(x => x.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Not found' });
  try {
    const text = await generateBidWithAI(m, req.body.customNotes || '', m.suggestedBid);
    res.json({ bidText: text, wordCount: text.split(' ').length });
  } catch (e) {
    res.status(500).json({ error: 'AI bid yazamadı: ' + e.message });
  }
});

app.post('/api/matches/:id/preview-ai', async (req, res) => {
  const m = allMatches.find(x => x.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Not found' });
  if (!hasAiEnabled) return res.status(400).json({ error: 'OpenAI API key eksik.' });
  
  try {
    const text = await generateBidWithAI(m, req.body.customNotes || '', m.suggestedBid);
    m.bidText = text;
    saveState();
    res.json({ bidText: text, wordCount: text.split(' ').length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.patch('/api/matches/:id', async (req, res) => {
  const m = allMatches.find(x => x.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Not found' });
  if (req.body.customNotes !== undefined) m.customNotes = req.body.customNotes;
  if (req.body.suggestedBid !== undefined) m.suggestedBid = req.body.suggestedBid;
  if (req.body.suggestedPeriod !== undefined) m.suggestedPeriod = req.body.suggestedPeriod;
  if (req.body.customNotes !== undefined || req.body.regenerateBid) {
    if (hasAiEnabled) {
      try { m.bidText = await generateBidWithAI(m, m.customNotes, m.suggestedBid); } catch (e) { m.bidText = null; m.aiError = e.message; }
    } else { m.bidText = null; }
  }
  saveState();
  res.json(m);
});

app.post('/api/matches/:id/bid', async (req, res) => {
  const m = allMatches.find(x => x.id === parseInt(req.params.id));
  if (!m) return res.status(404).json({ error: 'Not found' });
  if (m.bidPlaced) return res.status(400).json({ error: 'Bid zaten atılmış' });

  const amount = req.body.amount || m.suggestedBid;
  const period = req.body.period || m.suggestedPeriod;
  let text = req.body.bidText || m.bidText;

  if (!text || req.body.useAI) {
    if (hasAiEnabled) {
      try { text = await generateBidWithAI(m, m.customNotes, amount); }
      catch (e) { return res.status(500).json({ error: 'AI bid yazamadı: ' + e.message }); }
    } else {
      return res.status(500).json({ error: 'AI Key yok — bid metni oluşturulamaz.' });
    }
  }

  try {
    const result = await api.placeBid(m.id, amount, period, text);
    if (result.status === 'success') {
      m.bidPlaced = true;
      m.bidAt = new Date().toISOString();
      m.bidAmount = amount;
      m.bidPeriod = period;
      m.bidText = text;
      m.bidId = result.result?.id;
      scanStats.totalBids++;
      saveState();
      slog(`✅ Manuel bid: ${m.title} — ${amount} ${m.currency}`);
      notifyBidPlaced(m, {
        bidAmount: amount, bidPeriod: period,
        bidText: text, bidId: m.bidId, bidAt: m.bidAt,
      }).catch(() => {});
      res.json({ success: true, bidId: result.result?.id, match: m });
    } else {
      const err = result.message || JSON.stringify(result).slice(0, 300);
      m.bidError = err;
      saveState();
      res.status(400).json({ error: err });
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/matches/:id', (req, res) => {
  allMatches = allMatches.filter(x => x.id !== parseInt(req.params.id));
  scanStats.totalMatches = allMatches.length;
  saveState();
  res.json({ success: true });
});

app.post('/api/scanner/toggle', (req, res) => {
  if (scannerRunning) {
    clearInterval(scanInterval);
    scanInterval = null;
    scannerRunning = false;
    slog('🛑 Scanner durduruldu.');
  } else {
    scannerRunning = true;
    scan();
    scanInterval = setInterval(scan, config.POLL_INTERVAL_MS);
    slog(`🚀 Scanner başlatıldı. Poll: ${config.POLL_INTERVAL_MS / 1000}s`);
  }
  res.json({ scannerRunning });
});

app.post('/api/autobid/toggle', (req, res) => {
  autoBidEnabled = !autoBidEnabled;
  slog(`🤖 Auto-bid: ${autoBidEnabled ? 'AÇIK' : 'KAPALI'}`);
  res.json({ autoBidEnabled });
});

app.post('/api/scanner/scan-now', async (req, res) => {
  await scan();
  res.json({ success: true, stats: scanStats });
});

// --- Dashboard HTML ---
app.use(express.static(path.join(__dirname, 'frontend/dist')));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'frontend/dist', 'index.html'));
});

// --- Start ---
loadState();
app.listen(PORT, () => {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log(`║   🚀 FREELANCER DASHBOARD v2.1 — http://localhost:${PORT}    ║`);
  console.log(`║   AI: ${hasAiEnabled ? '✅ ' + (config.AI_MODEL || 'gpt-4o') : '❌ KAPALI'}                              ║`);
  console.log(`║   Poll: ${config.POLL_INTERVAL_MS / 1000}s | MaxBid: ${config.FILTERS.MAX_BID_COUNT} | Limit: ${config.MAX_RESULTS}        ║`);
  console.log(`║   Employer Filter: ${config.FILTERS.REQUIRE_PAYMENT_VERIFIED ? '✅ Payment Verified' : '❌ OFF'}           ║`);
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');
});
