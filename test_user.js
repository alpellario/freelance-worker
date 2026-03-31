require('dotenv').config();
const FreelancerAPI = require('./api');
const config = require('./config');

async function test() {
  const api = new FreelancerAPI();
  const skillIds = Object.keys(config.MY_CORE_SKILLS).map(Number).slice(0, 3);
  const response = await api.getActiveProjects(skillIds, 1);
  const proj = response.result?.projects?.[0];
  if (!proj) return console.log('No project');
  console.log('Project JSON:', JSON.stringify(proj, null, 2));
}
test().catch(console.error);
