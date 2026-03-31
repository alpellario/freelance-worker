# Freelancer Bid Bot — Sistem Raporu
> Son güncelleme: 30 Mart 2026 · v2.2

---

## Genel Bakış

Yeni ve 0 review'lu bir Freelancer hesabını hızla aktif hale getirmek için tasarlanmış otomatik bir teklif sistemi. Hedef: 96 bidi 3 günde maksimum ROI ile kullanmak.

**Temel strateji:** Review toplamak öncelikli. İlk 5–10 iş alındıktan sonra fiyat kademeli olarak yükseltilecek. Şu an bütçe minimumuna yakın bid atılıyor.

---

## Dosya Yapısı

```
freelancer/
├── server.js          → Ana worker + Express API (port 3000)
├── scanner.js         → Proje tarama döngüsü (CLI modu)
├── bidder.js          → matches.json üzerinden manuel bid
├── ai.js              → OpenAI bid yazısı üretimi
├── scorer.js          → Proje puanlama ve eleme motoru
├── api.js             → Freelancer API sarmalayıcı
├── utils.js           → Paylaşılan utility (bid fiyatı, teslim süresi)
├── telegram.js        → Telegram bildirim + bids.json kaydı
├── config.js          → Tüm konfigürasyon tek dosyada
├── .env               → API anahtarları (git'e commit edilmez)
├── matches.json       → Bulunan projeler (kalıcı)
├── bids.json          → Atılan teklifler (kalıcı)
├── .seen_projects.json → Daha önce görülen proje ID'leri (tekrar tarama önleme)
└── dashboard/         → Next.js görsel arayüz
```

---

## Başlatma Komutları

```bash
# 1. Dashboard + worker birlikte (önerilen)
npm run start

# 2. Sadece scanner (otomatik bid aktif)
npm run scan:auto

# 3. Sadece tara, bid atma
npm run scan

# 4. matches.json'daki projelere bid at
npm run bid
```

---

## Pipeline: Proje Nasıl İşleniyor?

```
Freelancer API
    ↓
100 proje çek (skill ID'lere göre)
    ↓
Eleme (scorer.js — sırayla kontrol)
    ├── Skip keyword var mı?          → SKIP
    ├── Bütçe < $75?                  → SKIP
    ├── Bid sayısı > 30?              → SKIP
    ├── Core skill match < 1?         → SKIP
    ├── Skill match oranı < %20?      → SKIP
    └── Employer payment verified?    → SKIP (false ise)
    ↓
Puanlama
    ↓
matches.json'a ekle (tüm geçen projeler)
    ↓
Auto-bid açık mı?
    ├── EVET → Puan ≥ 80 mi?
    │          ├── EVET → AI bid yaz → API'ye gönder → Telegram bildir → bids.json'a kaydet
    │          └── HAYIR → Dashboard'da kalır, bid atılmaz
    └── HAYIR → matches.json'da bekler, dashboard'dan manuel bid at
```

---

## Puanlama Sistemi (scorer.js)

| Sinyal | Puan |
|---|---|
| Her core skill eşleşmesi | +15 |
| Her secondary skill eşleşmesi | +5 |
| Skill match oranı ≥ %60 | +15 |
| Skill match oranı ≥ %40 | +8 |
| Bütçe $1000+ | +25 |
| Bütçe $500–1000 | +18 |
| Bütçe $250–500 | +12 |
| Bütçe < $250 | +5 |
| $100–500 fixed (sweet spot) | +15 |
| $500–1000 fixed | +10 |
| 0 bid (ilk teklif) | +35 |
| 1–3 bid | +30 |
| 4–10 bid | +20 |
| 11–20 bid | +5 |
| Proje ≤ 15 dk önce | +35 |
| Proje ≤ 30 dk önce | +25 |
| Proje ≤ 60 dk önce | +15 |
| Proje ≤ 120 dk önce | +5 |
| Proje > 4 saat önce | -10 |
| Urgency keyword (başına) | +8, maks +24 |
| Portfolio keyword eşleşmesi | +10 |
| Employer payment verified | +10 |
| Employer 3+ review | +8 |
| Employer 1–2 review | +4 |
| Employer 5+ proje | +5 |
| Fixed price | +3 |

**Auto-bid eşiği:** Puan < 80 → sadece dashboard'a düşer, bid atılmaz.

---

## Hard Filtreler (Geçmezse Tamamen Elenir)

| Filtre | Değer |
|---|---|
| Minimum bütçe | $75 USD |
| Maksimum rakip bid | 30 |
| Minimum core skill eşleşmesi | 1 |
| Minimum skill oranı | %20 |
| Employer payment verified | Zorunlu (false → SKIP) |

---

## Teslim Süresi Hesabı (utils.js)

Bütçe yerine **proje karmaşıklığına** göre belirlenir (description keyword analizi):

| Kategori | Örnekler | Süre | Bid yazısında |
|---|---|---|---|
| Simple | bug fix, small script, single API | 1 gün | within 24 hours |
| Simple | (keyword yok, bütçe < $200) | 1 gün | within 24 hours |
| Medium | dashboard, CRUD, bot, scraper, REST API | 3 gün | within 3 days |
| Medium | (keyword yok, bütçe $200–800) | 3 gün | within 3 days |
| Complex | payment gateway, SaaS, WebSocket, AI agent | 5 gün | within 5 days |
| Complex | (keyword yok, bütçe $800+) | 5 gün | within 5 days |

**Öncelik:** Keyword sinyalleri bütçeden önce gelir. "fix a bug in my REST API" → Medium (medium kazanır).

---

## Bid Fiyat Stratejisi (utils.js)

Yeni hesap için review toplamak öncelikli → bütçe minimumuna yakın bid at.

| Proje bütçesi | Strateji | Örnek |
|---|---|---|
| ≤ $300 | budgetMin × (1.00–1.10) | Min: $100 → Bid: $100–110 |
| $300–500 | budgetMin × (1.05–1.15) | Min: $300 → Bid: $315–345 |
| $500–1000 | budgetMin + range × (0.15–0.25) | Min: $500, Max: $1000 → Bid: ~$575–625 |
| $1000+ | budgetMin + range × (0.25–0.35) | Min: $1000, Max: $3000 → Bid: ~$1500–1700 |

---

## AI Bid Yazısı (ai.js)

**Model:** `gpt-5.4`

**Format:** 3 kısa paragraf, başlıksız

- **Paragraf 1 (Hook):** Projeden spesifik bir teknik detayı referans al. Mesaj gibi yaz.
- **Paragraf 2 (Proof + Şeffaflık):** En alakalı portfolio projesini doğal olarak zikret. Yeni hesap olduğunu dürüstçe söyle, ama üç canlı sistemin olduğunu belirt.
- **Paragraf 3 (CTA):** Teslim süresi + başlayabileceğini söyle. Casual tut.

**Yasaklı kelimeler:** leverage, streamline, utilize, comprehensive, cutting-edge, robust, seamless, bullet list, "Looking forward to hearing from you!"

**Prompt'a eklenen context:**
- Proje başlığı ve açıklaması (ilk 1500 karakter)
- Bütçe aralığı
- Benim bid miktarım
- Teslim süresi
- Rakip bid sayısı
- En alakalı portfolio projesi
- Urgency keywords (varsa spesifik kelimeler)
- Özel notlar (dashboard'dan manuel ekleme)

---

## Portfolio Projeleri (config.js)

1. **PrimeProPay** — Fintech payment gateway, WebSocket, RBAC, admin dashboard. Canlı ve işlem yapıyor.
2. **AI WhatsApp Agent** — Sentiment analizi, n8n workflow, admin dashboard. Canlı ve müşteri konuşmalarını yönetiyor.
3. **Corporate CMS** — Çok dilli, Next.js, SEO optimizasyonlu, custom CMS. Canlı.

Scorer ve AI, projenin keyword'lerine göre en alakalı portfolio projesini otomatik seçer.

---

## Telegram Bildirimleri (telegram.js)

Her başarılı bid sonrası aşağıdaki template gönderilir:

```
BID ATILDI

Proje Başlığı (tıklanabilir link)

Bütçe: $150–500  |  Teklifim: $162 USD
Teslim: 3 gün    |  Rakip: 4 bid
Skill: Node.js, React.js, REST API
Puan: 143  · Sweet spot  · Acil
20dk önce
Portfolio: PrimeProPay

[Bid yazısının ilk 220 karakteri...]

30.03.2026 14:17
```

Tüm bid detayları ayrıca `bids.json`'a da kaydedilir.

---

## Konfigürasyon Özeti (config.js)

| Parametre | Değer |
|---|---|
| AI Model | gpt-5.4 |
| Poll aralığı | 60 saniye |
| API sonuç limiti | 100 proje/tarama |
| Auto-bid min puan | 80 |
| Max rakip bid | 30 |
| Min bütçe | $75 USD |
| Payment verified zorunlu | Evet |
| Bid arası bekleme | 1500ms |

---

## Skill Tanımları (config.js)

### Core Skills (Her eşleşme +15 puan)
Node.js, JavaScript, Python, React.js, Next.js, MongoDB, REST API, Backend Development, Full Stack, Express.js, API Development, Web Development, OpenAI, PostgreSQL, MySQL

### Secondary Skills (+5 puan)
n8n, Automation, Chatbot, Web Scraping, Docker, TypeScript, GraphQL, WebSocket, AWS, Redis, Prisma, Supabase, Stripe, Webhook

### Skip Keywords (Bu proje elensin)
WordPress, Shopify, Laravel, Flutter, React Native, Unity, logo design, data entry, copywriting, bookkeeping, video editing, music production, audio editing, voice over, vs.

---

## Rate Limiting

- Bid arası bekleme: **1500ms** (Freelancer API limiti: ~1 req/sn, %50 marj)
- Tarama aralığı: **60 saniye**
- Daha önce görülen projeler `.seen_projects.json`'a kaydedilir, tekrar işlenmez

---

## Sık Kullanılan Komutlar

```bash
# Telegram bağlantısı kur
node telegram.js setup

# Sistem hazır mı kontrol et
node readiness_check.js

# Hangi node süreçleri çalışıyor
ps aux | grep node | grep -v grep

# bids.json son 3 bid
node -e "require('dotenv').config(); const b = require('./bids.json'); b.slice(0,3).forEach(x => console.log(x.bidAt, x.title, x.bidAmount))"
```

---

## Güncel Durum

- ✅ Tüm modüller syntax OK
- ✅ OpenAI API bağlı (gpt-5.4)
- ✅ Telegram bağlı (@freelance_workerbot → @quahvaen)
- ✅ Employer payment filter aktif
- ✅ Auto-bid puan eşiği: 80
- ✅ Complexity-based teslim süresi aktif
- ✅ Bid history bids.json'a kaydediliyor
- ✅ Dashboard (Next.js) ayrı portta çalışıyor

**Başlatmak için:** `npm run start`
