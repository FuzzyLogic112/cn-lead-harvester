/*
 * CN Lead Harvester - 导出与飞书同步（CSV 带 UTF-8 BOM、联系方式汇总文本、飞书卡片/多维表格载荷）
 * Pure helpers shared by the side panel UI and Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CNLHExport = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BOM = '\uFEFF';
  var CRLF = '\r\n';

  var MODE_META = {
    job: {
      id: 'job',
      label: '求职 / 招聘',
      emoji: '💼',
      shortLabel: '求职',
      outreachLabel: '破冰文案'
    },
    freelance: {
      id: 'freelance',
      label: '外包 / 接单',
      emoji: '🛠️',
      shortLabel: '外包',
      outreachLabel: '接单自荐 / 报价文案'
    },
    trade: {
      id: 'trade',
      label: '外贸 / 商业情报',
      emoji: '🌍',
      shortLabel: '外贸',
      outreachLabel: '英文 Cold Email / 开发信'
    }
  };

  function normalizeMode(mode) {
    var m = String(mode || '').trim().toLowerCase();
    return MODE_META[m] ? m : 'job';
  }

  function resolveLeadMode(lead) {
    return normalizeMode(lead && lead.ai && lead.ai.mode);
  }

  function postTypeOf(ai) {
    var a = ai || {};
    return a.postType || a.jobType || '';
  }

  // 通用列 + 各模式专属列（混合模式线索可导出到同一张表）
  var CSV_HEADERS = [
    '标题', '站点', '域名', '来源链接', '采集时间', '发布时间',
    '邮箱', '手机', '座机', '微信', 'Base64解码', '混淆邮箱',
    '线索模式',
    '公司/发布方', '岗位/需求名称', '薪资/预算', '城市/是否远程',
    '客户/发布方', '项目名称', '预算/报价', '工期/截止', '技术栈/交付要求',
    '公司名称', '主营业务/产品', '目标市场', '关键联系人/职位',
    '真实联系方式', '帖子类型', '匹配分', '推荐理由', '破冰/开发信文案',
    'AI清洗状态', 'AI清洗时间', '正文摘要'
  ];

  function aiStatusLabel(ai) {
    var status = ai && ai.status;
    if (status === 'cleaned') return '已清洗';
    if (status === 'error') return '清洗失败';
    return '未清洗';
  }

  // 防止 CSV 公式注入（以 = + - @ 或制表符/回车开头的单元格在 Excel 中会被当成公式）
  function escapeCSV(value) {
    var s = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function joinList(list, sep) {
    return (Array.isArray(list) ? list : []).join(sep || '; ');
  }

  function base64Text(contacts) {
    var list = (contacts && contacts.base64) || [];
    return list.map(function (b) {
      return b.raw + ' → ' + b.decoded;
    }).join('; ');
  }

  function leadToCSVRow(lead) {
    var c = lead.contacts || {};
    var a = lead.ai || {};
    var mode = resolveLeadMode(lead);
    var meta = MODE_META[mode];
    var modeText = (a.status === 'cleaned' || a.mode) ? meta.label : '';
    var isJob = mode === 'job';
    var isFreelance = mode === 'freelance';
    var isTrade = mode === 'trade';
    return [
      lead.title || '',
      lead.siteName || '',
      lead.domain || '',
      lead.url || '',
      lead.collectedAt || '',
      lead.publishedAt || '',
      joinList(c.emails),
      joinList(c.phones),
      joinList(c.landlines),
      joinList(c.wechat),
      base64Text(c),
      joinList(c.obfuscatedEmails),
      modeText,
      isJob ? (a.company || '') : '',
      isJob ? (a.roleTitle || '') : '',
      isJob ? (a.salary || '') : '',
      isJob ? (a.location || '') : '',
      isFreelance ? (a.client || '') : '',
      isFreelance ? (a.projectTitle || '') : '',
      isFreelance ? (a.budget || '') : '',
      isFreelance ? (a.duration || '') : '',
      isFreelance ? (a.techStack || '') : '',
      isTrade ? (a.companyName || '') : '',
      isTrade ? (a.mainBusiness || '') : '',
      isTrade ? (a.targetMarket || '') : '',
      isTrade ? (a.decisionMaker || '') : '',
      a.contact || '',
      postTypeOf(a),
      a.fitScore == null ? '' : String(a.fitScore),
      a.reason || '',
      a.outreach || '',
      lead.aiStale && a.status === 'cleaned' ? '待重新清洗' : aiStatusLabel(a),
      a.cleanedAt || '',
      String(lead.contentText || '').replace(/\s+/g, ' ').slice(0, 200)
    ];
  }

  /**
   * 生成 Excel 友好的 CSV 文本：
   *  - 开头带 UTF-8 BOM（\uFEFF），Windows / macOS Excel 打开中文不乱码
   *  - CRLF 换行、字段按 RFC 4180 转义（双引号翻倍）
   */
  function toCSV(leads, headers) {
    var cols = headers || CSV_HEADERS;
    var rows = [cols.map(escapeCSV).join(',')];
    (Array.isArray(leads) ? leads : []).forEach(function (lead) {
      rows.push(leadToCSVRow(lead).map(escapeCSV).join(','));
    });
    return BOM + rows.join(CRLF) + CRLF;
  }

  // 汇总一条线索的所有联系方式（去重，保留类型标签）
  function collectContactEntries(contacts) {
    var c = contacts || {};
    var seen = new Set();
    var entries = [];
    function add(value, label) {
      var v = String(value == null ? '' : value).trim();
      if (!v) return;
      var key = v.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      entries.push({ label: label, value: v });
    }
    (c.phones || []).forEach(function (v) { add(v, '手机'); });
    (c.wechat || []).forEach(function (v) { add(v, '微信'); });
    (c.emails || []).forEach(function (v) { add(v, '邮箱'); });
    (c.landlines || []).forEach(function (v) { add(v, '座机'); });
    (c.base64 || []).forEach(function (b) {
      var label = b.type === 'phone' ? '手机' : b.type === 'wechat' ? '微信' : b.type === 'email' ? '邮箱' : '其他';
      add(b.value, label);
    });
    return entries;
  }

  function contactLine(contacts) {
    return collectContactEntries(contacts).map(function (e) {
      return e.label + '：' + e.value;
    }).join('；');
  }

  // 一键复制所有联系方式：按线索分组，跳过没有联系方式的线索
  function buildContactsText(leads) {
    var blocks = [];
    (Array.isArray(leads) ? leads : []).forEach(function (lead) {
      var line = contactLine(lead.contacts);
      if (!line) return;
      blocks.push('【' + (lead.siteName || '网页') + '】' + (lead.title || '') + '\n' + line + (lead.url ? '\n链接：' + lead.url : ''));
    });
    return blocks.join('\n\n');
  }

  // 复制所有已生成的破冰 / 接单 / Cold Email 文案（标注模式）
  function buildOutreachText(leads) {
    var lines = [];
    (Array.isArray(leads) ? leads : []).forEach(function (lead) {
      var a = lead.ai || {};
      if (!a.outreach) return;
      var meta = MODE_META[resolveLeadMode(lead)];
      lines.push('【' + (lead.siteName || '网页') + ' · ' + meta.emoji + ' ' + meta.shortLabel + '】' + (lead.title || '') + '\n' + meta.outreachLabel + '：' + a.outreach + (lead.url ? '\n链接：' + lead.url : ''));
    });
    return lines.join('\n\n');
  }

  function larkMdEscape(value) {
    return String(value == null ? '' : value).replace(/\r?\n/g, ' ').replace(/\*\*/g, '＊');
  }

  /**
   * 飞书群机器人 Webhook 载荷（msg_type: interactive 互动卡片）
   * 根据每条线索的 ai.mode 渲染对应字段标签与文案标签（兼容混合模式批次）。
   */
  function buildFeishuCardPayload(leads, batchTitle) {
    var list = Array.isArray(leads) ? leads : [];
    var elements = [];
    list.forEach(function (lead, index) {
      if (index > 0) elements.push({ tag: 'hr' });
      var a = lead.ai || {};
      var mode = resolveLeadMode(lead);
      var meta = MODE_META[mode];
      var postType = postTypeOf(a);
      var lines = [];
      lines.push('**' + larkMdEscape(lead.title || '（无标题）') + '**');
      var metaParts = [];
      metaParts.push('站点：' + (lead.siteName || '网页'));
      metaParts.push('模式：' + meta.emoji + ' ' + meta.label);
      metaParts.push('类型：' + (postType || '未清洗'));
      metaParts.push('匹配分：' + (a.fitScore ? a.fitScore + '/5' : '-'));
      lines.push(metaParts.join(' ｜ '));
      if (mode === 'job') {
        if (a.company) lines.push('公司/发布方：' + larkMdEscape(a.company));
        if (a.roleTitle) lines.push('岗位/需求：' + larkMdEscape(a.roleTitle));
        if (a.salary) lines.push('薪资/预算：' + larkMdEscape(a.salary));
        if (a.location) lines.push('城市/远程：' + larkMdEscape(a.location));
      } else if (mode === 'freelance') {
        if (a.client) lines.push('客户/发布方：' + larkMdEscape(a.client));
        if (a.projectTitle) lines.push('项目名称：' + larkMdEscape(a.projectTitle));
        if (a.budget) lines.push('预算/报价：' + larkMdEscape(a.budget));
        if (a.duration) lines.push('工期/截止：' + larkMdEscape(a.duration));
        if (a.techStack) lines.push('技术栈/交付要求：' + larkMdEscape(a.techStack));
      } else {
        if (a.companyName) lines.push('公司名称：' + larkMdEscape(a.companyName));
        if (a.mainBusiness) lines.push('主营业务/产品：' + larkMdEscape(a.mainBusiness));
        if (a.targetMarket) lines.push('目标市场：' + larkMdEscape(a.targetMarket));
        if (a.decisionMaker) lines.push('关键联系人/职位：' + larkMdEscape(a.decisionMaker));
      }
      var contact = a.contact && a.contact !== '未找到' ? a.contact : contactLine(lead.contacts);
      if (contact) lines.push('联系方式：' + larkMdEscape(contact));
      if (a.reason) lines.push('推荐理由：' + larkMdEscape(a.reason));
      if (a.outreach) lines.push(meta.outreachLabel + '：' + larkMdEscape(a.outreach));
      elements.push({
        tag: 'div',
        text: { tag: 'lark_md', content: lines.join('\n') }
      });
      if (lead.url && /^https?:\/\//i.test(lead.url)) {
        elements.push({
          tag: 'action',
          actions: [{
            tag: 'button',
            text: { tag: 'plain_text', content: '打开原帖' },
            type: 'default',
            url: lead.url
          }]
        });
      }
    });
    if (!elements.length) {
      elements.push({ tag: 'div', text: { tag: 'plain_text', content: '暂无可推送的线索' } });
    }
    return {
      msg_type: 'interactive',
      card: {
        config: { wide_screen_mode: true, enable_forward: true },
        header: {
          template: 'blue',
          title: { tag: 'plain_text', content: batchTitle || ('国内线索推送（' + list.length + ' 条）') }
        },
        elements: elements
      }
    };
  }

  /**
   * 飞书多维表格「自动化 → 当收到 Webhook 请求时」使用的扁平记录载荷（中文键）
   * 包含通用字段 + 三种模式专属字段，并保留旧版招聘字段别名（公司/岗位/薪资/城市远程/岗位类型/破冰文案）以兼容既有 Bitable 映射。
   */
  function buildFeishuRecordPayload(lead) {
    var c = lead.contacts || {};
    var a = lead.ai || {};
    var mode = resolveLeadMode(lead);
    var meta = MODE_META[mode];
    var postType = postTypeOf(a);
    var contact = a.contact || contactLine(c);
    var genericCompany = mode === 'job' ? (a.company || '') : mode === 'freelance' ? (a.client || '') : (a.companyName || '');
    var genericRole = mode === 'job' ? (a.roleTitle || '') : mode === 'freelance' ? (a.projectTitle || '') : (a.mainBusiness || '');
    var genericSalary = mode === 'job' ? (a.salary || '') : mode === 'freelance' ? (a.budget || '') : '';
    var genericLocation = mode === 'job' ? (a.location || '') : mode === 'freelance' ? (a.duration || '') : (a.targetMarket || '');
    return {
      '标题': lead.title || '',
      '站点': lead.siteName || '',
      '链接': lead.url || '',
      '采集时间': lead.collectedAt || '',
      '邮箱': joinList(c.emails),
      '手机': joinList(c.phones),
      '座机': joinList(c.landlines),
      '微信': joinList(c.wechat),
      'Base64解码': (c.base64 || []).map(function (b) { return b.decoded; }).join('; '),
      '线索模式': meta.label,
      // 通用 AI 字段
      '真实联系方式': contact,
      '帖子类型': postType,
      '匹配分': a.fitScore == null ? '' : a.fitScore,
      '推荐理由': a.reason || '',
      '破冰/开发信文案': a.outreach || '',
      // 兼容旧版招聘字段（既有多维表格映射不失效）
      '公司': genericCompany,
      '岗位': genericRole,
      '薪资': genericSalary,
      '城市远程': genericLocation,
      '联系方式': contact,
      '岗位类型': postType,
      '破冰文案': a.outreach || '',
      // 求职 / 招聘模式字段
      '公司/发布方': mode === 'job' ? (a.company || '') : '',
      '岗位/需求名称': mode === 'job' ? (a.roleTitle || '') : '',
      '薪资/预算': mode === 'job' ? (a.salary || '') : '',
      '城市/是否远程': mode === 'job' ? (a.location || '') : '',
      // 外包 / 接单模式字段
      '客户/发布方': mode === 'freelance' ? (a.client || '') : '',
      '项目名称': mode === 'freelance' ? (a.projectTitle || '') : '',
      '预算/报价': mode === 'freelance' ? (a.budget || '') : '',
      '工期/截止': mode === 'freelance' ? (a.duration || '') : '',
      '技术栈/交付要求': mode === 'freelance' ? (a.techStack || '') : '',
      // 外贸 / 商业情报模式字段
      '公司名称': mode === 'trade' ? (a.companyName || '') : '',
      '主营业务/产品': mode === 'trade' ? (a.mainBusiness || '') : '',
      '目标市场': mode === 'trade' ? (a.targetMarket || '') : '',
      '关键联系人/职位': mode === 'trade' ? (a.decisionMaker || '') : '',
      '正文摘要': String(lead.contentText || '').replace(/\s+/g, ' ').slice(0, 200)
    };
  }

  return {
    BOM: BOM,
    MODE_META: MODE_META,
    CSV_HEADERS: CSV_HEADERS,
    normalizeMode: normalizeMode,
    resolveLeadMode: resolveLeadMode,
    postTypeOf: postTypeOf,
    escapeCSV: escapeCSV,
    leadToCSVRow: leadToCSVRow,
    toCSV: toCSV,
    aiStatusLabel: aiStatusLabel,
    collectContactEntries: collectContactEntries,
    contactLine: contactLine,
    buildContactsText: buildContactsText,
    buildOutreachText: buildOutreachText,
    buildFeishuCardPayload: buildFeishuCardPayload,
    buildFeishuRecordPayload: buildFeishuRecordPayload
  };
});
