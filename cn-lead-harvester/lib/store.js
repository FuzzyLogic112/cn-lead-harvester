/*
 * CN Lead Harvester - 本地存储层（chrome.storage.local）
 * 负责：设置默认值、线索新增/更新/去重、AI 结果写入、旧版 B2B Lead Scraper 数据迁移。
 */
(function (root) {
  'use strict';

  var isNode = typeof module === 'object' && module.exports;
  var Extractor = isNode ? require('./extractor.js') : root.CNLHExtractor;

  var MAX_LEADS = 2000;

  var DEFAULT_SETTINGS = {
    autoCollect: false,
    // 用户逐个站点授权（chrome.permissions.request）后才能自动采集；只保存 http/https 的 origin
    autoCollectOrigins: [],
    // 数据发送同意（Chrome Web Store / Edge 用户数据政策）：同意前不向外部 AI 接口 / 飞书 Webhook 发送数据
    dataConsentAccepted: false,
    dataConsentAcceptedAt: '',
    domainDedup: true,
    mode: 'job', // job（求职/招聘）| freelance（外包/接单）| trade（外贸/商业情报）
    profile: '',
    aiProvider: 'deepseek', // deepseek | openai | gemini | none
    deepseekKey: '',
    deepseekModel: 'deepseek-chat',
    deepseekBaseUrl: 'https://api.deepseek.com/v1',
    openaiBaseUrl: '',
    openaiKey: '',
    openaiModel: '',
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash',
    geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    feishuWebhook: '',
    feishuMode: 'bot', // bot | bitable
    darkMode: false
  };

  function storageGet(keys) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.storage.local.get(keys, function (res) {
          var err = chrome.runtime && chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve(res || {});
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function storageSet(obj) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.storage.local.set(obj, function () {
          var err = chrome.runtime && chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve();
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  async function getSettings() {
    var data = await storageGet(['settings']);
    return Object.assign({}, DEFAULT_SETTINGS, data.settings || {});
  }

  async function saveSettings(patch) {
    var data = await storageGet(['settings']);
    var merged = Object.assign({}, DEFAULT_SETTINGS, data.settings || {}, patch || {});
    await storageSet({ settings: merged });
    return merged;
  }

  async function getLeads() {
    var data = await storageGet(['leads']);
    return Array.isArray(data.leads) ? data.leads : [];
  }

  async function saveLeads(leads) {
    await storageSet({ leads: Array.isArray(leads) ? leads : [] });
    return true;
  }

  /**
   * 采集结果入库：
   *  - URL 去重：同一规范化 URL 已存在时更新内容并保留原有 AI 清洗结果（内容变化会标记 aiStale）
   *  - 域名去重：开启时，同域名 + 相同内容指纹（标题/联系方式/正文摘要）视为重复，不再新增
   */
  async function upsertLead(payload, options) {
    var opts = options || {};
    var settings = await getSettings();
    var dedupeEnabled = opts.domainDedup != null ? opts.domainDedup : settings.domainDedup !== false;
    var data = await storageGet(['leads']);
    var leads = Array.isArray(data.leads) ? data.leads : [];
    var incoming = Extractor.buildLead(payload || {});
    var now = new Date().toISOString();

    var idx = -1;
    if (incoming.urlKey) {
      for (var i = 0; i < leads.length; i++) {
        if (leads[i].urlKey === incoming.urlKey) {
          idx = i;
          break;
        }
      }
    }

    if (idx !== -1) {
      var existing = leads[idx];
      var changed = existing.fingerprint !== incoming.fingerprint;
      if (opts.auto && !changed) {
        return { action: 'skipped', lead: existing };
      }
      existing.title = incoming.title;
      existing.publishedAt = incoming.publishedAt || existing.publishedAt || '';
      existing.contentText = incoming.contentText;
      existing.contacts = incoming.contacts;
      existing.fingerprint = incoming.fingerprint;
      existing.siteId = incoming.siteId;
      existing.siteName = incoming.siteName;
      existing.domain = incoming.domain;
      existing.url = incoming.url || existing.url;
      existing.updatedAt = now;
      existing.collectedCount = (existing.collectedCount || 1) + 1;
      if (changed && existing.ai && existing.ai.status === 'cleaned') {
        existing.aiStale = true;
      }
      leads[idx] = existing;
      await storageSet({ leads: leads });
      return { action: changed ? 'updated' : 'exists', lead: existing };
    }

    if (dedupeEnabled && incoming.domain) {
      for (var j = 0; j < leads.length; j++) {
        if (leads[j].domain === incoming.domain && leads[j].fingerprint === incoming.fingerprint) {
          return { action: 'duplicate-domain', lead: leads[j] };
        }
      }
    }

    if (leads.length >= MAX_LEADS) {
      return { action: 'limit', error: '线索数量已达上限（' + MAX_LEADS + ' 条），请先导出并清理' };
    }

    incoming.source = opts.source || 'manual';
    leads.unshift(incoming);
    await storageSet({ leads: leads });
    return { action: 'added', lead: incoming };
  }

  async function setLeadAI(id, ai, expectedFingerprint) {
    var data = await storageGet(['leads']);
    var leads = Array.isArray(data.leads) ? data.leads : [];
    for (var i = 0; i < leads.length; i++) {
      if (leads[i].id === id) {
        if (expectedFingerprint !== undefined && leads[i].fingerprint !== expectedFingerprint) return null;
        leads[i].ai = ai || { status: 'uncleaned' };
        if (ai && ai.status === 'cleaned') leads[i].aiStale = false;
        leads[i].updatedAt = new Date().toISOString();
        await storageSet({ leads: leads });
        return leads[i];
      }
    }
    return null;
  }

  async function markFeishuPushed(ids) {
    if (!Array.isArray(ids) || !ids.length) return 0;
    var idSet = new Set(ids);
    var data = await storageGet(['leads']);
    var leads = Array.isArray(data.leads) ? data.leads : [];
    var now = new Date().toISOString();
    var count = 0;
    leads.forEach(function (lead) {
      if (idSet.has(lead.id)) {
        lead.feishuPushedAt = now;
        count++;
      }
    });
    if (count) await storageSet({ leads: leads });
    return count;
  }

  async function deleteLead(id) {
    var data = await storageGet(['leads']);
    var leads = Array.isArray(data.leads) ? data.leads : [];
    var before = leads.length;
    leads = leads.filter(function (lead) { return lead.id !== id; });
    if (leads.length !== before) await storageSet({ leads: leads });
    return before - leads.length;
  }

  async function clearLeads() {
    await storageSet({ leads: [] });
    return true;
  }

  /**
   * 数据发送同意状态：只有明确同意（true）才允许调用外部 AI 接口或飞书 Webhook。
   */
  function isDataConsentAccepted(settings) {
    return Boolean(settings && settings.dataConsentAccepted === true);
  }

  /**
   * 把任意 URL / origin 规范化为 http(s) origin（如 https://www.v2ex.com）；非法返回空字符串。
   */
  function normalizeOrigin(value) {
    var s = String(value || '').trim();
    if (!s) return '';
    try {
      var u = new URL(s);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.origin;
    } catch (e) {
      return '';
    }
  }

  /**
   * 生成 chrome.permissions.request 使用的 origin 匹配模式（如 https://www.v2ex.com/*）。
   */
  function urlOriginPattern(url) {
    var origin = normalizeOrigin(url);
    return origin ? origin + '/*' : '';
  }

  /**
   * 自动采集是否允许在指定 origin 运行：需要总开关开启，且该 origin 已被用户逐个授权。
   */
  function isAutoCollectOriginAllowed(settings, origin) {
    var s = settings || {};
    if (!s.autoCollect) return false;
    var normalized = normalizeOrigin(origin);
    if (!normalized) return false;
    var list = Array.isArray(s.autoCollectOrigins) ? s.autoCollectOrigins : [];
    for (var i = 0; i < list.length; i++) {
      if (normalizeOrigin(list[i]) === normalized) return true;
    }
    return false;
  }

  function isCurrent(lead) {
    return Boolean(lead.ai && lead.ai.status === 'cleaned' && !lead.aiStale);
  }

  function getStats(leads) {
    var list = Array.isArray(leads) ? leads : [];
    var stats = { total: list.length, withContacts: 0, cleaned: 0, pending: 0, errors: 0, pushed: 0 };
    list.forEach(function (lead) {
      if (Extractor.hasAnyContacts(lead.contacts)) stats.withContacts++;
      var status = lead.ai && lead.ai.status;
      if (isCurrent(lead)) stats.cleaned++;
      else if (status === 'error') stats.errors++;
      else stats.pending++;
      if (lead.feishuPushedAt) stats.pushed++;
    });
    return stats;
  }

  function isLegacyLead(lead) {
    return Boolean(lead && typeof lead === 'object' && !lead.urlKey && !lead.contacts && (lead.email || lead.source || lead.website));
  }

  function migrateLegacyLead(old) {
    var url = old.source || '';
    var lead = Extractor.buildLead({
      url: url,
      siteId: 'general',
      siteName: old.website || '旧版数据',
      title: old.company || old.name || url || '旧版线索',
      contentText: '',
      contacts: {
        emails: old.email ? [old.email] : [],
        phones: old.phone ? [old.phone] : []
      }
    });
    if (old.date) lead.collectedAt = old.date;
    lead.updatedAt = old.date || lead.updatedAt;
    lead.source = 'legacy';
    return lead;
  }

  async function ensureInitialized() {
    var data = await storageGet(['settings', 'leads']);
    var updates = {};
    if (!data.settings) {
      updates.settings = Object.assign({}, DEFAULT_SETTINGS);
    } else {
      var missing = Object.keys(DEFAULT_SETTINGS).some(function (k) { return data.settings[k] === undefined; });
      if (missing) updates.settings = Object.assign({}, DEFAULT_SETTINGS, data.settings);
    }
    if (Array.isArray(data.leads)) {
      var anyLegacy = data.leads.some(isLegacyLead);
      if (anyLegacy) {
        updates.leads = data.leads.map(function (l) { return isLegacyLead(l) ? migrateLegacyLead(l) : l; });
      }
    } else if (data.leads === undefined) {
      updates.leads = [];
    }
    if (Object.keys(updates).length) await storageSet(updates);
    return true;
  }

  var api = {
    MAX_LEADS: MAX_LEADS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getLeads: getLeads,
    saveLeads: saveLeads,
    upsertLead: upsertLead,
    setLeadAI: setLeadAI,
    markFeishuPushed: markFeishuPushed,
    deleteLead: deleteLead,
    clearLeads: clearLeads,
    isCurrent: isCurrent,
    getStats: getStats,
    isDataConsentAccepted: isDataConsentAccepted,
    normalizeOrigin: normalizeOrigin,
    urlOriginPattern: urlOriginPattern,
    isAutoCollectOriginAllowed: isAutoCollectOriginAllowed,
    ensureInitialized: ensureInitialized,
    isLegacyLead: isLegacyLead,
    migrateLegacyLead: migrateLegacyLead
  };

  if (isNode) module.exports = api;
  else root.CNLHStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
