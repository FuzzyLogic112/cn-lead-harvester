/*
 * CN Lead Harvester - AI 线索清洗：DeepSeek / OpenAI 兼容 / Google Gemini
 * 纯函数 + fetch 调用，可在侧边栏页面与 Node 测试中复用（测试时注入 fetchImpl）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CNLHAI = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PROVIDERS = {
    deepseek: {
      id: 'deepseek',
      label: 'DeepSeek',
      defaultModel: 'deepseek-chat',
      defaultBaseUrl: 'https://api.deepseek.com/v1'
    },
    openai: {
      id: 'openai',
      label: 'OpenAI 兼容',
      defaultModel: '',
      defaultBaseUrl: ''
    },
    gemini: {
      id: 'gemini',
      label: 'Google Gemini',
      defaultModel: 'gemini-2.5-flash',
      defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta'
    }
  };

  var JOB_TYPES = ['真招聘', '真外包', '广告/水贴', '其他'];

  /* ===================================================================
   * 三种清洗模式：job（求职/招聘）| freelance（外包/接单）| trade（外贸/商业情报）
   * =================================================================== */
  var MODES = {
    job: {
      id: 'job',
      label: '求职 / 招聘',
      emoji: '💼',
      shortLabel: '求职',
      postTypes: ['真招聘', '真外包', '广告/水贴', '其他'],
      defaultPostType: '其他',
      outreachLabel: '破冰打招呼 / 自荐文案',
      focus: '识别公司、岗位、薪资、城市/远程与岗位类型，生成中文破冰自荐文案',
      profileLabel: '【用户背景 / 技能简介】',
      profileFallback: '（用户未填写背景，请按通用互联网 / 技术从业者评估匹配度）',
      systemPrompt: [
        '你是一名严谨的中文线索分析助手，负责把国内招聘、外包、兼职、合作类网页的原始内容整理成结构化字段，并评估它和用户背景的匹配度。',
        '只输出一个合法的 JSON 对象，不要输出 Markdown 代码块标记、解释文字或多余内容。',
        'postType 只能是：真招聘、真外包、广告/水贴、其他。',
        'fitScore 必须是 1 到 5 的整数：1=完全不匹配，2=基本不匹配，3=一般，4=比较匹配，5=非常匹配。广告/水贴类最多给 2 分。'
      ].join('\n')
    },
    freelance: {
      id: 'freelance',
      label: '外包 / 接单',
      emoji: '🛠️',
      shortLabel: '外包',
      postTypes: ['真外包', '真需求', '广告/水贴', '其他'],
      defaultPostType: '其他',
      outreachLabel: '接单自荐 / 报价文案',
      focus: '识别客户/发布方、项目、预算、工期、技术栈/交付要求，生成中文接单自荐文案',
      profileLabel: '【接单方背景 / 技能简介】',
      profileFallback: '（用户未填写接单背景，请按通用软件/设计/内容外包接单方评估匹配度）',
      systemPrompt: [
        '你是一名严谨的中文外包/接单线索分析助手，负责把国内外包、众包、兼职、私活项目页面整理成结构化字段，并评估它和接单方背景的匹配度。',
        '只输出一个合法的 JSON 对象，不要输出 Markdown 代码块标记、解释文字或多余内容。',
        'postType 只能是：真外包、真需求、广告/水贴、其他。',
        'fitScore 必须是 1 到 5 的整数：1=完全不匹配，2=基本不匹配，3=一般，4=比较匹配，5=非常匹配。广告/水贴类最多给 2 分。',
        'outreach 用中文撰写，突出可复用成熟方案、相关案例、快速交付与可执行报价，不夸大、不编造。'
      ].join('\n')
    },
    trade: {
      id: 'trade',
      label: '外贸 / 商业情报',
      emoji: '🌍',
      shortLabel: '外贸',
      postTypes: ['高意向客户', '普通企业', '无效页'],
      defaultPostType: '普通企业',
      outreachLabel: '英文 Cold Email / 开发信',
      focus: '识别公司、主营业务/产品、目标市场、关键联系人，并撰写英文 Cold Email',
      profileLabel: '【我方公司 / 产品简介（用于匹配与开发信）】',
      profileFallback: '（用户未填写公司与产品背景，请按通用 B2B 外贸供应商评估匹配度，开发信保持专业克制）',
      systemPrompt: [
        '你是一名严谨的外贸与 B2B 商业情报分析助手，负责把企业官网、外贸黄页、行业目录、社交媒体等页面整理成结构化字段，判断其外贸客户意向，并评估与我方业务的匹配度。',
        '只输出一个合法的 JSON 对象，不要输出 Markdown 代码块标记、解释文字或多余内容。',
        'postType 只能是：高意向客户、普通企业、无效页。',
        'fitScore 必须是 1 到 5 的整数：1=完全不匹配，2=基本不匹配，3=一般，4=比较匹配，5=非常匹配。无效页/广告最多给 1-2 分。',
        'outreach 必须是一封可直接发送的英文 Cold Email（开发信）：简洁、专业、B2B 口吻，80-140 词，包含个性化开场、价值主张和明确的下一步行动。不要使用未替换的占位符（如 [Name]）。'
      ].join('\n')
    }
  };

  var MODE_ORDER = ['job', 'freelance', 'trade'];
  var SYSTEM_PROMPT = MODES.job.systemPrompt;

  function normalizeMode(mode) {
    var m = String(mode || '').trim().toLowerCase();
    return MODES[m] ? m : 'job';
  }

  function getModeMeta(mode) {
    return MODES[normalizeMode(mode)];
  }

  function getSystemPrompt(mode) {
    return MODES[normalizeMode(mode)].systemPrompt;
  }

  function buildOutputTemplate(mode) {
    if (mode === 'freelance') {
      return [
        '{',
        '  "client": "客户/发布方名称（公司、团队或个人昵称），未提及填“未提及”",',
        '  "projectTitle": "项目/需求名称，如“小程序开发”“数据采集脚本外包”",',
        '  "budget": "预算/报价（如“预算 5000 元”“¥12,000”“按里程碑结算”），未提及填“未提及”",',
        '  "duration": "工期/截止时间（如“2 周”“截止 2026-12-05”），未提及填“未提及”",',
        '  "techStack": "技术栈/交付要求（如“Vue3 + Node.js，需交付源码与部署文档”），未提及填“未提及”",',
        '  "contact": "真实联系方式（结合已提取信息和正文，如微信号/手机/邮箱）；没有填“未找到”",',
        '  "postType": "只能是以下之一：真外包、真需求、广告/水贴、其他",',
        '  "fitScore": 1 到 5 的整数（1=完全不匹配，5=非常匹配；广告/水贴给 1-2 分）",',
        '  "reason": "一句话推荐理由，40 字以内",',
        '  "outreach": "中文接单自荐/投标文案，50-100 字，突出可复用成熟方案、相关经验、快速交付与可执行报价"',
        '}'
      ].join('\n');
    }
    if (mode === 'trade') {
      return [
        '{',
        '  "companyName": "Company name; write \"未提及\" if not mentioned",',
        '  "mainBusiness": "主营业务/产品 (main products or services)",',
        '  "targetMarket": "所在国家/目标市场 (country / target market)",',
        '  "decisionMaker": "关键联系人/职位 (contact name, title or team)",',
        '  "contact": "Real contact details found (email / phone / LinkedIn / WhatsApp); write \"未找到\" if none",',
        '  "postType": "只能是以下之一：高意向客户、普通企业、无效页",',
        '  "fitScore": 1 到 5 的整数（1=完全不匹配，5=非常匹配；无效页/广告给 1-2 分）",',
        '  "reason": "一句话推荐理由，40 字以内（用中文）",',
        '  "outreach": "English cold email draft: concise, professional B2B outreach, 80-140 words, with a personalized opening, clear value proposition and a specific call to action"',
        '}'
      ].join('\n');
    }
    return [
      '{',
      '  "company": "公司或发布方名称，未提及填“未提及”",',
      '  "roleTitle": "岗位或需求名称，如“前端开发工程师”“小程序外包”",',
      '  "salary": "薪资或预算（如“15-25K·13薪”“预算 5000 元”），未提及填“未提及”",',
      '  "location": "城市/是否远程（如“北京·现场”“远程”“杭州/可远程”），未提及填“未提及”",',
      '  "contact": "真实联系方式（结合已提取信息和正文，如微信号/手机/邮箱）；没有填“未找到”",',
      '  "postType": "只能是以下之一：真招聘、真外包、广告/水贴、其他",',
      '  "fitScore": 1 到 5 的整数（1=完全不匹配，5=非常匹配；广告/水贴给 1-2 分）",',
      '  "reason": "一句话推荐理由，40 字以内",',
      '  "outreach": "一句可直接复制发给对方的破冰打招呼/自荐文案，自然口语，50 字以内，结合对方需求与用户背景"',
      '}'
    ].join('\n');
  }

  function buildUserPrompt(lead, profile, mode) {
    var m = normalizeMode(mode);
    var meta = MODES[m];
    var c = (lead && lead.contacts) || {};
    var lines = [];
    lines.push('【当前任务模式】' + meta.emoji + ' ' + meta.label + ' — ' + meta.focus);
    lines.push('');
    lines.push(meta.profileLabel);
    var p = String(profile || '').trim();
    lines.push(p || meta.profileFallback);
    lines.push('');
    lines.push('【待分析的国内线索页面】');
    lines.push('标题：' + (lead && lead.title || ''));
    lines.push('站点：' + (lead && lead.siteName || '') + '（' + (lead && lead.domain || '') + '）');
    lines.push('链接：' + (lead && lead.url || ''));
    if (lead && lead.publishedAt) lines.push('发布时间：' + lead.publishedAt);
    lines.push('系统已提取到的联系方式：');
    lines.push('- 邮箱：' + ((c.emails || []).join('；') || '无'));
    lines.push('- 手机：' + ((c.phones || []).join('；') || '无'));
    lines.push('- 座机：' + ((c.landlines || []).join('；') || '无'));
    lines.push('- 微信：' + ((c.wechat || []).join('；') || '无'));
    if ((c.base64 || []).length) {
      lines.push('- Base64 解码：' + c.base64.map(function (b) {
        return b.raw + ' → ' + b.decoded + '（' + b.type + '）';
      }).join('；'));
    }
    lines.push('');
    lines.push('【页面正文】');
    lines.push('"""');
    lines.push(String(lead && lead.contentText || '').slice(0, 5000));
    lines.push('"""');
    lines.push('');
    lines.push('请严格输出如下 JSON（不要带任何额外文字或代码块标记）：');
    lines.push(buildOutputTemplate(m));
    return lines.join('\n');
  }

  function parseAIJson(text) {
    if (!text || !String(text).trim()) throw new Error('AI 返回为空');
    var t = String(text).trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try {
      return JSON.parse(t);
    } catch (e) { /* try harder */ }
    var start = t.indexOf('{');
    var end = t.lastIndexOf('}');
    if (start !== -1 && end > start) {
      var sub = t.slice(start, end + 1);
      try {
        return JSON.parse(sub);
      } catch (e2) { /* try common fixes */ }
      try {
        return JSON.parse(sub.replace(/,\s*([}\]])/g, '$1'));
      } catch (e3) { /* fallthrough */ }
    }
    throw new Error('无法解析 AI 返回的 JSON：' + t.slice(0, 120));
  }

  function normalizePostType(value, mode) {
    var m = normalizeMode(mode);
    var meta = MODES[m];
    var s = String(value == null ? '' : value).trim();
    if (!s) return meta.defaultPostType;
    if (meta.postTypes.indexOf(s) !== -1) return s;
    if (m === 'job') {
      if (/外包|兼职|私活|接单|合作|项目|驻场|约稿/.test(s)) return '真外包';
      if (/广告|水贴|引流|拉群|课程|培训|无关|推广|营销/.test(s)) return '广告/水贴';
      if (/招聘|全职|岗位|求职|内推|校招|社招/.test(s)) return '真招聘';
      return s.slice(0, 10);
    }
    if (m === 'freelance') {
      if (/广告|水贴|引流|拉群|课程|培训|无关|推广|营销/.test(s)) return '广告/水贴';
      if (/外包|众包|私活|项目|驻场|约稿|开发|设计|制作|交付/.test(s)) return '真外包';
      if (/需求|接单|兼职|合作|招募/.test(s)) return '真需求';
      return '其他';
    }
    // trade
    if (/高意向|强烈|明确需求|精准|采购|询盘|进口商|采购商|批发|经销|distributor|buyer|importer|wholesale|procurement/i.test(s)) return '高意向客户';
    if (/无效|404|错误|无关|广告|垃圾|登录|注册|验证码|封禁|parked|error|not found|login|sign in/i.test(s)) return '无效页';
    if (/普通企业|企业|公司|官网|manufacturer|supplier|factory|company/i.test(s)) return '普通企业';
    return '普通企业';
  }

  function normalizeJobType(value) {
    return normalizePostType(value, 'job');
  }

  function normalizeAIResult(obj, mode) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('AI 返回格式无效（不是 JSON 对象）');
    }
    var m = normalizeMode(mode || obj.mode);
    var score = Number(obj.fitScore != null ? obj.fitScore : (obj.score != null ? obj.score : obj.fit_score));
    if (!isFinite(score)) score = 3;
    score = Math.max(1, Math.min(5, Math.round(score)));

    function pick() {
      for (var i = 0; i < arguments.length; i++) {
        var k = arguments[i];
        if (obj[k] != null && String(obj[k]).trim() !== '') return String(obj[k]).trim();
      }
      return '';
    }

    var postType = normalizePostType(pick('postType', 'post_type', 'jobType', 'type', '类型', '岗位类型', '帖子类型'), m);
    var result = {
      status: 'cleaned',
      mode: m,
      contact: pick('contact', '联系方式', '真实联系方式') || '未找到',
      postType: postType,
      fitScore: score,
      reason: pick('reason', '推荐理由') || '',
      outreach: pick('outreach', 'opener', 'greeting', 'coldEmail', 'cold_email', 'email', '破冰文案', '开发信') || '',
      cleanedAt: new Date().toISOString(),
      model: '',
      error: ''
    };

    if (m === 'job') {
      result.company = pick('company', '公司', '公司/发布方', '发布方') || '未提及';
      result.roleTitle = pick('roleTitle', 'role', 'title', '岗位', '岗位/需求名称', '需求名称') || '未提及';
      result.salary = pick('salary', '薪资', '薪资/预算') || '未提及';
      result.location = pick('location', 'city', '城市', '城市/是否远程') || '未提及';
      result.jobType = postType; // 兼容旧版字段名
    } else if (m === 'freelance') {
      result.client = pick('client', '客户', '客户/发布方', 'company', '公司', '公司/发布方', '发布方') || '未提及';
      result.projectTitle = pick('projectTitle', 'project', 'title', '项目名称', '需求名称', '岗位/需求名称') || '未提及';
      result.budget = pick('budget', '预算', '预算/报价', 'salary', '薪资') || '未提及';
      result.duration = pick('duration', 'deadline', 'period', '工期', '工期/截止', '截止时间') || '未提及';
      result.techStack = pick('techStack', 'tech_stack', 'stack', 'requirements', '技术栈', '技术栈/交付要求', '交付要求') || '未提及';
    } else {
      result.companyName = pick('companyName', 'company_name', 'company', '公司名称', '公司') || '未提及';
      result.mainBusiness = pick('mainBusiness', 'main_business', 'business', 'products', '主营业务', '主营业务/产品') || '未提及';
      result.targetMarket = pick('targetMarket', 'target_market', 'market', 'country', '目标市场', '所在国家/目标市场') || '未提及';
      result.decisionMaker = pick('decisionMaker', 'decision_maker', 'contactPerson', 'keyContact', '关键联系人', '关键联系人/职位') || '未提及';
    }
    return result;
  }

  function AIHttpError(status, detail) {
    var err = new Error('HTTP ' + status + (detail ? '：' + detail : ''));
    err.name = 'AIHttpError';
    err.status = status;
    err.detail = detail || '';
    return err;
  }

  function describeError(err) {
    if (!err) return '未知错误';
    var status = err.status;
    var detail = err.detail ? '（' + String(err.detail).slice(0, 160) + '）' : '';
    if (status === 401 || status === 403) return 'API Key 无效或没有权限' + detail;
    if (status === 402) return '账户余额不足' + detail;
    if (status === 429) return '请求过于频繁或额度用尽，请稍后重试' + detail;
    if (status === 404) return '接口地址或模型名称不正确（HTTP 404）' + detail;
    if (status >= 500) return 'AI 服务暂时不可用' + detail;
    if (err.name === 'AbortError') return '请求超时（60 秒）';
    if (/Failed to fetch|NetworkError|Load failed/i.test(String(err.message || ''))) {
      return '网络请求失败：请检查网络连接；若使用自定义接口地址，请确认已允许访问该域名，且接口允许浏览器跨域访问（Base URL 一般以 /v1 结尾）';
    }
    return (err.message || String(err)) + detail;
  }

  function buildChatCompletionsUrl(base) {
    var b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    if (/\/chat\/completions$/i.test(b)) return b;
    try {
      var u = new URL(b);
      if (u.pathname === '' || u.pathname === '/') {
        return b + '/v1/chat/completions';
      }
    } catch (e) { /* ignore */ }
    return b + '/chat/completions';
  }

  function resolveChatConfig(settings) {
    var s = settings || {};
    var provider = s.aiProvider || 'deepseek';
    if (provider === 'deepseek') {
      var key = String(s.deepseekKey || '').trim();
      if (!key) throw new Error('请先在「设置」中填写 DeepSeek API Key');
      var model = String(s.deepseekModel || '').trim() || PROVIDERS.deepseek.defaultModel;
      var base = String(s.deepseekBaseUrl || '').trim() || PROVIDERS.deepseek.defaultBaseUrl;
      return { provider: provider, url: buildChatCompletionsUrl(base), key: key, model: model };
    }
    if (provider === 'openai') {
      var baseUrl = String(s.openaiBaseUrl || '').trim();
      if (!baseUrl) throw new Error('请先在「设置」中填写 OpenAI 兼容接口的 Base URL');
      var oKey = String(s.openaiKey || '').trim();
      if (!oKey) throw new Error('请先在「设置」中填写 OpenAI 兼容接口的 API Key');
      var oModel = String(s.openaiModel || '').trim();
      if (!oModel) throw new Error('请先在「设置」中填写模型名称（如 qwen-plus、glm-4-flash、gpt-4o-mini）');
      return { provider: provider, url: buildChatCompletionsUrl(baseUrl), key: oKey, model: oModel };
    }
    throw new Error('当前 AI 服务商不支持 Chat Completions 接口：' + provider);
  }

  function resolveGeminiConfig(settings) {
    var s = settings || {};
    var key = String(s.geminiKey || '').trim();
    if (!key) throw new Error('请先在「设置」中填写 Gemini API Key');
    var model = String(s.geminiModel || '').trim() || PROVIDERS.gemini.defaultModel;
    var base = String(s.geminiBaseUrl || '').trim() || PROVIDERS.gemini.defaultBaseUrl;
    base = base.replace(/\/+$/, '');
    return {
      provider: 'gemini',
      url: base + '/models/' + encodeURIComponent(model) + ':generateContent',
      key: key,
      model: model
    };
  }

  function isAIConfigured(settings) {
    var s = settings || {};
    var provider = s.aiProvider || 'deepseek';
    if (provider === 'deepseek') return Boolean(String(s.deepseekKey || '').trim());
    if (provider === 'openai') {
      return Boolean(String(s.openaiBaseUrl || '').trim() && String(s.openaiKey || '').trim() && String(s.openaiModel || '').trim());
    }
    if (provider === 'gemini') return Boolean(String(s.geminiKey || '').trim());
    return false;
  }

  function fetchWithTimeout(fetchFn, url, options, timeoutMs) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs || 60000);
    options = Object.assign({}, options, { signal: controller.signal });
    return Promise.resolve().then(function () {
      return fetchFn(url, options);
    }).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function readErrorDetail(res, text) {
    try {
      var j = JSON.parse(text);
      if (j && j.error) {
        if (typeof j.error === 'string') return j.error;
        return j.error.message || JSON.stringify(j.error).slice(0, 160);
      }
      if (j && j.message) return j.message;
    } catch (e) { /* ignore */ }
    return String(text || '').slice(0, 160);
  }

  function chatCompletion(config, messages, fetchFn, options) {
    var opts = options || {};
    var body = {
      model: config.model,
      messages: messages,
      temperature: opts.temperature == null ? 0.2 : opts.temperature,
      stream: false
    };
    function attempt(useJsonFormat) {
      var payload = Object.assign({}, body);
      if (useJsonFormat) payload.response_format = { type: 'json_object' };
      return fetchWithTimeout(fetchFn, config.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + config.key
        },
        body: JSON.stringify(payload)
      }, opts.timeoutMs || 60000).then(function (res) {
        return res.text().then(function (text) {
          return { res: res, text: text };
        });
      });
    }
    return attempt(true).then(function (first) {
      if (!first.res.ok && first.res.status === 400 && /response_format|json_object/i.test(first.text)) {
        return attempt(false);
      }
      return first;
    }).then(function (out) {
      if (!out.res.ok) {
        throw AIHttpError(out.res.status, readErrorDetail(out.res, out.text));
      }
      var data;
      try {
        data = JSON.parse(out.text);
      } catch (e) {
        throw new Error('接口返回的不是 JSON：' + String(out.text).slice(0, 120));
      }
      var choice = data && data.choices && data.choices[0];
      var content = choice && ((choice.message && choice.message.content) || choice.text);
      if (!content) throw new Error('接口未返回内容');
      return content;
    });
  }

  function geminiGenerate(config, systemPrompt, userPrompt, fetchFn, options) {
    var opts = options || {};
    var body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: opts.temperature == null ? 0.2 : opts.temperature,
        responseMimeType: 'application/json',
        maxOutputTokens: 4096
      }
    };
    return fetchWithTimeout(fetchFn, config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.key
      },
      body: JSON.stringify(body)
    }, opts.timeoutMs || 60000).then(function (res) {
      return res.text().then(function (text) {
        if (!res.ok) {
          throw AIHttpError(res.status, readErrorDetail(res, text));
        }
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          throw new Error('Gemini 返回的不是 JSON：' + String(text).slice(0, 120));
        }
        var cand = data && data.candidates && data.candidates[0];
        var parts = (cand && cand.content && cand.content.parts) || [];
        var out = parts.filter(function (p) { return p && !p.thought; }).map(function (p) { return p.text || ''; }).join('');
        if (!out) {
          var reason = cand && cand.finishReason ? '（' + cand.finishReason + '）' : '';
          throw new Error('Gemini 未返回内容' + reason);
        }
        return out;
      });
    });
  }

  function cleanLead(settings, lead, fetchFn) {
    var s = settings || {};
    var f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.reject(new Error('当前环境不支持 fetch'));
    var provider = s.aiProvider || 'deepseek';
    if (provider === 'none') return Promise.reject(new Error('AI 已关闭，请先在「设置」中选择服务商'));
    var mode = normalizeMode(s.mode);
    var systemPrompt = getSystemPrompt(mode);
    var userPrompt = buildUserPrompt(lead, s.profile, mode);
    var cfg;
    var request;
    try {
      if (provider === 'gemini') {
        cfg = resolveGeminiConfig(s);
        request = geminiGenerate(cfg, systemPrompt, userPrompt, f).then(function (text) {
          return text;
        });
      } else {
        cfg = resolveChatConfig(s);
        request = chatCompletion(cfg, [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ], f);
      }
    } catch (err) {
      return Promise.reject(err);
    }
    return request.then(function (text) {
      var parsed = parseAIJson(text);
      var result = normalizeAIResult(parsed, mode);
      result.model = cfg.model;
      result.cleanedAt = new Date().toISOString();
      return result;
    });
  }

  function testConnection(settings, fetchFn) {
    var s = settings || {};
    var f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.reject(new Error('当前环境不支持 fetch'));
    var provider = s.aiProvider || 'deepseek';
    if (provider === 'gemini') {
      var gcfg;
      try { gcfg = resolveGeminiConfig(s); } catch (err) { return Promise.reject(err); }
      return geminiGenerate(gcfg, '你是连接测试助手，只输出 JSON。', '请只输出：{"ok":true}', f)
        .then(function (text) { return { ok: true, model: gcfg.model, sample: text.slice(0, 80) }; });
    }
    var cfg;
    try { cfg = resolveChatConfig(s); } catch (err) { return Promise.reject(err); }
    return chatCompletion(cfg, [
      { role: 'system', content: '你是连接测试助手，只输出 JSON。' },
      { role: 'user', content: '请只输出：{"ok":true}' }
    ], f, { temperature: 0 }).then(function (text) {
      return { ok: true, model: cfg.model, sample: String(text).slice(0, 80) };
    });
  }

  return {
    PROVIDERS: PROVIDERS,
    JOB_TYPES: JOB_TYPES,
    MODES: MODES,
    MODE_ORDER: MODE_ORDER,
    SYSTEM_PROMPT: SYSTEM_PROMPT,
    normalizeMode: normalizeMode,
    getModeMeta: getModeMeta,
    getSystemPrompt: getSystemPrompt,
    buildOutputTemplate: buildOutputTemplate,
    buildUserPrompt: buildUserPrompt,
    buildChatCompletionsUrl: buildChatCompletionsUrl,
    parseAIJson: parseAIJson,
    normalizePostType: normalizePostType,
    normalizeJobType: normalizeJobType,
    normalizeAIResult: normalizeAIResult,
    describeError: describeError,
    isAIConfigured: isAIConfigured,
    resolveChatConfig: resolveChatConfig,
    resolveGeminiConfig: resolveGeminiConfig,
    cleanLead: cleanLead,
    testConnection: testConnection
  };
});
