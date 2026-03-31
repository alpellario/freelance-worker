require('dotenv').config();
const { OpenAI } = require('openai');
const config = require('./config');
const { getMatchedPortfolioContext } = require('./utils');

// OpenAI client initialization
const hasKey = !!process.env.OPENAI_API_KEY;
let openai;
if (hasKey) {
  openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });
}

// Portfolio matching is in utils.js — single source of truth

// --- Cerrahi 3-Paragraf AI Bid Writer ---
const SYSTEM_PROMPT = `You are Serkan Kaan writing a bid on Freelancer.com.

CONTEXT ABOUT YOU:
- Full Stack Developer, Montenegro
- New account with zero reviews BUT three live production systems in portfolio
- Because you're new, you bid aggressively low to prove yourself
- Tech: Node.js, React, Next.js, Python, MongoDB, n8n, AI/LLM, WebSocket, REST API

YOUR PORTFOLIO:
1. PrimeProPay: real-time fintech payment gateway with WebSocket, multi-role auth, admin dashboard. Live and processing transactions.
2. AI WhatsApp Agent: AI chatbot with sentiment analysis, n8n workflows, admin dashboard. Live and handling real customer conversations.
3. Corporate CMS: multilingual corporate website with Next.js, SEO optimized, custom CMS. Live in production.

WRITING STYLE RULES:
1. Write like a real person typing a message, not a formal letter.
2. DO NOT use em dashes, semicolons, or colons to introduce lists.
3. DO NOT use words like "leverage", "streamline", "utilize", "comprehensive", "cutting-edge", "robust", "seamless". These scream AI.
4. DO NOT use bullet points or numbered lists. Just flowing sentences.
5. Keep it under 120 words. Shorter is better.
6. Never start with "Dear", "Hello there", "Hi there", "I hope this".
7. Start with "Hi!" or "Hey!" then immediately reference something specific from their project description.

STRUCTURE (3 short paragraphs, no headers):

Paragraph 1 (HOOK):
Show you read their project. Reference a specific technical detail or requirement from their description. One or two sentences max. Not "I understand you need..." but something like "The WebSocket sync between your payment page and trader panel is exactly the kind of real-time architecture I work with daily."

Paragraph 2 (PROOF + NEW ACCOUNT TRANSPARENCY):
Reference your most relevant portfolio project naturally. Then be upfront about being new on the platform. Something like: "I recently built [portfolio project] which does [relevant thing]. I'm new on Freelancer so my profile doesn't show reviews yet but these are real production systems serving real users right now. I'm offering my best rate to build my reputation here and I'm confident the quality will speak for itself."

Paragraph 3 (CTA):
Use the DELIVERY_TIMEFRAME provided. Say you can start today. Keep it casual like "Happy to jump on a quick call" or "Drop me a message and I can walk you through my approach". Do not say "I'd love to discuss your requirements" (generic).

THINGS TO NEVER DO:
- Never copy the project description into your bid
- Never list your full tech stack as a bullet list
- Never use "I bring hands-on experience to the table"
- Never say "not just theory"
- Never end with "Looking forward to hearing from you!"
- Never promise something you cannot deliver`;

async function generateBidWithAI(match, customNotes = '', bidAmount = null) {
  if (!hasKey) {
    throw new Error('OpenAI API Key bulunamadı! Lütfen .env dosyasını kontrol et.');
  }

  const portfolio = getMatchedPortfolioContext(match);

  // Dinamik teslim süresi
  const period = match.suggestedPeriod || match.bidPeriod || 7;
  let deliveryTimeframe = 'within a week';
  if (period <= 3) deliveryTimeframe = 'within 3 days';
  else if (period <= 5) deliveryTimeframe = 'within 5 days';
  else if (period <= 7) deliveryTimeframe = 'within a week';
  else if (period <= 10) deliveryTimeframe = 'within 10 days';
  else deliveryTimeframe = 'within 2 weeks';

  // Bid amount — caller'dan gelirse onu kullan, yoksa match'ten hesapla
  const myBid = bidAmount || match.suggestedBid || match.bidAmount || null;
  const bidAmountStr = myBid ? `${myBid} ${match.currency}` : 'at the lower end of the budget';

  const projectContext = `PROJECT TO BID ON:
Title: ${match.title}
Budget: ${match.budgetMin} - ${match.budgetMax} ${match.currency}
My Bid Amount: ${bidAmountStr}
Delivery: ${deliveryTimeframe}
Competition: ${match.bidCount || 0} existing bids
Required Skills: ${(match.jobs || []).join(', ')}

Description:
${(match.description || '').slice(0, 1500)}

---
MOST RELEVANT PORTFOLIO PROJECT TO REFERENCE:
Name: ${portfolio.name}
What it does: ${portfolio.summary}

${match.isUrgent ? `URGENCY: Client used words like "${(match.urgencyHits || []).slice(0, 2).join('", "')}". Acknowledge their timeline directly.` : ''}
${customNotes ? `MY NOTES: ${customNotes}` : ''}`;



  try {
    const response = await openai.chat.completions.create({
      model: config.AI_MODEL || 'gpt-4o',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Write a bid proposal for this project:\n${projectContext}` },
      ],
      temperature: 0.7,
    });

    return response.choices[0].message.content.trim();
  } catch (error) {
    console.error('AI Bid Writer Error:', error.message);
    throw error;
  }
}

async function analyzeProjectWithAI(match) {
  if (!hasKey) return "AI Analizi kapalı (Key yok).";

  const prompt = `Analyze this freelance project. Tell me in ONE short Turkish sentence what the client's biggest pain point or primary requirement is.
Project Title: ${match.title}
Description: ${(match.description || '').slice(0, 800)}`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',  // Analiz için mini yeterli — maliyet tasarrufu
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
    });
    return response.choices[0].message.content.trim();
  } catch (error) {
    return "AI Analiz yapılamadı.";
  }
}

module.exports = {
  generateBidWithAI,
  analyzeProjectWithAI,
  hasAiEnabled: hasKey,
};
