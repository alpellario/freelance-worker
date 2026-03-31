const https = require('https');
const config = require('./config');

class FreelancerAPI {
  constructor() {
    this.baseUrl = 'www.freelancer.com';
    this.token = config.OAUTH_TOKEN;
  }

  _request(path) {
    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.baseUrl,
        path: `/api${path}`,
        method: 'GET',
        headers: {
          'freelancer-oauth-v1': this.token,
          'Content-Type': 'application/json',
        },
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.status === 'error') {
              reject(new Error(parsed.message || JSON.stringify(parsed)));
            }
            resolve(parsed);
          } catch (e) {
            reject(new Error(`JSON parse error: ${e.message}`));
          }
        });
      });

      req.on('error', reject);
      req.setTimeout(15000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });
      req.end();
    });
  }

  _postRequest(path, body) {
    return new Promise((resolve, reject) => {
      const bodyStr = JSON.stringify(body);
      const options = {
        hostname: this.baseUrl,
        path: `/api${path}`,
        method: 'POST',
        headers: {
          'freelancer-oauth-v1': this.token,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`JSON parse error: ${e.message}`));
          }
        });
      });

      req.on('error', reject);
      req.setTimeout(15000, () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });
      req.write(bodyStr);
      req.end();
    });
  }

  /**
   * Aktif projeleri çek — employer bilgileri dahil
   * user_employer_reputation=true ile müşteri reputation bilgisi de gelir
   * user_status=true ile payment_verified bilgisi gelir
   */
  async getActiveProjects(jobIds, limit = 100) {
    const jobParams = jobIds.map(id => `jobs[]=${id}`).join('&');
    const path = `/projects/0.1/projects/active/?${jobParams}&compact=true&full_description=true&job_details=true&user_details=true&user_employer_reputation=true&user_status=true&limit=${limit}&sort_field=time_updated&project_types[]=fixed&project_types[]=hourly`;
    return this._request(path);
  }

  async searchProjects(query, limit = 30) {
    const path = `/projects/0.1/projects/active/?query=${encodeURIComponent(query)}&compact=true&full_description=true&job_details=true&user_details=true&user_employer_reputation=true&user_status=true&limit=${limit}&sort_field=time_updated`;
    return this._request(path);
  }

  async getProjectById(projectId) {
    const path = `/projects/0.1/projects/${projectId}/?full_description=true&job_details=true&user_details=true&user_employer_reputation=true&user_status=true`;
    return this._request(path);
  }

  /**
   * Kullanıcı detaylarını çek — employer reputation dahil
   */
  async getUserDetails(userId) {
    const path = `/users/0.1/users/${userId}/?compact=true&reputation=true&employer_reputation=true&status=true`;
    return this._request(path);
  }

  async placeBid(projectId, amount, period, description, milestonePercentage = 100) {
    const path = `/projects/0.1/bids/`;
    const body = {
      project_id: projectId,
      bidder_id: config.USER_ID,
      amount: amount,
      period: period,
      milestone_percentage: milestonePercentage,
      description: description,
    };
    return this._postRequest(path, body);
  }

  async getMyBids(limit = 50) {
    const path = `/projects/0.1/bids/?bidders[]=${config.USER_ID}&limit=${limit}`;
    return this._request(path);
  }

  async getSelf() {
    const path = `/users/0.1/self/?compact=true&jobs=true&reputation=true&profile_description=true`;
    return this._request(path);
  }
}

/**
 * API response'dan employer bilgisini parse et
 * Freelancer API, user_details=true ile response.result.users map'inde kullanıcı detaylarını döndürür
 */
function parseEmployerInfo(project, usersMap) {
  const ownerId = project.owner_id;
  if (!ownerId || !usersMap || !usersMap[ownerId]) {
    return {
      id: ownerId || null,
      username: null,
      paymentVerified: false,
      emailVerified: false,
      reputation: null,
      reviewCount: 0,
      projectCount: 0,
      registrationDate: null,
    };
  }

  const user = usersMap[ownerId];
  const empRep = user.employer_reputation || {};
  const status = user.status || {};

  return {
    id: ownerId,
    username: user.username || null,
    paymentVerified: !!(status.payment_verified),
    emailVerified: !!(status.email_verified),
    reputation: empRep.entire_history ? {
      overall: empRep.entire_history.overall || 0,
      reviews: empRep.entire_history.reviews || 0,
      complete: empRep.entire_history.complete || 0,
      incomplete: empRep.entire_history.incomplete || 0,
    } : null,
    reviewCount: empRep.entire_history?.reviews || 0,
    projectCount: (empRep.entire_history?.complete || 0) + (empRep.entire_history?.incomplete || 0),
    registrationDate: user.registration_date || null,
  };
}

module.exports = FreelancerAPI;
module.exports.parseEmployerInfo = parseEmployerInfo;
