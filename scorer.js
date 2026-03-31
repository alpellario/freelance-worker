const config = require('./config');
const { EXCHANGE_RATES } = require('./utils');

class ProjectScorer {
  constructor() {
    this.coreSkillIds = new Set(Object.keys(config.MY_CORE_SKILLS).map(Number));
    this.secondarySkillIds = new Set(Object.keys(config.MY_SECONDARY_SKILLS).map(Number));
    this.allSkillIds = new Set([...this.coreSkillIds, ...this.secondarySkillIds]);
    this.allSkillNames = { ...config.MY_CORE_SKILLS, ...config.MY_SECONDARY_SKILLS };
  }

  /**
   * Portfolio-Proje matching — projenin açıklamasına en uygun portfolio projesini bul
   */
  matchPortfolio(project) {
    const desc = (project.description || '').toLowerCase();
    const title = (project.title || '').toLowerCase();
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
        bestMatch = { key, ...portfolio, keywordHits: matchCount };
      }
    }

    // En az 2 keyword match olmalı
    return bestScore >= 2 ? bestMatch : null;
  }

  /**
   * Proje yaşını hesapla (dakika cinsinden)
   */
  calculateProjectAge(project) {
    const submitTime = project.time_submitted || project.submitdate;
    if (!submitTime) return null;

    const now = Math.floor(Date.now() / 1000);
    const ageSeconds = now - submitTime;
    return Math.max(0, Math.floor(ageSeconds / 60)); // dakika
  }

  score(project) {
    const result = {
      score: 0,
      reasons: [],
      budgetUSD: 0,
      matchedSkills: [],
      coreMatchCount: 0,
      skipReason: null,
      matchedPortfolio: null,
      projectAgeMinutes: null,
      freshnessScore: 0,
      urgencyHits: [],
      isUrgent: false,
      isSweetSpot: false,
    };

    const title = (project.title || '').toLowerCase();
    const desc = (project.description || '').toLowerCase();
    const fullText = `${title} ${desc}`;
    const bidCount = project.bid_stats?.bid_count || 0;
    const budgetMin = project.budget?.minimum || 0;
    const budgetMax = project.budget?.maximum || 0;
    const currency = project.currency?.code || 'USD';
    const rate = EXCHANGE_RATES[currency] || 1;
    const budgetMaxUSD = budgetMax * rate;
    result.budgetUSD = budgetMaxUSD;

    // --- SKIP kontrolleri ---

    // 0. Para birimi kontrolü (INR vs. — Hindistan rupisi ile projeleri atla)
    const skipCurrencies = config.FILTERS.SKIP_CURRENCIES || [];
    if (skipCurrencies.includes(currency)) {
      result.skipReason = `Para birimi elendi: ${currency}`;
      return result;
    }

    // 1. Skip keywords kontrolü (en önce — hızlı eleme)
    for (const kw of config.FILTERS.SKIP_KEYWORDS) {
      if (fullText.includes(kw)) {
        result.skipReason = `Skip keyword: "${kw}"`;
        return result;
      }
    }

    // 2. Minimum bütçe kontrolü
    if (budgetMaxUSD < config.FILTERS.MIN_BUDGET_USD) {
      result.skipReason = `Bütçe düşük: $${budgetMaxUSD.toFixed(0)} < $${config.FILTERS.MIN_BUDGET_USD}`;
      return result;
    }

    // 3. Çok kalabalık proje kontrolü (30+ bid = skip)
    if (bidCount > config.FILTERS.MAX_BID_COUNT) {
      result.skipReason = `Kalabalık: ${bidCount} bid (>${config.FILTERS.MAX_BID_COUNT})`;
      return result;
    }

    // 4. Skill eşleşme analizi
    const projectJobIds = (project.jobs || []).map(j => j.id);
    let coreMatchCount = 0;
    let secondaryMatchCount = 0;

    for (const jobId of projectJobIds) {
      if (this.coreSkillIds.has(jobId)) {
        coreMatchCount++;
        result.matchedSkills.push(`⭐${this.allSkillNames[jobId]}`);
      } else if (this.secondarySkillIds.has(jobId)) {
        secondaryMatchCount++;
        result.matchedSkills.push(this.allSkillNames[jobId]);
      }
    }

    result.coreMatchCount = coreMatchCount;
    const totalMatch = coreMatchCount + secondaryMatchCount;
    const matchRatio = totalMatch / projectJobIds.length;

    // 5. En az 1 core skill eşleşmeli
    if (coreMatchCount < config.FILTERS.MIN_CORE_SKILL_MATCH) {
      result.skipReason = `Core skill eşleşmesi yetersiz: ${coreMatchCount}`;
      return result;
    }

    // 6. Minimum eşleşme oranı
    if (matchRatio < config.FILTERS.MIN_SKILL_MATCH_RATIO) {
      result.skipReason = `Skill oranı düşük: ${(matchRatio * 100).toFixed(0)}% < ${config.FILTERS.MIN_SKILL_MATCH_RATIO * 100}%`;
      return result;
    }

    // 7. Employer payment verification hard filter
    // Payment verified olmayan müşteri = büyük ihtimalle hayalet proje
    // 96 bid'in varsa bunlara harcama
    if (config.FILTERS.REQUIRE_PAYMENT_VERIFIED && project._employerInfo) {
      if (project._employerInfo.paymentVerified === false) {
        result.skipReason = `Employer payment verified değil`;
        return result;
      }
    }

    // === PUANLAMA ===

    // --- Core skill puanı (her core match = 15 puan) ---
    result.score += coreMatchCount * 15;
    result.reasons.push(`${coreMatchCount} core skill`);

    // --- Secondary skill puanı (her secondary = 5 puan) ---
    result.score += secondaryMatchCount * 5;
    if (secondaryMatchCount > 0) {
      result.reasons.push(`${secondaryMatchCount} secondary skill`);
    }

    // --- Eşleşme oranı bonusu ---
    if (matchRatio >= 0.6) {
      result.score += 15;
      result.reasons.push(`Yüksek uyum: ${(matchRatio * 100).toFixed(0)}%`);
    } else if (matchRatio >= 0.4) {
      result.score += 8;
      result.reasons.push(`İyi uyum: ${(matchRatio * 100).toFixed(0)}%`);
    }

    // --- Bütçe puanı ---
    if (budgetMaxUSD >= 1000) {
      result.score += 25;
      result.reasons.push(`💰 $${budgetMaxUSD.toFixed(0)}`);
    } else if (budgetMaxUSD >= 500) {
      result.score += 18;
      result.reasons.push(`💰 $${budgetMaxUSD.toFixed(0)}`);
    } else if (budgetMaxUSD >= 250) {
      result.score += 12;
      result.reasons.push(`💵 $${budgetMaxUSD.toFixed(0)}`);
    } else {
      result.score += 5;
      result.reasons.push(`💵 $${budgetMaxUSD.toFixed(0)}`);
    }

    // --- 🆕 Sweet Spot Budget Bonus ($100-500 fixed = hızlı iş, hızlı review) ---
    if (project.type === 'fixed' && budgetMaxUSD >= 100 && budgetMaxUSD <= 500) {
      result.score += 15;
      result.isSweetSpot = true;
      result.reasons.push(`🎯 Sweet spot ($${budgetMaxUSD.toFixed(0)} fixed)`);
    } else if (project.type === 'fixed' && budgetMaxUSD > 500 && budgetMaxUSD <= 1000) {
      result.score += 10;
      result.reasons.push(`🎯 Good range ($${budgetMaxUSD.toFixed(0)} fixed)`);
    }

    // --- Düşük rekabet bonusu (daha granüler) ---
    if (bidCount === 0) {
      result.score += 35;
      result.reasons.push(`🔥🔥 İlk bid! ${bidCount} rakip`);
    } else if (bidCount <= 3) {
      result.score += 30;
      result.reasons.push(`🔥🔥 Çok az rakip: ${bidCount}`);
    } else if (bidCount <= 10) {
      result.score += 20;
      result.reasons.push(`🔥 Az rakip: ${bidCount}`);
    } else if (bidCount <= 20) {
      result.score += 5;
      result.reasons.push(`👥 ${bidCount} bid`);
    }
    // 20-30 arası: 0 puan ama skip edilmez

    // --- 🆕 Proje Yaşı (Freshness Score) ---
    const ageMinutes = this.calculateProjectAge(project);
    result.projectAgeMinutes = ageMinutes;

    if (ageMinutes !== null) {
      if (ageMinutes <= 15) {
        result.freshnessScore = 35;
        result.score += 35;
        result.reasons.push(`⚡ Taze: ${ageMinutes}dk önce`);
      } else if (ageMinutes <= 30) {
        result.freshnessScore = 25;
        result.score += 25;
        result.reasons.push(`⚡ Yeni: ${ageMinutes}dk önce`);
      } else if (ageMinutes <= 60) {
        result.freshnessScore = 15;
        result.score += 15;
        result.reasons.push(`🕐 ${ageMinutes}dk önce`);
      } else if (ageMinutes <= 120) {
        result.freshnessScore = 5;
        result.score += 5;
        result.reasons.push(`🕐 ${Math.floor(ageMinutes / 60)}s ${ageMinutes % 60}dk`);
      } else if (ageMinutes > 240) {
        result.freshnessScore = -10;
        result.score -= 10;
        result.reasons.push(`⏰ Eski: ${Math.floor(ageMinutes / 60)}s önce`);
      }
    }

    // --- 🆕 Urgency Keywords Bonus ---
    const urgencyHits = [];
    for (const kw of config.FILTERS.URGENCY_KEYWORDS) {
      if (fullText.includes(kw)) {
        urgencyHits.push(kw);
      }
    }
    result.urgencyHits = urgencyHits;

    if (urgencyHits.length > 0) {
      result.isUrgent = true;
      const urgencyBonus = Math.min(urgencyHits.length * 8, 24); // maks 24 puan
      result.score += urgencyBonus;
      result.reasons.push(`🚨 Acil: "${urgencyHits[0]}" +${urgencyHits.length - 1} more`);
    }

    // --- Boost keywords puanı ---
    let boostCount = 0;
    for (const kw of config.FILTERS.BOOST_KEYWORDS) {
      if (fullText.includes(kw)) {
        boostCount++;
      }
    }
    if (boostCount >= 5) {
      result.score += 15;
      result.reasons.push(`🎯 ${boostCount} keyword hit`);
    } else if (boostCount >= 3) {
      result.score += 10;
      result.reasons.push(`🎯 ${boostCount} keyword hit`);
    } else if (boostCount >= 1) {
      result.score += 5;
      result.reasons.push(`🎯 ${boostCount} keyword hit`);
    }

    // --- Fixed price bonusu ---
    if (project.type === 'fixed') {
      result.score += 3;
    }

    // --- 🆕 Portfolio Match ---
    const portfolioMatch = this.matchPortfolio(project);
    if (portfolioMatch) {
      result.matchedPortfolio = portfolioMatch;
      result.score += 10;
      result.reasons.push(`📂 Portfolio: ${portfolioMatch.key} (${portfolioMatch.keywordHits} hit)`);
    }

    // --- 🆕 Employer Quality Bonus (eğer bilgi varsa) ---
    // Bu bilgi scorer dışında, scan sırasında eklenir
    // Ama project._employerInfo varsa burada da kullanabiliriz
    if (project._employerInfo) {
      const emp = project._employerInfo;
      if (emp.paymentVerified) {
        result.score += 10;
        result.reasons.push(`✅ Payment verified`);
      }
      if (emp.reviewCount >= 3) {
        result.score += 8;
        result.reasons.push(`⭐ ${emp.reviewCount} employer review`);
      } else if (emp.reviewCount >= 1) {
        result.score += 4;
        result.reasons.push(`⭐ ${emp.reviewCount} employer review`);
      }
      if (emp.projectCount >= 5) {
        result.score += 5;
        result.reasons.push(`📊 ${emp.projectCount} past projects`);
      }
    }

    return result;
  }

  analyze(projects) {
    const scored = [];
    const skipped = [];

    for (const project of projects) {
      const result = this.score(project);
      if (result.skipReason) {
        skipped.push({ project, reason: result.skipReason });
      } else {
        scored.push({ project, ...result });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return { scored, skipped };
  }
}

module.exports = ProjectScorer;
