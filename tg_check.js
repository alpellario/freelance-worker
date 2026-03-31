require('dotenv').config();
const https = require('https');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

const body = JSON.stringify({ limit: 5, timeout: 0 });
const req = https.request({
  hostname: 'api.telegram.org',
  path: '/bot' + TOKEN + '/getUpdates',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  },
}, (res) => {
  let d = '';
  res.on('data', c => d += c);
  res.on('end', () => {
    const j = JSON.parse(d);
    if (!j.ok || !j.result.length) {
      console.log('Hic mesaj yok. Bota /start yaz veya grupta @botadi ile mention et.');
      return;
    }
    for (const u of j.result) {
      const msg = u.message || u.channel_post;
      if (!msg) continue;
      const chat = msg.chat;
      console.log('---');
      console.log('Chat ID :', chat.id);
      console.log('Tip     :', chat.type);
      console.log('Isim    :', chat.title || chat.first_name || '?');
      console.log('Mesaj   :', (msg.text || '').slice(0, 80));
    }
  });
});
req.write(body);
req.end();
