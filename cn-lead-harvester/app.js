/*
 * CN Lead Harvester - 侧边栏 / 弹窗主界面逻辑（Manifest V3）
 * 四个分区：线索列表 / AI 清洗与匹配 / 导出与同步 / 设置
 */
(function () {
  'use strict';

  var Extractor = window.CNLHExtractor;
  var Export = window.CNLHExport;
  var AI = window.CNLHAI;
  var Store = window.CNLHStore;

  var state = {
    leads: [],
    settings: Object.assign({}, Store.DEFAULT_SETTINGS),
    aiRunning: false,
    aiAbort: false,
    feishuPushing: false,
    // 用户点击「暂不同意，仅使用本地功能」后，用常驻横幅代替遮罩（不持久化，下次打开仍会提示直到同意）
    consentDeferred: false,
    sitePermit: { origin: '', allowed: false }
  };

  function $(id) { return document.getElementById(id); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  var toastTimer = null;
  function showToast(message, duration) {
    var toast = $('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.add('hidden');
    }, duration || 2600);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dateKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function fmtTime(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value).slice(0, 32);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function safeHttpUrl(url) {
    return /^https?:\/\//i.test(String(url || '')) ? url : '';
  }

  function copyText(text, successMessage) {
    if (!text) {
      showToast('没有可复制的内容');
      return Promise.resolve(false);
    }
    var done = function () {
      showToast(successMessage || '已复制');
      return true;
    };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) { done(); return true; }
      showToast('复制失败，请手动选择文本复制');
      return false;
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(done).catch(fallback);
    }
    return Promise.resolve(fallback());
  }

  /* =====================================================================
   * 数据发送同意（CWS / Edge 用户数据政策）与可选站点权限
   * ===================================================================== */
  function hasDataConsent() {
    return Store.isDataConsentAccepted(state.settings);
  }

  /**
   * 外部发送统一入口：未同意前阻止 AI 清洗 / 测试连接 / 飞书推送，并重新展示不可绕过的同意说明。
   */
  function requireDataConsent() {
    if (hasDataConsent()) return true;
    state.consentDeferred = false;
    renderConsentUI();
    showToast('请先阅读并同意数据发送说明，再使用 AI 清洗 / 测试连接 / 飞书推送', 4200);
    return false;
  }

  function renderConsentUI() {
    var overlay = $('consent-overlay');
    var banner = $('consent-banner');
    if (!overlay || !banner) return;
    var accepted = hasDataConsent();
    if (accepted) {
      overlay.classList.add('hidden');
      banner.classList.add('hidden');
      state.consentDeferred = false;
    } else if (state.consentDeferred) {
      overlay.classList.add('hidden');
      banner.classList.remove('hidden');
    } else {
      overlay.classList.remove('hidden');
      banner.classList.add('hidden');
    }
    var check = $('consent-checkbox');
    var acceptBtn = $('btn-consent-accept');
    if (check && acceptBtn) acceptBtn.disabled = !check.checked;
    var statusEl = $('consent-status');
    if (statusEl) {
      statusEl.textContent = accepted
        ? '已同意数据发送说明（' + (state.settings.dataConsentAcceptedAt ? fmtTime(state.settings.dataConsentAcceptedAt) : '已同意') + '）：AI 清洗、测试连接与飞书推送会按你的操作，把线索与个人简介发送到你配置的接口。'
        : '尚未同意数据发送说明：AI 清洗、测试连接与飞书推送已暂停；本地采集、CSV 导出与复制功能仍可使用。';
    }
    var revokeBtn = $('btn-consent-revoke');
    if (revokeBtn) revokeBtn.disabled = !accepted;
  }

  function acceptDataConsent() {
    var check = $('consent-checkbox');
    if (!check || !check.checked) {
      showToast('请先勾选确认已阅读并理解以上说明');
      return Promise.resolve();
    }
    return Store.saveSettings({ dataConsentAccepted: true, dataConsentAcceptedAt: new Date().toISOString() }).then(function (merged) {
      state.settings = merged;
      state.consentDeferred = false;
      renderConsentUI();
      showToast('已同意：AI 清洗与飞书推送现已可用', 3200);
    });
  }

  function revokeDataConsent() {
    return Store.saveSettings({ dataConsentAccepted: false, dataConsentAcceptedAt: '' }).then(function (merged) {
      state.settings = merged;
      state.consentDeferred = false;
      renderConsentUI();
      showToast('已撤回同意：AI 清洗、测试连接与飞书推送已暂停', 3600);
    });
  }

  function permissionsContains(pattern) {
    return new Promise(function (resolve) {
      try {
        chrome.permissions.contains({ origins: [pattern] }, function (has) {
          void chrome.runtime.lastError;
          resolve(Boolean(has));
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  function permissionsRequest(pattern) {
    return new Promise(function (resolve) {
      try {
        chrome.permissions.request({ origins: [pattern] }, function (granted) {
          void chrome.runtime.lastError;
          resolve(Boolean(granted));
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  function permissionsRemove(pattern) {
    return new Promise(function (resolve) {
      try {
        chrome.permissions.remove({ origins: [pattern] }, function (removed) {
          void chrome.runtime.lastError;
          resolve(Boolean(removed));
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  /**
   * 对不在 host_permissions 中的自定义接口（自定义 OpenAI 兼容 Base URL、自定义飞书 Webhook 等），
   * 在真正请求前按 origin 申请可选主机权限；已授权或属于默认 host_permissions 时不会弹窗。
   */
  function requestOriginPermissionForUrl(url) {
    var pattern = Store.urlOriginPattern(url);
    if (!pattern) return Promise.resolve(true);
    return permissionsContains(pattern).then(function (has) {
      if (has) return true;
      return permissionsRequest(pattern);
    });
  }

  function aiEndpointUrlFor(settings) {
    try {
      var provider = settings.aiProvider || 'deepseek';
      if (provider === 'gemini') return AI.resolveGeminiConfig(settings).url;
      if (provider === 'deepseek' || provider === 'openai') return AI.resolveChatConfig(settings).url;
    } catch (e) { /* 配置不完整时由后续 AI 调用给出具体错误 */ }
    return '';
  }

  /**
   * 保存设置时，如填写了自定义 AI 接口或飞书 Webhook 域名，顺便按 origin 申请可选权限。
   * 拒绝授权不影响保存，后续调用时会再次提示并给出明确错误。
   */
  function requestEndpointPermissions(settings) {
    var urls = [];
    var provider = settings.aiProvider || 'deepseek';
    if (provider === 'openai' && settings.openaiBaseUrl) urls.push(AI.buildChatCompletionsUrl(settings.openaiBaseUrl));
    if (provider === 'deepseek' && settings.deepseekBaseUrl) urls.push(AI.buildChatCompletionsUrl(settings.deepseekBaseUrl));
    if (provider === 'gemini' && settings.geminiBaseUrl) urls.push(settings.geminiBaseUrl);
    if (settings.feishuWebhook) urls.push(settings.feishuWebhook);
    var seen = {};
    var patterns = [];
    urls.forEach(function (u) {
      var p = Store.urlOriginPattern(u);
      if (p && !seen[p]) { seen[p] = true; patterns.push(p); }
    });
    return patterns.reduce(function (chain, pattern) {
      return chain.then(function () {
        return permissionsContains(pattern).then(function (has) {
          return has ? true : permissionsRequest(pattern);
        });
      });
    }, Promise.resolve(true));
  }

  /* =====================================================================
   * 状态刷新
   * ===================================================================== */
  function refreshState() {
    return Promise.all([Store.getLeads(), Store.getSettings()]).then(function (res) {
      state.leads = res[0];
      state.settings = res[1];
    });
  }

  function getLeadById(id) {
    for (var i = 0; i < state.leads.length; i++) {
      if (state.leads[i].id === id) return state.leads[i];
    }
    return null;
  }

  function renderAll() {
    renderStats();
    renderConsentUI();
    renderLeadsTab();
    renderAITab();
    renderExportTab();
    renderSettingsStats();
  }

  /* =====================================================================
   * 统计 & 站点徽标
   * ===================================================================== */
  function renderStats() {
    var stats = Store.getStats(state.leads);
    $('stat-leads').textContent = stats.total;
    $('stat-cleaned').textContent = stats.cleaned;
    $('stat-contacts').textContent = stats.withContacts;
  }

  function siteClass(siteId) {
    switch (siteId) {
      case 'v2ex': return 'site-v2ex';
      case 'boss': return 'site-boss';
      case 'xiaohongshu': return 'site-xiaohongshu';
      case 'maimai': return 'site-maimai';
      case 'liepin': return 'site-liepin';
      case 'eleduck': return 'site-eleduck';
      case 'weixin': return 'site-weixin';
      case 'zhibao': return 'site-zhibao';
      case 'proginn': return 'site-proginn';
      case 'yuanjisong': return 'site-yuanjisong';
      default: return 'site-general';
    }
  }

  /* =====================================================================
   * 三模式（求职 / 外包 / 外贸）辅助
   * ===================================================================== */
  function currentMode() {
    return AI.normalizeMode(state.settings.mode);
  }

  function leadAIMode(lead) {
    return AI.normalizeMode(lead && lead.ai && lead.ai.mode);
  }

  function leadPostType(ai) {
    var a = ai || {};
    return a.postType || a.jobType || '';
  }

  function postTypeClass(postType) {
    if (postType === '真招聘') return 'type-genuine';
    if (postType === '真外包') return 'type-outsource';
    if (postType === '真需求') return 'type-genuine';
    if (postType === '高意向客户') return 'type-genuine';
    if (postType === '普通企业') return 'type-outsource';
    if (postType === '广告/水贴' || postType === '无效页') return 'type-ad';
    return 'type-other';
  }

  function leadAIFields(lead) {
    var ai = lead.ai || {};
    var mode = leadAIMode(lead);
    var defs;
    if (mode === 'freelance') {
      defs = [
        ['客户/发布方', ai.client],
        ['项目名称', ai.projectTitle],
        ['预算/报价', ai.budget],
        ['工期/截止', ai.duration],
        ['技术栈/交付要求', ai.techStack]
      ];
    } else if (mode === 'trade') {
      defs = [
        ['公司名称', ai.companyName],
        ['主营业务/产品', ai.mainBusiness],
        ['目标市场', ai.targetMarket],
        ['关键联系人/职位', ai.decisionMaker]
      ];
    } else {
      defs = [
        ['公司/发布方', ai.company],
        ['岗位/需求', ai.roleTitle],
        ['薪资/预算', ai.salary],
        ['城市/远程', ai.location]
      ];
    }
    var out = [];
    defs.forEach(function (d) {
      if (d[1] && d[1] !== '未提及') out.push({ label: d[0], value: d[1] });
    });
    return out;
  }

  function outreachCopyLabel(mode) {
    if (mode === 'freelance') return '复制接单文案';
    if (mode === 'trade') return '复制英文开发信';
    return '复制破冰文案';
  }

  function updateModeUI() {
    var mode = currentMode();
    var buttons = document.querySelectorAll('#mode-switch .mode-btn');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].dataset.mode === mode;
      buttons[i].classList.toggle('active', active);
      buttons[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    var meta = AI.getModeMeta(mode);
    var desc = $('mode-desc');
    if (desc) desc.textContent = meta.emoji + ' ' + meta.label + '：' + meta.focus + '。';
  }

  function setMode(mode) {
    var normalized = AI.normalizeMode(mode);
    if (normalized === currentMode()) return Promise.resolve();
    return Store.saveSettings({ mode: normalized }).then(function (merged) {
      state.settings = merged;
      updateModeUI();
      renderAITab();
      var meta = AI.getModeMeta(normalized);
      showToast('已切换到「' + meta.emoji + ' ' + meta.label + '」模式');
    });
  }

  function buildTitleRow(lead) {
    var row = el('div', 'lead-title-row');
    var badge = el('span', 'site-badge ' + siteClass(lead.siteId), lead.siteName || '网页');
    row.appendChild(badge);
    var url = safeHttpUrl(lead.url);
    if (url) {
      var a = el('a', 'lead-title', lead.title || '（无标题）');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      row.appendChild(a);
    } else {
      row.appendChild(el('span', 'lead-title', lead.title || '（无标题）'));
    }
    return row;
  }

  function aiTag(lead) {
    var ai = lead.ai || {};
    if (lead.aiStale && ai.status === 'cleaned') return el('span', 'tag ai-pending', '待重新清洗');
    if (ai.status === 'cleaned') {
      var score = Number(ai.fitScore) || 0;
      return el('span', 'tag ai-cleaned', '已清洗' + (score ? ' · ' + score + '/5 分' : ''));
    }
    if (ai.status === 'error') return el('span', 'tag ai-error', '清洗失败');
    return el('span', 'tag ai-pending', '未清洗');
  }

  function contactChips(lead) {
    var wrap = el('div', 'contact-chips');
    var c = lead.contacts || {};
    var b64Values = new Set((c.base64 || []).map(function (b) { return String(b.value || '').toLowerCase(); }));
    var obf = new Set((c.obfuscatedEmails || []).map(function (e) { return String(e || '').toLowerCase(); }));

    function addChip(cls, text, copyValue, title) {
      var btn = el('button', 'chip ' + cls, text);
      btn.type = 'button';
      btn.dataset.action = 'copy-value';
      btn.dataset.copy = copyValue;
      btn.title = title || '点击复制';
      wrap.appendChild(btn);
    }

    (c.emails || []).forEach(function (email) {
      if (b64Values.has(String(email).toLowerCase())) return;
      var isObf = obf.has(String(email).toLowerCase());
      addChip('email' + (isObf ? ' obfuscated' : ''), '邮箱 ' + email, email, isObf ? '由混淆写法解码得到的邮箱，点击复制' : '点击复制邮箱');
    });
    (c.phones || []).forEach(function (phone) {
      if (b64Values.has(String(phone).toLowerCase())) return;
      addChip('phone', '手机 ' + phone, phone, '点击复制手机号');
    });
    (c.landlines || []).forEach(function (line) {
      if (b64Values.has(String(line).toLowerCase())) return;
      addChip('landline', '座机 ' + line, line, '点击复制座机号');
    });
    (c.wechat || []).forEach(function (wx) {
      if (b64Values.has(String(wx).toLowerCase())) return;
      addChip('wechat', '微信 ' + wx, wx, '点击复制微信号');
    });
    (c.base64 || []).forEach(function (b) {
      var typeLabel = b.type === 'phone' ? '手机' : b.type === 'wechat' ? '微信' : b.type === 'email' ? '邮箱' : '联系方式';
      addChip('base64', 'Base64→' + typeLabel + ' ' + b.decoded, b.value || b.decoded, 'Base64 原文：' + b.raw + '（解码为' + typeLabel + '，点击复制）');
    });

    if (!wrap.children.length) return null;
    return wrap;
  }

  /* =====================================================================
   * Tab 1 - 线索列表
   * ===================================================================== */
  function updateSiteFilterOptions() {
    var select = $('lead-site-filter');
    var current = select.value;
    var sites = [];
    var seen = new Set();
    state.leads.forEach(function (lead) {
      var name = lead.siteName || '网页';
      if (!seen.has(name)) { seen.add(name); sites.push(name); }
    });
    select.innerHTML = '';
    var allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = '全部站点';
    select.appendChild(allOpt);
    sites.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.appendChild(opt);
    });
    select.value = sites.indexOf(current) !== -1 || current === 'all' ? current : 'all';
  }

  function leadMatchesSearch(lead, kw) {
    if (!kw) return true;
    var c = lead.contacts || {};
    var a = lead.ai || {};
    var haystack = [
      lead.title, lead.siteName, lead.domain, lead.url, lead.contentText,
      (c.emails || []).join(' '), (c.phones || []).join(' '), (c.landlines || []).join(' '),
      (c.wechat || []).join(' '), (c.base64 || []).map(function (b) { return b.decoded; }).join(' '),
      a.company, a.roleTitle, a.salary, a.location, a.contact, a.postType, a.jobType, a.reason, a.outreach,
      a.client, a.projectTitle, a.budget, a.duration, a.techStack,
      a.companyName, a.mainBusiness, a.targetMarket, a.decisionMaker,
      AI.getModeMeta(a.mode).label
    ].join(' ').toLowerCase();
    return haystack.indexOf(kw) !== -1;
  }

  function sortLeadsByScore(list) {
    return list.slice().sort(function (x, y) {
      var sx = Store.isCurrent(x) ? Number(x.ai.fitScore) || 0 : -1;
      var sy = Store.isCurrent(y) ? Number(y.ai.fitScore) || 0 : -1;
      if (sy !== sx) return sy - sx;
      return String(y.collectedAt || '').localeCompare(String(x.collectedAt || ''));
    });
  }

  function renderLeadsTab() {
    updateSiteFilterOptions();
    var list = $('leads-list');
    var empty = $('leads-empty');
    list.innerHTML = '';

    var kw = $('lead-search').value.trim().toLowerCase();
    var site = $('lead-site-filter').value;
    var onlyContacts = $('lead-has-contact').checked;
    var sort = $('lead-sort').value;

    var filtered = state.leads.filter(function (lead) {
      if (site !== 'all' && (lead.siteName || '网页') !== site) return false;
      if (onlyContacts && !Extractor.hasAnyContacts(lead.contacts)) return false;
      return leadMatchesSearch(lead, kw);
    });
    if (sort === 'score') filtered = sortLeadsByScore(filtered);

    if (!filtered.length) {
      empty.classList.remove('hidden');
      if (state.leads.length) {
        empty.querySelector('p').textContent = '没有符合当前筛选条件的线索。';
      } else {
        empty.querySelector('p').textContent = '还没有线索。打开 V2EX、Boss直聘、小红书、脉脉、猎聘、电鸭或任意网页，点击上方「采集当前页」即可开始。';
      }
      return;
    }
    empty.classList.add('hidden');

    filtered.forEach(function (lead) {
      list.appendChild(buildLeadCard(lead));
    });
  }

  function buildLeadCard(lead) {
    var card = el('div', 'lead-card');
    card.dataset.id = lead.id;

    var head = el('div', 'lead-head');
    head.appendChild(buildTitleRow(lead));
    var del = el('button', 'icon-btn danger', '删除');
    del.type = 'button';
    del.dataset.action = 'delete-lead';
    del.dataset.id = lead.id;
    head.appendChild(del);
    card.appendChild(head);

    var meta = el('div', 'lead-meta');
    if (lead.domain) meta.appendChild(el('span', '', lead.domain));
    meta.appendChild(el('span', '', '采集 ' + fmtTime(lead.collectedAt)));
    if (lead.publishedAt) meta.appendChild(el('span', '', '发布 ' + lead.publishedAt.slice(0, 24)));
    meta.appendChild(aiTag(lead));
    if (lead.ai && lead.ai.status === 'cleaned') {
      var aiMode = leadAIMode(lead);
      var aiMeta = AI.getModeMeta(aiMode);
      meta.appendChild(el('span', 'tag mode-' + aiMode, aiMeta.emoji + ' ' + aiMeta.shortLabel));
      var pt = leadPostType(lead.ai);
      if (pt) meta.appendChild(el('span', 'tag ' + postTypeClass(pt), pt));
    }
    if (lead.aiStale) meta.appendChild(el('span', 'tag stale', '内容已更新，建议重新清洗'));
    card.appendChild(meta);

    var chips = contactChips(lead);
    if (chips) {
      card.appendChild(chips);
    } else {
      card.appendChild(el('div', 'no-contact-note', '未发现直接联系方式（可运行 AI 清洗判断正文中是否留了联系方式）'));
    }

    if (lead.contentText) {
      var snippet = el('div', 'lead-snippet', lead.contentText.slice(0, 260));
      card.appendChild(snippet);
      if (lead.contentText.length > 140) {
        var expandBtn = el('button', 'icon-btn', '展开全文');
        expandBtn.type = 'button';
        expandBtn.dataset.action = 'toggle-snippet';
        card.appendChild(expandBtn);
      }
    }

    var ai = lead.ai || {};
    if (ai.status === 'cleaned') {
      var p = el('div', 'ai-reason');
      var parts = leadAIFields(lead).slice(0, 3).map(function (f) { return f.label + '：' + f.value; });
      if (parts.length) p.textContent = parts.join(' ｜ ');
      if (p.textContent) card.appendChild(p);
    }

    var actions = el('div', 'lead-actions');
    if (Extractor.hasAnyContacts(lead.contacts)) {
      var copyBtn = el('button', 'btn tiny', '复制联系方式');
      copyBtn.type = 'button';
      copyBtn.dataset.action = 'copy-lead-contacts';
      copyBtn.dataset.id = lead.id;
      actions.appendChild(copyBtn);
    }
    if (safeHttpUrl(lead.url)) {
      var open = el('a', 'btn tiny', '打开原页');
      open.href = lead.url;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      actions.appendChild(open);
    }
    if (actions.children.length) card.appendChild(actions);

    return card;
  }

  /* =====================================================================
   * Tab 2 - AI 清洗与匹配
   * ===================================================================== */
  function providerSummary(s) {
    var p = s.aiProvider || 'deepseek';
    if (p === 'deepseek') return 'DeepSeek · ' + (s.deepseekModel || 'deepseek-chat') + (s.deepseekKey ? '' : '（未填写 API Key）');
    if (p === 'openai') return 'OpenAI 兼容 · ' + (s.openaiModel || '未填写模型') + (s.openaiBaseUrl && s.openaiKey ? '' : '（配置不完整）');
    if (p === 'gemini') return 'Google Gemini · ' + (s.geminiModel || 'gemini-2.5-flash') + (s.geminiKey ? '' : '（未填写 API Key）');
    return '不使用 AI';
  }

  function renderAITab() {
    updateModeUI();
    var s = state.settings;
    $('ai-provider-summary').textContent = providerSummary(s);
    var profile = String(s.profile || '').trim();
    $('ai-profile-preview').textContent = profile || '未填写（请到「设置 → 个人简介 / 技能背景」填写，AI 匹配会更准）';

    var pending = state.leads.filter(function (l) { return !Store.isCurrent(l); }).length;
    var runBtn = $('btn-ai-run');
    runBtn.textContent = '增量清洗（' + pending + ' 条待清洗）';
    runBtn.disabled = state.aiRunning;
    $('btn-ai-stop').classList.toggle('hidden', !state.aiRunning);

    var list = $('ai-list');
    var empty = $('ai-empty');
    list.innerHTML = '';

    var filter = $('ai-filter').value;
    var sort = $('ai-sort').value;
    var filtered = state.leads.filter(function (lead) {
      var ai = lead.ai || {};
      if (filter === 'cleaned') return Store.isCurrent(lead);
      if (filter === 'high') return Store.isCurrent(lead) && Number(ai.fitScore) >= 4;
      if (filter === 'pending') return !Store.isCurrent(lead);
      return true;
    });
    if (sort === 'score') filtered = sortLeadsByScore(filtered);

    if (!filtered.length) {
      empty.classList.remove('hidden');
      if (state.leads.length) empty.querySelector('p').textContent = '当前筛选条件下没有线索。';
      else empty.querySelector('p').textContent = '暂无任何线索。请先到网页上点击「采集当前页」，再回来运行 AI 清洗。';
      return;
    }
    empty.classList.add('hidden');

    filtered.forEach(function (lead) {
      list.appendChild(buildAICard(lead));
    });
  }

  function buildAICard(lead) {
    var card = el('div', 'lead-card');
    card.dataset.id = lead.id;
    var ai = lead.ai || {};
    var leadMode = leadAIMode(lead);
    var modeMeta = AI.getModeMeta(leadMode);

    var head = el('div', 'lead-head');
    head.appendChild(buildTitleRow(lead));
    card.appendChild(head);

    var summary = el('div', 'ai-summary-line');
    if (ai.status === 'cleaned') {
      var score = Math.max(1, Math.min(5, Number(ai.fitScore) || 1));
      summary.appendChild(el('span', 'tag score-' + score, '匹配分 ' + score + '/5 ' + '★'.repeat(score) + '☆'.repeat(5 - score)));
      summary.appendChild(el('span', 'tag mode-' + leadMode, modeMeta.emoji + ' ' + modeMeta.shortLabel));
      var pt = leadPostType(ai);
      if (pt) summary.appendChild(el('span', 'tag ' + postTypeClass(pt), pt));
      if (lead.aiStale) summary.appendChild(el('span', 'tag stale', '内容已更新'));
      if (lead.feishuPushedAt) summary.appendChild(el('span', 'tag ai-cleaned', '已推送飞书'));
    } else if (ai.status === 'error') {
      summary.appendChild(el('span', 'tag ai-error', '清洗失败'));
      if (ai.mode) summary.appendChild(el('span', 'tag mode-' + leadMode, modeMeta.emoji + ' ' + modeMeta.shortLabel));
    } else {
      summary.appendChild(el('span', 'tag ai-pending', '未清洗'));
    }
    summary.appendChild(el('span', '', lead.domain || ''));
    card.appendChild(summary);

    if (ai.status === 'error' && ai.error) {
      card.appendChild(el('div', 'ai-error-box', '失败原因：' + ai.error));
    }

    if (ai.status === 'cleaned' || ai.company || ai.roleTitle || ai.client || ai.projectTitle || ai.companyName) {
      var grid = el('dl', 'ai-grid');
      function addRow(label, value) {
        if (!value) return;
        grid.appendChild(el('dt', '', label));
        grid.appendChild(el('dd', '', value));
      }
      leadAIFields(lead).forEach(function (f) { addRow(f.label, f.value); });
      if (ai.contact && ai.contact !== '未找到') addRow('真实联系方式', ai.contact);
      if (ai.cleanedAt) addRow('清洗时间', fmtTime(ai.cleanedAt) + (ai.model ? ' · ' + ai.model : ''));
      if (grid.children.length) card.appendChild(grid);
    }

    if (ai.reason) {
      card.appendChild(el('div', 'ai-reason', '推荐理由：' + ai.reason));
    }

    if (ai.outreach) {
      var box = el('div', 'ai-outreach');
      box.appendChild(el('div', 'ai-outreach-label', modeMeta.outreachLabel));
      box.appendChild(el('div', '', ai.outreach));
      card.appendChild(box);
    }

    var chips = contactChips(lead);
    if (chips) card.appendChild(chips);

    var actions = el('div', 'lead-actions');
    if (ai.outreach) {
      var copyOutreach = el('button', 'btn tiny', outreachCopyLabel(leadMode));
      copyOutreach.type = 'button';
      copyOutreach.dataset.action = 'copy-outreach';
      copyOutreach.dataset.id = lead.id;
      actions.appendChild(copyOutreach);
    }
    var rerun = el('button', 'btn tiny', ai.status === 'cleaned' ? '重新清洗此条' : '清洗此条');
    rerun.type = 'button';
    rerun.dataset.action = 'clean-one';
    rerun.dataset.id = lead.id;
    actions.appendChild(rerun);
    if (Extractor.hasAnyContacts(lead.contacts)) {
      var copyBtn = el('button', 'btn tiny', '复制联系方式');
      copyBtn.type = 'button';
      copyBtn.dataset.action = 'copy-lead-contacts';
      copyBtn.dataset.id = lead.id;
      actions.appendChild(copyBtn);
    }
    if (safeHttpUrl(lead.url)) {
      var open = el('a', 'btn tiny', '打开原帖');
      open.href = lead.url;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      actions.appendChild(open);
    }
    card.appendChild(actions);
    return card;
  }

  function setAIProgress(done, total, text) {
    $('ai-progress-text').textContent = text || ('已完成 ' + done + '/' + total);
    var pct = total ? Math.round((done / total) * 100) : 0;
    $('ai-progress-bar').style.width = pct + '%';
  }

  function runAICleaning(onlyLeadId) {
    if (state.aiRunning) {
      showToast('当前已有清洗任务在进行中');
      return Promise.resolve();
    }
    if (!requireDataConsent()) return Promise.resolve();
    var settings = state.settings;
    if (!AI.isAIConfigured(settings)) {
      showToast('请先在「设置」中配置 AI 服务商和 API Key');
      switchTab('settings');
      return Promise.resolve();
    }
    var force = onlyLeadId ? false : $('ai-force-rerun').checked;
    var targets;
    if (onlyLeadId) {
      var single = getLeadById(onlyLeadId);
      targets = single ? [single] : [];
    } else {
      targets = state.leads.filter(function (l) {
        return force || !Store.isCurrent(l);
      });
    }
    if (!targets.length) {
      showToast(force ? '暂无线索可清洗' : '没有需要清洗的线索；如需重跑请勾选「强制重新清洗全部」');
      return Promise.resolve();
    }

    // 自定义 OpenAI 兼容 Base URL 等不在 host_permissions 中的接口：按 origin 申请可选权限后调用
    var endpoint = aiEndpointUrlFor(settings);
    return requestOriginPermissionForUrl(endpoint).then(function (granted) {
      if (!granted) {
        showToast('未授权访问 AI 接口域名（' + (Store.normalizeOrigin(endpoint) || endpoint) + '），已取消清洗', 4800);
        return;
      }

    state.aiRunning = true;
    state.aiAbort = false;
    renderAITab();
    $('ai-progress-wrap').classList.remove('hidden');
    setAIProgress(0, targets.length, '准备清洗 ' + targets.length + ' 条线索…');

    var total = targets.length;
    var done = 0;
    var ok = 0;
    var failed = 0;
    var skipped = 0;
    var index = 0;

    function finish() {
      var wasAborted = state.aiAbort;
      state.aiRunning = false;
      state.aiAbort = false;
      $('ai-progress-wrap').classList.add('hidden');
      return refreshState().then(function () {
        renderAll();
        showToast('清洗完成：成功 ' + ok + ' 条' + (failed ? '，失败 ' + failed + ' 条' : '') + (skipped ? '，已更新或删除，跳过 ' + skipped + ' 条' : '') + (wasAborted ? '（已中止）' : ''), 4200);
      });
    }

    function step() {
      if (state.aiAbort || index >= targets.length) return finish();
      var lead = targets[index];
      setAIProgress(done, total, '正在清洗（' + (done + 1) + '/' + total + '）：' + (lead.title || '').slice(0, 26));
      return AI.cleanLead(settings, lead).then(function (result) {
        return Store.setLeadAI(lead.id, result, lead.fingerprint).then(function (saved) {
          if (saved) ok++;
          else skipped++;
        });
      }, function (err) {
        failed++;
        var prev = (lead.ai && lead.ai.status === 'cleaned') ? lead.ai : {};
        var failure = Object.assign({}, prev, {
          status: 'error',
          error: AI.describeError(err),
          cleanedAt: new Date().toISOString(),
          mode: prev.mode || AI.normalizeMode(settings.mode)
        });
        if (err && (err.status === 401 || err.status === 403 || err.status === 402)) {
          state.aiAbort = true;
        }
        return Store.setLeadAI(lead.id, failure, lead.fingerprint);
      }).then(function () {
        done++;
        index++;
        setAIProgress(done, total, '已完成 ' + done + '/' + total);
        return refreshState().then(function () {
          renderStats();
          renderLeadsTab();
          renderAITab();
          renderExportTab();
        });
      }).then(function () {
        if (state.aiAbort || index >= targets.length) return finish();
        return sleep(400).then(step);
      });
    }

    return step();
    });
  }

  /* =====================================================================
   * Tab 3 - 导出 / 同步
   * ===================================================================== */
  function renderExportTab() {
    var stats = Store.getStats(state.leads);
    $('export-summary').textContent = '共 ' + stats.total + ' 条线索，其中有联系方式 ' + stats.withContacts + ' 条，已清洗 ' + stats.cleaned + ' 条' + (stats.pushed ? '，已推送飞书 ' + stats.pushed + ' 条' : '') + '。';

    var webhook = String(state.settings.feishuWebhook || '').trim();
    var modeText = state.settings.feishuMode === 'bitable' ? '多维表格自动化 Webhook（逐条记录）' : '飞书群机器人 Webhook（互动卡片）';
    if (webhook) {
      var shortUrl = webhook.length > 56 ? webhook.slice(0, 30) + '…' + webhook.slice(-18) : webhook;
      $('feishu-status').textContent = '已配置：' + modeText + ' · ' + shortUrl;
    } else {
      $('feishu-status').textContent = '尚未配置飞书 Webhook，请到「设置 → 飞书同步」填写。';
    }
    updateFeishuUI();

    var sample = state.leads.filter(function (l) { return l.ai && l.ai.status === 'cleaned'; })[0] || state.leads[0] || null;
    if (!sample) {
      $('feishu-preview').textContent = '暂无线索数据。';
    } else if (state.settings.feishuMode === 'bitable') {
      $('feishu-preview').textContent = JSON.stringify(Export.buildFeishuRecordPayload(sample), null, 2);
    } else {
      var cardPayload = Export.buildFeishuCardPayload([sample], '国内线索推送（1 条）');
      $('feishu-preview').textContent = JSON.stringify(cardPayload, null, 2);
    }
  }

  function updateFeishuUI() {
    var btn = $('btn-feishu-push');
    if (btn) btn.disabled = state.feishuPushing;
  }

  function handleExportCSV() {
    if (!state.leads.length) {
      showToast('暂无线索可导出');
      return;
    }
    var csv = Export.toCSV(state.leads);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = '国内线索_' + dateKey() + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    showToast('已导出 ' + state.leads.length + ' 条线索（CSV 带 UTF-8 BOM）');
  }

  function handleCopyContacts() {
    var text = Export.buildContactsText(state.leads);
    if (!text) {
      showToast('暂无可复制的联系方式');
      return;
    }
    var lines = 0;
    state.leads.forEach(function (l) { if (Extractor.hasAnyContacts(l.contacts)) lines++; });
    copyText(text, '已复制 ' + lines + ' 条线索的联系方式');
  }

  function handleCopyOutreach() {
    var text = Export.buildOutreachText(state.leads);
    if (!text) {
      showToast('暂无文案，请先运行 AI 清洗');
      return;
    }
    copyText(text, '已复制全部破冰 / 接单 / 开发信文案');
  }

  function postFeishu(url, payload) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!res.ok) {
          throw new Error('HTTP ' + res.status + (text ? '：' + text.slice(0, 120) : ''));
        }
        if (data) {
          var code = data.code != null ? data.code : data.StatusCode;
          if (code != null && Number(code) !== 0) {
            throw new Error((data.msg || data.StatusMessage || '飞书返回错误') + '（code ' + code + '）');
          }
        }
      });
    }, function () {
      throw new Error('网络请求失败，请检查 Webhook 地址和网络');
    });
  }

  function handleFeishuPush() {
    if (state.feishuPushing) return Promise.resolve();
    if (!requireDataConsent()) return Promise.resolve();
    var url = String(state.settings.feishuWebhook || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      showToast('请先在「设置 → 飞书同步」填写 Webhook 地址');
      switchTab('settings');
      return Promise.resolve();
    }
    var mode = state.settings.feishuMode === 'bitable' ? 'bitable' : 'bot';
    var scope = $('feishu-scope').value;
    var minScore = Number($('feishu-min-score').value) || 0;
    var targets = state.leads.filter(function (l) {
      if (!Store.isCurrent(l)) return false;
      if (scope === 'unpushed' && l.feishuPushedAt) return false;
      if (minScore > 0 && Number(l.ai.fitScore || 0) < minScore) return false;
      return true;
    });
    if (!targets.length) {
      showToast('没有符合条件的已清洗线索（可先运行 AI 清洗，或调整推送范围 / 匹配分）');
      return Promise.resolve();
    }
    // 默认的 open.feishu.cn 已在 host_permissions 中；自定义域名按 origin 申请可选主机权限
    return requestOriginPermissionForUrl(url).then(function (granted) {
      if (!granted) {
        showToast('未授权访问飞书 Webhook 域名（' + (Store.normalizeOrigin(url) || url) + '），已取消推送', 4800);
        return;
      }
      return pushFeishuTargets(url, mode, targets);
    });
  }

  function pushFeishuTargets(url, mode, targets) {
    state.feishuPushing = true;
    updateFeishuUI();
    var prog = $('feishu-progress');
    prog.classList.remove('hidden');
    prog.textContent = '准备推送 ' + targets.length + ' 条线索到飞书…';
    var pushedIds = [];
    var errors = [];
    var sent = 0;

    var chain = Promise.resolve();
    if (mode === 'bot') {
      var batchSize = 8;
      var batches = [];
      for (var i = 0; i < targets.length; i += batchSize) batches.push(targets.slice(i, i + batchSize));
      batches.forEach(function (batch, index) {
        chain = chain.then(function () {
          if (!batch.length) return null;
          prog.textContent = '正在推送互动卡片 ' + (index + 1) + '/' + batches.length + '…';
          var payload = Export.buildFeishuCardPayload(batch, '国内线索推送（' + batch.length + ' 条）');
          return postFeishu(url, payload).then(function () {
            batch.forEach(function (l) { pushedIds.push(l.id); });
            sent += batch.length;
          });
        });
      });
    } else {
      targets.forEach(function (lead, index) {
        chain = chain.then(function () {
          prog.textContent = '正在写入多维表格 ' + (index + 1) + '/' + targets.length + '…';
          return postFeishu(url, Export.buildFeishuRecordPayload(lead)).then(function () {
            pushedIds.push(lead.id);
            sent++;
          }, function (err) {
            errors.push((lead.title || '').slice(0, 16) + '：' + (err.message || err));
          });
        }).then(function () {
          return index < targets.length - 1 ? sleep(180) : null;
        });
      });
    }

    return chain.then(function () {
      return pushedIds.length ? Store.markFeishuPushed(pushedIds) : null;
    }).then(function () {
      return refreshState();
    }).then(function () {
      renderAll();
      if (errors.length) showToast('已推送 ' + sent + ' 条，' + errors.length + ' 条失败：' + errors[0], 5200);
      else showToast('已成功推送到飞书：' + sent + ' 条线索', 3600);
    }, function (err) {
      if (pushedIds.length) {
        Store.markFeishuPushed(pushedIds).then(function () { return refreshState(); }).then(renderAll);
      }
      showToast('飞书推送失败：' + (err.message || err), 5200);
    }).then(function () {
      state.feishuPushing = false;
      prog.classList.add('hidden');
      updateFeishuUI();
    });
  }

  /* =====================================================================
   * Tab 4 - 设置
   * ===================================================================== */
  function renderSettingsStats() {
    var stats = Store.getStats(state.leads);
    $('settings-stats').textContent = '共 ' + stats.total + ' 条线索 ｜ 有联系方式 ' + stats.withContacts + ' 条 ｜ 已清洗 ' + stats.cleaned + ' 条 ｜ 待清洗 ' + stats.pending + ' 条' + (stats.errors ? ' ｜ 清洗失败 ' + stats.errors + ' 条' : '') + ' ｜ 已推送飞书 ' + stats.pushed + ' 条';
  }

  function updateProviderGroups() {
    var p = $('setting-provider').value;
    $('provider-deepseek').classList.toggle('hidden', p !== 'deepseek');
    $('provider-openai').classList.toggle('hidden', p !== 'openai');
    $('provider-gemini').classList.toggle('hidden', p !== 'gemini');
    $('provider-none').classList.toggle('hidden', p !== 'none');
  }

  function applySettingsToUI(fillInputs) {
    var s = state.settings;
    renderConsentUI();
    $('auto-collect-toggle').checked = !!s.autoCollect;
    $('setting-auto-collect').checked = !!s.autoCollect;
    $('setting-domain-dedup').checked = s.domainDedup !== false;
    $('setting-dark-mode').checked = !!s.darkMode;
    document.body.setAttribute('data-theme', s.darkMode ? 'dark' : 'light');
    updateModeUI();
    var provider = s.aiProvider || 'deepseek';
    if (['deepseek', 'openai', 'gemini', 'none'].indexOf(provider) === -1) provider = 'deepseek';
    $('setting-provider').value = provider;
    updateProviderGroups();
    if (fillInputs) {
      $('setting-profile').value = s.profile || '';
      $('setting-deepseek-key').value = s.deepseekKey || '';
      $('setting-deepseek-model').value = s.deepseekModel || 'deepseek-chat';
      $('setting-openai-base').value = s.openaiBaseUrl || '';
      $('setting-openai-model').value = s.openaiModel || '';
      $('setting-openai-key').value = s.openaiKey || '';
      $('setting-gemini-key').value = s.geminiKey || '';
      $('setting-gemini-model').value = s.geminiModel || 'gemini-2.5-flash';
      $('setting-feishu-mode').value = s.feishuMode === 'bitable' ? 'bitable' : 'bot';
      $('setting-feishu-webhook').value = s.feishuWebhook || '';
    }
  }

  function collectSettingsForm() {
    return {
      profile: $('setting-profile').value.trim(),
      aiProvider: $('setting-provider').value,
      deepseekKey: $('setting-deepseek-key').value.trim(),
      deepseekModel: $('setting-deepseek-model').value.trim() || 'deepseek-chat',
      openaiBaseUrl: $('setting-openai-base').value.trim(),
      openaiModel: $('setting-openai-model').value.trim(),
      openaiKey: $('setting-openai-key').value.trim(),
      geminiKey: $('setting-gemini-key').value.trim(),
      geminiModel: $('setting-gemini-model').value.trim() || 'gemini-2.5-flash',
      feishuMode: $('setting-feishu-mode').value === 'bitable' ? 'bitable' : 'bot',
      feishuWebhook: $('setting-feishu-webhook').value.trim()
    };
  }

  function handleSaveSettings() {
    var patch = collectSettingsForm();
    var preview = Object.assign({}, state.settings, patch);
    // 先按填写的内置/自定义接口域名申请可选权限（用户手势内），拒绝也不阻止保存设置
    return requestEndpointPermissions(preview).then(function () {
      return Store.saveSettings(patch);
    }).then(function (merged) {
      state.settings = merged;
      applySettingsToUI(true);
      renderAll();
      refreshSitePermitUI();
      $('settings-save-hint').textContent = '已保存 ✓';
      setTimeout(function () { $('settings-save-hint').textContent = ''; }, 2000);
      showToast('设置已保存');
    }).catch(function (err) {
      showToast('保存失败：' + (err.message || err), 4000);
    });
  }

  function handleTestAI() {
    if (!requireDataConsent()) return;
    var tempSettings = Object.assign({}, state.settings, collectSettingsForm());
    var resultEl = $('ai-test-result');
    var btn = $('btn-test-ai');
    resultEl.className = 'test-result';
    resultEl.textContent = '测试中…';
    btn.disabled = true;
    var endpoint = aiEndpointUrlFor(tempSettings);
    requestOriginPermissionForUrl(endpoint).then(function (granted) {
      if (!granted) {
        throw new Error('未授权访问 AI 接口域名（' + (Store.normalizeOrigin(endpoint) || endpoint) + '），请在弹出的权限提示中点击「允许」后重试');
      }
      return AI.testConnection(tempSettings);
    }).then(function (res) {
      resultEl.className = 'test-result ok';
      resultEl.textContent = '连接成功 ✓（' + res.model + '）';
    }, function (err) {
      resultEl.className = 'test-result err';
      resultEl.textContent = '连接失败：' + (err && err.message && /未授权访问/.test(err.message) ? err.message : AI.describeError(err));
    }).then(function () {
      btn.disabled = false;
    });
  }

  /* =====================================================================
   * 采集当前页
   * ===================================================================== */
  function queryTabs(queryInfo) {
    return new Promise(function (resolve) {
      try {
        chrome.tabs.query(queryInfo, function (tabs) {
          void chrome.runtime.lastError;
          resolve(tabs || []);
        });
      } catch (e) {
        resolve([]);
      }
    });
  }

  function getLastFocusedNormalWindow() {
    return new Promise(function (resolve) {
      try {
        chrome.windows.getLastFocused({ windowTypes: ['normal'] }, function (win) {
          void chrome.runtime.lastError;
          resolve(win || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  function getActiveTab() {
    return queryTabs({ active: true, currentWindow: true }).then(function (tabs) {
      var tab = tabs && tabs[0];
      if (tab && /^https?:/i.test(tab.url || '')) return tab;
      // 侧边栏模式下当前窗口就是普通浏览器窗口；
      // 回退弹窗（popup 窗口）模式下 currentWindow 是扩展弹窗自身，需要改取最近聚焦的普通浏览器窗口
      return getLastFocusedNormalWindow().then(function (win) {
        if (!win) return tab || null;
        return queryTabs({ active: true, windowId: win.id }).then(function (normalTabs) {
          var normal = normalTabs && normalTabs[0];
          if (normal && /^https?:/i.test(normal.url || '')) return normal;
          return tab || normal || null;
        });
      });
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise(function (resolve, reject) {
      chrome.tabs.sendMessage(tabId, message, function (response) {
        var err = chrome.runtime && chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(response);
      });
    });
  }

  function injectContentScripts(tabId) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: ['lib/extractor.js', 'content.js']
        }, function () {
          var err = chrome.runtime && chrome.runtime.lastError;
          if (err) reject(new Error(err.message));
          else resolve();
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function extractUrlFromError(err) {
    var m = /["'](https?:\/\/[^"']+)["']/.exec(String((err && err.message) || ''));
    return m ? m[1] : '';
  }

  /**
   * 点击「采集当前页」：用 activeTab + chrome.scripting.executeScript 按需注入
   * lib/extractor.js + content.js，不再需要访问所有网站的主机权限。
   * 若 activeTab 不可用（例如打开面板后切换了标签页），则对当前站点按 origin
   * 申请可选主机权限后重试；用户拒绝时给出明确提示。
   */
  function requestPageFromTab(tabId, tabUrl) {
    function injectAndCollect() {
      return injectContentScripts(tabId).then(function () {
        return sendTabMessage(tabId, { action: 'collectNow' });
      }, function (err) {
        err = err || new Error('脚本注入失败');
        err.injectFailed = true;
        throw err;
      });
    }
    return injectAndCollect().catch(function (err) {
      // 仅注入失败（通常是缺少当前站点访问权限）时才按站点申请可选权限
      if (!err || !err.injectFailed) throw err;
      var url = tabUrl || extractUrlFromError(err);
      var pattern = Store.urlOriginPattern(url);
      if (!pattern) {
        throw new Error('无法访问当前标签页：请先在要整理的网页上点击浏览器工具栏的扩展图标，再点击「采集当前页」');
      }
      return permissionsContains(pattern).then(function (has) {
        return has ? true : permissionsRequest(pattern);
      }).then(function (granted) {
        if (!granted) {
          throw new Error('未授权访问当前站点（' + Store.normalizeOrigin(url) + '），无法采集该页面');
        }
        return injectAndCollect();
      });
    }).then(function (resp) {
      if (resp && resp.ok) return resp;
      throw new Error((resp && resp.error) || '页面没有响应，请刷新页面后重试');
    });
  }

  function handleCollectClick() {
    var btn = $('btn-collect');
    btn.disabled = true;
    btn.textContent = '采集中…';
    return getActiveTab().then(function (tab) {
      if (!tab || tab.id == null) throw new Error('未找到当前标签页');
      if (tab.url && !/^https?:/i.test(tab.url)) throw new Error('仅支持采集普通网页（http / https）');
      if (!tab.url) {
        // 没有 activeTab / 主机权限时读不到地址，仍尝试注入，由脚本错误中的 URL 触发按站点授权
        return requestPageFromTab(tab.id, '');
      }
      return requestPageFromTab(tab.id, tab.url);
    }).then(function (resp) {
      return Store.upsertLead(resp.page, { source: 'manual' });
    }).then(function (result) {
      if (result.action === 'added') {
        var c = (result.lead && result.lead.contacts) || {};
        var count = (c.emails || []).length + (c.phones || []).length + (c.landlines || []).length + (c.wechat || []).length;
        showToast(count ? '已采集，发现 ' + count + ' 个联系方式' : '已采集（未发现直接联系方式，可运行 AI 清洗）', 3200);
      } else if (result.action === 'updated') {
        showToast('页面内容有更新，已刷新该条线索');
      } else if (result.action === 'exists') {
        showToast('该页面已在线索列表中');
      } else if (result.action === 'duplicate-domain') {
        showToast('同站点已存在相同线索，已按域名去重跳过');
      } else {
        showToast(result.error || '未能保存线索', 4000);
      }
      return refreshState();
    }).then(function () {
      renderAll();
    }).catch(function (err) {
      showToast('采集失败：' + ((err && err.message) || err), 4800);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = '采集当前页';
    });
  }

  /* =====================================================================
   * 交互事件
   * ===================================================================== */
  function switchTab(name) {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].dataset.tab === name);
    }
    var panels = document.querySelectorAll('.tab-panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('active', panels[j].id === 'tab-' + name);
    }
  }

  /* =====================================================================
   * 自动采集：仅对用户逐个授权的站点生效
   * ===================================================================== */
  function refreshSitePermitUI() {
    var originEl = $('site-permit-origin');
    var statusEl = $('site-permit-status');
    var btn = $('btn-site-autocollect');
    if (!originEl || !statusEl || !btn) return Promise.resolve();
    return getActiveTab().then(function (tab) {
      var origin = Store.normalizeOrigin(tab && tab.url);
      if (!origin) {
        originEl.textContent = '当前页地址不可读取';
        statusEl.textContent = '不适用';
        statusEl.className = 'tag';
        btn.classList.add('hidden');
        state.sitePermit = { origin: '', allowed: false };
        return;
      }
      originEl.textContent = origin;
      var pattern = origin + '/*';
      var list = Array.isArray(state.settings.autoCollectOrigins) ? state.settings.autoCollectOrigins : [];
      var inList = list.indexOf(origin) !== -1;
      return permissionsContains(pattern).then(function (has) {
        var allowed = inList && has;
        state.sitePermit = { origin: origin, allowed: allowed };
        statusEl.textContent = allowed ? '已允许' : '未允许';
        statusEl.className = 'tag ' + (allowed ? 'ai-cleaned' : 'ai-pending');
        btn.classList.remove('hidden');
        btn.dataset.mode = allowed ? 'revoke' : 'grant';
        btn.textContent = allowed ? '移除该站点授权' : '允许当前站点自动采集';
      });
    }).catch(function () { /* 忽略：当前标签页可能不可访问 */ });
  }

  var sitePermitTimer = null;
  function scheduleSitePermitRefresh() {
    if (sitePermitTimer) clearTimeout(sitePermitTimer);
    sitePermitTimer = setTimeout(function () {
      sitePermitTimer = null;
      refreshSitePermitUI();
    }, 250);
  }

  function handleSitePermitClick() {
    var btn = $('btn-site-autocollect');
    if (!btn || btn.disabled) return;
    var mode = btn.dataset.mode || 'grant';
    btn.disabled = true;
    var currentTab = null;
    getActiveTab().then(function (tab) {
      currentTab = tab;
      var origin = Store.normalizeOrigin(tab && tab.url);
      if (!origin) {
        throw new Error('无法读取当前页面地址：请先在要自动采集的网页上点击浏览器工具栏的扩展图标');
      }
      var pattern = origin + '/*';
      if (mode === 'revoke') {
        return permissionsRemove(pattern).then(function () {
          var origins = (state.settings.autoCollectOrigins || []).filter(function (o) { return o !== origin; });
          return Store.saveSettings({ autoCollectOrigins: origins, autoCollect: origins.length ? state.settings.autoCollect : false });
        }).then(function (merged) {
          state.settings = merged;
          applySettingsToUI(false);
          showToast('已移除 ' + origin + ' 的自动采集授权');
        });
      }
      return permissionsContains(pattern).then(function (has) {
        return has ? true : permissionsRequest(pattern);
      }).then(function (granted) {
        if (!granted) throw new Error('未授权访问 ' + origin + '，自动采集未开启');
        var origins = (state.settings.autoCollectOrigins || []).slice();
        if (origins.indexOf(origin) === -1) origins.push(origin);
        return Store.saveSettings({ autoCollect: true, autoCollectOrigins: origins });
      }).then(function (merged) {
        state.settings = merged;
        applySettingsToUI(false);
        showToast('已允许 ' + origin + ' 自动采集（仅对该站点生效）', 3600);
        if (currentTab && currentTab.id != null) {
          return injectContentScripts(currentTab.id).catch(function () { /* 当前页无需重新加载，下次浏览也会生效 */ });
        }
      });
    }).catch(function (err) {
      showToast((err && err.message) || '站点授权失败', 4500);
    }).then(function () {
      btn.disabled = false;
      applySettingsToUI(false);
      return refreshSitePermitUI();
    });
  }

  function setAutoCollect(enabled) {
    if (!enabled) {
      return Store.saveSettings({ autoCollect: false }).then(function (merged) {
        state.settings = merged;
        applySettingsToUI(false);
        refreshSitePermitUI();
        showToast('已关闭「浏览时自动采集」');
      });
    }
    return getActiveTab().then(function (tab) {
      var origin = Store.normalizeOrigin(tab && tab.url);
      if (!tab || tab.id == null || !origin) {
        throw new Error('请先在要自动采集的网页上点击浏览器工具栏的扩展图标，再开启自动采集');
      }
      var pattern = origin + '/*';
      return permissionsContains(pattern).then(function (has) {
        return has ? true : permissionsRequest(pattern);
      }).then(function (granted) {
        if (!granted) throw new Error('未授权访问 ' + origin + '，自动采集未开启');
        var origins = (state.settings.autoCollectOrigins || []).slice();
        if (origins.indexOf(origin) === -1) origins.push(origin);
        return Store.saveSettings({ autoCollect: true, autoCollectOrigins: origins });
      }).then(function (merged) {
        state.settings = merged;
        applySettingsToUI(false);
        refreshSitePermitUI();
        showToast('已开启「浏览时自动采集」：仅对已授权站点生效（当前 ' + origin + '）', 3800);
        return injectContentScripts(tab.id).catch(function () { /* 当前页无需重新加载 */ });
      });
    }).catch(function (err) {
      showToast((err && err.message) || '开启自动采集失败', 4500);
      applySettingsToUI(false);
    });
  }

  function bindEvents() {
    // Tabs
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        switchTab(this.dataset.tab);
      });
    }

    // Header
    $('btn-collect').addEventListener('click', handleCollectClick);
    $('auto-collect-toggle').addEventListener('change', function () {
      setAutoCollect(this.checked);
    });
    $('btn-site-autocollect').addEventListener('click', handleSitePermitClick);

    // 数据发送同意（不可绕过）：遮罩与常驻横幅
    $('consent-overlay').addEventListener('click', function (e) { e.stopPropagation(); });
    $('consent-checkbox').addEventListener('change', renderConsentUI);
    $('btn-consent-accept').addEventListener('click', acceptDataConsent);
    $('btn-consent-local').addEventListener('click', function () {
      state.consentDeferred = true;
      renderConsentUI();
    });
    $('btn-consent-open').addEventListener('click', function () {
      state.consentDeferred = false;
      renderConsentUI();
    });
    $('btn-consent-revoke').addEventListener('click', revokeDataConsent);

    // Leads tab filters
    $('lead-search').addEventListener('input', renderLeadsTab);
    $('lead-site-filter').addEventListener('change', renderLeadsTab);
    $('lead-sort').addEventListener('change', renderLeadsTab);
    $('lead-has-contact').addEventListener('change', renderLeadsTab);

    $('leads-list').addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target) return;
      var action = target.dataset.action;
      if (action === 'copy-value') {
        copyText(target.dataset.copy, '已复制：' + target.dataset.copy);
      } else if (action === 'toggle-snippet') {
        var snippet = target.parentNode.querySelector('.lead-snippet');
        if (!snippet) return;
        var expanded = snippet.classList.toggle('expanded');
        target.textContent = expanded ? '收起' : '展开全文';
      } else if (action === 'delete-lead') {
        var id = target.dataset.id;
        Store.deleteLead(id).then(function () {
          showToast('已删除该条线索');
          return refreshState();
        }).then(renderAll);
      } else if (action === 'copy-lead-contacts') {
        var lead = getLeadById(target.dataset.id);
        if (lead) copyText(Export.contactLine(lead.contacts), '已复制该条线索的联系方式');
      }
    });

    // AI tab
    $('mode-switch').addEventListener('click', function (e) {
      var btn = e.target.closest('.mode-btn');
      if (!btn || !btn.dataset.mode) return;
      setMode(btn.dataset.mode);
    });
    $('btn-goto-settings').addEventListener('click', function () { switchTab('settings'); });
    $('btn-ai-run').addEventListener('click', function () { runAICleaning(null); });
    $('btn-ai-stop').addEventListener('click', function () {
      state.aiAbort = true;
      showToast('将在当前请求完成后停止…');
    });
    $('ai-force-rerun').addEventListener('change', renderAITab);
    $('ai-filter').addEventListener('change', renderAITab);
    $('ai-sort').addEventListener('change', renderAITab);

    $('ai-list').addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target) return;
      var action = target.dataset.action;
      var lead = getLeadById(target.dataset.id);
      if (!lead) return;
      if (action === 'clean-one') {
        runAICleaning(lead.id);
      } else if (action === 'copy-outreach') {
        if (lead.ai && lead.ai.outreach) copyText(lead.ai.outreach, '已复制' + (leadAIMode(lead) === 'trade' ? '英文开发信' : '文案'));
      } else if (action === 'copy-lead-contacts') {
        copyText(Export.contactLine(lead.contacts), '已复制该条线索的联系方式');
      } else if (action === 'copy-value') {
        copyText(target.dataset.copy, '已复制：' + target.dataset.copy);
      }
    });

    // Export tab
    $('btn-export-csv').addEventListener('click', handleExportCSV);
    $('btn-copy-contacts').addEventListener('click', handleCopyContacts);
    $('btn-copy-outreach').addEventListener('click', handleCopyOutreach);
    $('btn-feishu-push').addEventListener('click', handleFeishuPush);

    // Settings tab
    $('setting-auto-collect').addEventListener('change', function () {
      setAutoCollect(this.checked);
    });
    $('setting-domain-dedup').addEventListener('change', function () {
      var v = this.checked;
      Store.saveSettings({ domainDedup: v }).then(function (merged) {
        state.settings = merged;
        showToast(v ? '已开启同域名内容去重' : '已关闭同域名内容去重');
      });
    });
    $('setting-dark-mode').addEventListener('change', function () {
      var v = this.checked;
      Store.saveSettings({ darkMode: v }).then(function (merged) {
        state.settings = merged;
        applySettingsToUI(false);
      });
    });
    $('setting-provider').addEventListener('change', function () {
      var v = this.value;
      updateProviderGroups();
      Store.saveSettings({ aiProvider: v }).then(function (merged) {
        state.settings = merged;
        renderAITab();
      });
    });
    $('btn-save-settings').addEventListener('click', handleSaveSettings);
    $('btn-test-ai').addEventListener('click', handleTestAI);
    $('btn-clear-leads').addEventListener('click', function () {
      if (!window.confirm('确定清空全部线索吗？此操作不可恢复，建议先导出 CSV。')) return;
      Store.clearLeads().then(function () {
        showToast('已清空全部线索');
        return refreshState();
      }).then(renderAll);
    });
  }

  function onStorageChanged(changes, area) {
    if (area !== 'local') return;
    if (changes.settings) {
      state.settings = Object.assign({}, Store.DEFAULT_SETTINGS, changes.settings.newValue || {});
      applySettingsToUI(false);
      renderAITab();
      renderExportTab();
      refreshSitePermitUI();
    }
    if (changes.leads) {
      state.leads = Array.isArray(changes.leads.newValue) ? changes.leads.newValue : [];
      renderStats();
      renderLeadsTab();
      renderAITab();
      renderExportTab();
      renderSettingsStats();
    }
  }

  function init() {
    bindEvents();
    chrome.storage.onChanged.addListener(onStorageChanged);
    // 切换标签页 / 窗口焦点时刷新「当前站点自动采集授权」状态
    if (chrome.tabs && chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(scheduleSitePermitRefresh);
    if (chrome.windows && chrome.windows.onFocusChanged) {
      chrome.windows.onFocusChanged.addListener(function (winId) {
        if (winId !== chrome.windows.WINDOW_ID_NONE) scheduleSitePermitRefresh();
      });
    }
    refreshState().then(function () {
      applySettingsToUI(true);
      renderAll();
      refreshSitePermitUI();
    }).catch(function (err) {
      showToast('初始化失败：' + (err.message || err), 5000);
    });
  }

  init();
})();
