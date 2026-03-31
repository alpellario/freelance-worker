module.exports = {
  // Freelancer API
  OAUTH_TOKEN: 'fPwGC7SxUvqmTvJ7ygjNm8lsYJ1Aqv',
  API_BASE: 'https://www.freelancer.com/api',
  USER_ID: 90373942,

  // Tarama ayarları
  POLL_INTERVAL_MS: 1 * 60 * 1000,  // 1 dakikada bir tara
  MAX_RESULTS: 100,

  // ---------- AI MODEL ----------
  AI_MODEL: 'gpt-5.4',  // En yüksek kalite cerrahi bid yazısı için

  // ---------- SKILL TANIMLARI ----------
  MY_CORE_SKILLS: {
    9:    'JavaScript',
    3:    'Python',
    7:    'Node.js',
    759:  'React.js',
    2376: 'Next.js',
    913:  'Artificial Intelligence',
    1092: 'Backend Development',
    1240: 'RESTful API',
    1323: 'Process Automation',
    2068: 'Chatbot',
    2837: 'Large Language Model',
    2965: 'Multimodal LLM',
    3112: 'n8n',
    1236: 'API Development',
    1286: 'Full Stack Development',
  },

  MY_SECONDARY_SKILLS: {
    17:   'SQL',
    29:   'MySQL',
    106:  'MongoDB',
    116:  'Database Programming',
    1420: 'Data Analysis',
    1182: 'API Integration',
    1089: 'Frontend Development',
    2364: 'Web Application',
    30:   'PostgreSQL',
  },

  // ---------- PORTFOLIO MAPPING ----------
  PORTFOLIO: {
    primepropay: {
      name: 'PrimeProPay — Real-Time Fintech Payment Gateway',
      url: 'https://www.freelancer.com/u/serkankaan',
      keywords: [
        'fintech', 'payment', 'gateway', 'websocket', 'real-time', 'realtime',
        'transaction', 'financial', 'banking', 'stripe', 'rbac', 'admin panel',
        'dashboard', 'security', '2fa', 'authentication', 'wallet', 'ledger',
        'deposit', 'withdraw', 'billing', 'invoice',
      ],
      summary: 'a real-time fintech payment gateway processing live transactions with WebSocket updates, RBAC, and full admin dashboard',
    },
    whatsapp_agent: {
      name: 'AI WhatsApp Support Agent & Admin Dashboard',
      url: 'https://www.freelancer.com/u/serkankaan',
      keywords: [
        'chatbot', 'ai', 'artificial intelligence', 'automation', 'n8n',
        'whatsapp', 'telegram', 'bot', 'llm', 'gpt', 'openai', 'scraping',
        'customer support', 'workflow', 'crm', 'redis', 'sentiment',
        'agent', 'nlp', 'machine learning', 'data pipeline', 'integration',
      ],
      summary: 'an AI-powered WhatsApp support agent with sentiment analysis, n8n workflow integration, and a full admin dashboard — currently handling real customer conversations',
    },
    corporate_cms: {
      name: 'Corporate CMS & Multi-language Platform',
      url: 'https://www.freelancer.com/u/serkankaan',
      keywords: [
        'corporate', 'website', 'cms', 'i18n', 'seo', 'landing page',
        'company', 'multilingual', 'tailwind', 'ui', 'ux', 'consultancy',
        'portfolio', 'branding', 'responsive', 'modern', 'clean',
        'next.js', 'nextjs', 'react', 'frontend',
      ],
      summary: 'a corporate multi-language CMS platform built with Next.js, featuring SEO optimization, responsive design, and a premium glassmorphism UI — currently live in production',
    },
  },

  // ---------- FILTRELEME KRİTERLERİ ----------
  FILTERS: {
    MIN_BUDGET_USD: 75,
    MAX_BID_COUNT: 30,
    MIN_CORE_SKILL_MATCH: 1,
    MIN_SKILL_MATCH_RATIO: 0.20,

    // Auto-bid eşiği — bu puanın altındaki projeler sadece dashboard'a düşer, bid atılmaz
    // 80 puan = en az: 1 core skill(15) + az rakip(20) + taze proje(25) + bütçe(12) + verified(10) gibi
    // 80 altı = zayıf sinyal, bid harcama — dashboard'dan manuel bak
    AUTO_BID_MIN_SCORE: 60,

    // Employer kalite filtresi — payment verified olmayan = hayalet proje riski
    REQUIRE_PAYMENT_VERIFIED: false,

    // Para birimi filtresi — bu para birimleriyle yayınlanan projeleri atla
    SKIP_CURRENCIES: ['INR'],

    // Skip keywords — FALSE POSİTİF DÜZELTMESİ
    // Daha spesifik yapıldı: "music" → "music production" böylece "Spotify music API" elenmez
    // "audio" → "audio editing" böylece "real-time audio streaming" elenmez
    SKIP_KEYWORDS: [
      'wordpress', 'shopify', 'woocommerce', 'magento', 'drupal', 'joomla',
      'laravel', 'codeigniter', 'symfony', 'cakephp',
      'flutter', 'react native', 'swift', 'kotlin', 'xamarin', 'ionic',
      'unity', 'unreal', 'game dev', 'godot',
      'logo design', 'photoshop', 'illustrator', 'canva', 'adobe',
      'social media market', 'google ads', 'facebook ads',
      'data entry', 'copy writ', 'ghostwrit', 'content writ', 'article writ', 'blog writ',
      'translation', 'proofreading',
      'autocad', 'solidworks', 'mechanical', '3d model', '3d print',
      'bookkeep', 'accounting', 'quickbooks',
      'bentonite', 'chemical', 'civil engineer',
      'human resource', 'recruit',
      'video edit', 'after effects', 'premiere',
      'music production', 'music composition', 'audio editing', 'audio production',
      'voice over', 'voice acting',
      'no pakistani', 'no indian', 'solo per chi parla italiano',
      'hindi', 'tamil', 'telugu', 'bengali', 'marathi', 'gujarati', 'kannada', 'malayalam', 'urdu', 'punjabi',
      // 'php' çıkarıldı — birçok proje PHP backend'den Node.js'e migration istiyor
      // 'seo ' çıkarıldı — boşluk sonrası güvenilmez, "technical seo" gibi API projeleri eleniyor
      // 'music' → 'music production/composition' oldu — API integration projeleri korunsun
      // 'audio' → 'audio editing/production' oldu — streaming projeleri korunsun
      // 'hr ' çıkarıldı — kısa, false positive riski yüksek
      // 'tax' çıkarıldı — "tax calculation API" gibi projeleri eleyebilir
      // 'figma' çıkarıldı — "convert Figma to React" projeleri var
    ],

    // Boost keywords
    BOOST_KEYWORDS: [
      'node.js', 'nodejs', 'node js',
      'next.js', 'nextjs', 'next js',
      'react.js', 'reactjs', 'react',
      'javascript', 'typescript',
      'python',
      'api ', 'rest api', 'restful', 'api integration', 'api development',
      'mongodb', 'mysql', 'postgresql', 'database',
      'automation', 'automate', 'n8n', 'workflow', 'zapier',
      'bot', 'chatbot', 'chat bot',
      'whatsapp', 'telegram',
      'ai ', 'artificial intelligence', 'llm', 'gpt', 'openai', 'machine learning',
      'dashboard', 'admin panel', 'admin dashboard',
      'backend', 'back-end', 'back end',
      'fullstack', 'full-stack', 'full stack',
      'web app', 'web application', 'saas',
      'scraping', 'scraper', 'web scraping', 'crawler',
      'webhook', 'cron', 'scheduler',
      'payment', 'stripe', 'fintech',
      'real-time', 'realtime', 'websocket',
      'microservice', 'docker', 'deploy',
    ],

    // Urgency keywords
    URGENCY_KEYWORDS: [
      'urgent', 'asap', 'need today', 'immediately', 'quick turnaround',
      'fast delivery', 'right away', 'start today', 'needed asap', 'rush',
      'time sensitive', 'deadline', 'as soon as possible', 'need it done fast',
      'need this done quickly', 'tight deadline',
    ],
  },

  HOURLY_RATE: 35,
};
