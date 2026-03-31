require('dotenv').config();
const { sendMessage } = require('./telegram');

async function test() {
  console.log('Chat ID:', process.env.TELEGRAM_CHAT_ID);
  console.log('Token  :', process.env.TELEGRAM_BOT_TOKEN ? process.env.TELEGRAM_BOT_TOKEN.slice(0, 15) + '...' : 'YOK');
  console.log('Gonderiliyor...');
  
  const result = await sendMessage('<b>Test mesaji</b>\nFreelancer Bot calisiyor.');
  console.log('Sonuc:', JSON.stringify(result, null, 2));
}

test();
