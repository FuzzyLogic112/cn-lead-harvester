/*
 * CN Lead Harvester - 国内线索联系方式提取器（纯函数，可在 Chrome 扩展页面 / Content Script / Node 中复用）
 * Based on B2B Lead Scraper (MIT License) by jeremymartinezq (https://github.com/jeremymartinezq/B2B-Lead-Scraper)
 * Domestic upgrade: 中文邮箱混淆、中国大陆手机/座机、微信号、V2EX 常见 Base64 联系方式解码、URL 规范化与内容指纹。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CNLHExtractor = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var COMMON_TLDS = new Set([
    'com', 'cn', 'net', 'org', 'io', 'co', 'me', 'cc', 'tv', 'info', 'top', 'xyz', 'vip',
    'site', 'tech', 'ai', 'dev', 'app', 'edu', 'gov', 'hk', 'tw', 'mo', 'us', 'uk', 'jp',
    'kr', 'de', 'fr', 'ru', 'in', 'biz', 'pro', 'work', 'online', 'shop', 'cloud', 'link',
    'live', 'life', 'email', 'im', 'so', 'la', 'gg', 'to', 'sh', 'club', 'group', 'pub',
    'icu', 'art', 'fun', 'store', 'space', 'website', 'asia', 'mobi', 'name', 'wang', 'xin',
    'ltd', 'ren', 'ink'
  ]);

  // 英文句子中 "me at example.com" / "contact us at foo.com" 的常见误判词
  var SPACED_AT_STOPWORDS = new Set([
    'me', 'us', 'you', 'him', 'her', 'them', 'it', 'we', 'i', 'contact', 'email', 'mail',
    'reach', 'call', 'message', 'find', 'see', 'look', 'visit', 'join', 'follow', 'add',
    'send', 'the', 'a', 'an', 'my', 'our', 'your', 'this', 'that', 'more', 'info', 'details',
    'website', 'page', 'site', 'here', 'there', 'online', 'now', 'today', 'available', 'found',
    'hosted', 'listed', 'posted', 'based', 'located', 'check', 'learn', 'read', 'reply',
    'respond', 'apply', 'register', 'login', 'sign', 'go', 'click', 'open', 'use', 'using',
    'via', 'from', 'on', 'in', 'to', 'or', 'and', 'at', 'somebody', 'someone', 'anyone'
  ]);

  // 常见 "WeChat group / official account" 等英文说明词，避免被当成微信号
  var WECHAT_STOPWORDS = new Set([
    'group', 'groups', 'official', 'account', 'accounts', 'public', 'mini', 'program',
    'programs', 'pay', 'moment', 'moments', 'friend', 'friends', 'number', 'numbers',
    'contact', 'contacts', 'video', 'channel', 'channels', 'search', 'open', 'platform',
    'users', 'user', 'service', 'services', 'team', 'support', 'chat', 'app', 'apps', 'web',
    'website', 'email', 'mail', 'hello', 'world', 'please', 'thanks', 'thank', 'above',
    'below', 'here', 'there', 'which', 'where', 'about', 'after', 'before', 'today',
    'tomorrow', 'message', 'messages', 'profile', 'setting', 'settings', 'available',
    'contacting', 'directly', 'follow', 'follows', 'sharing', 'share', 'install', 'download'
  ]);

  var EMAIL_SOURCE = "(?<![A-Za-z0-9._%+-])([A-Za-z0-9._%+-]+)@([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\\.[A-Za-z]{2,24})(?![A-Za-z0-9-])";

  function uniq(list) {
    var seen = new Set();
    var out = [];
    list.forEach(function (item) {
      if (item == null) return;
      var key = String(item);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    });
    return out;
  }

  function uniqCI(list) {
    var seen = new Set();
    var out = [];
    list.forEach(function (item) {
      if (item == null) return;
      var s = String(item).trim();
      if (!s) return;
      var key = s.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(s);
      }
    });
    return out;
  }

  function isValidEmail(email) {
    if (typeof email !== 'string') return false;
    var e = email.trim();
    if (e.length < 6 || e.length > 254) return false;
    if (e.indexOf('..') !== -1 || /\s/.test(e)) return false;
    return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,24}$/.test(e);
  }

  function extractPlainEmails(text) {
    var out = [];
    var s = String(text || '');
    var re = new RegExp(EMAIL_SOURCE, 'g');
    var m;
    while ((m = re.exec(s))) {
      var email = (m[1] + '@' + m[2]).toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
      if (isValidEmail(email)) out.push(email);
    }
    return out;
  }

  /**
   * 把中文互联网常见的邮箱混淆写法还原为正常邮箱：
   *  foo [at] gmail [dot] com / foo(at)163(dot)com / foo at gmail dot com
   *  foo @ gmail . com / foo#gmail#com / foo#gmail.com / foo@gmail#com / 全角符号
   */
  function normalizeObfuscatedText(raw) {
    var t = String(raw || '');
    // 全角符号
    t = t.replace(/\uFF20/g, '@').replace(/\uFF0E/g, '.').replace(/\u3002/g, '.').replace(/[\uFF03\uFE5F]/g, '#');

    // 带括号的 at / dot 标记（含中英文括号）
    t = t.replace(/\s*[\[\(（【{]\s*(?:at|艾特)\s*[\]\)）】}]\s*/gi, '@');
    t = t.replace(/\s*[\[\(（【{]\s*@\s*[\]\)）】}]\s*/g, '@');
    t = t.replace(/\s*[\[\(（【{]\s*(?:dot|d0t|点)\s*[\]\)）】}]\s*/gi, '.');

    // "name at gmail dot com" / "name at gmail.com"
    t = t.replace(
      /(?<![A-Za-z0-9._%+-])([A-Za-z0-9._%+-]+)\s+(?:at|AT|At)\s+([A-Za-z0-9-]+(?:\.|\s*(?:dot|DOT|Dot)\s*)[A-Za-z0-9-]+(?:\s*(?:dot|DOT|Dot)\s*[A-Za-z0-9-]+)*)/g,
      function (match, local, domain) {
        if (SPACED_AT_STOPWORDS.has(local.toLowerCase())) return match;
        var cleanDomain = domain.replace(/\s*(?:dot|DOT|Dot)\s*/g, '.').replace(/\.+/g, '.');
        return local + '@' + cleanDomain;
      }
    );

    // "foo @ gmail . com" / "foo @ gmail dot com"
    t = t.replace(
      /([A-Za-z0-9._%+-]+)\s+@\s+([A-Za-z0-9-]+(?:\s*\.\s*[A-Za-z0-9-]+|\s+(?:dot|DOT|Dot)\s+[A-Za-z0-9-]+)+)/g,
      function (match, local, domain) {
        var cleanDomain = domain.replace(/\s*(?:dot|DOT|Dot)\s*/g, '.').replace(/\s*\.\s*/g, '.');
        return local + '@' + cleanDomain;
      }
    );

    // "#" 分隔：# 在邮箱中最常见的是替代 @ 与 .（如 zhangsan#gmail#com / zhangsan#gmail.com / zhangsan@gmail#com）
    t = t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9._-]+(?:#[A-Za-z0-9._-]+)+/g, function (tok) {
      return tok.replace(/#/g, '.');
    });
    t = t.replace(/[A-Za-z0-9._%+-]+(?:#[A-Za-z0-9._-]+)+/g, function (tok) {
      var parts = tok.split('#');
      if (parts.length === 2) {
        return parts[0] + '@' + parts[1];
      }
      var last = parts[parts.length - 1].toLowerCase();
      if (parts.length >= 3 && COMMON_TLDS.has(last)) {
        return parts[0] + '@' + parts.slice(1).join('.');
      }
      return tok;
    });

    return t;
  }

  function extractMobilePhones(text) {
    var out = [];
    var s = String(text || '');
    // 中国大陆手机号：1[3-9] 开头 11 位，支持 "138 0013 8000" / "138-0013-8000" / "+86 138..." 写法
    // 前后不能紧挨数字，避免误伤 13 位毫秒时间戳、订单号、身份证、银行卡号等长数字
    var re = /(?<!\d)(?:\+?86[-\s]?)?(1[3-9]\d(?:[-\s]?\d{4}){2})(?!\d)/g;
    var m;
    while ((m = re.exec(s))) {
      var digits = m[1].replace(/\D/g, '');
      if (digits.length === 13 && digits.slice(0, 2) === '86') digits = digits.slice(2);
      if (/^1[3-9]\d{9}$/.test(digits)) out.push(digits);
    }
    return out;
  }

  function extractLandlines(text) {
    var out = [];
    var s = String(text || '');
    // 座机：(010) 62345678 / 010-62345678 / 0571-88888888 / 021 12345678
    var re = /(?<!\d)(?:[（(]\s*)?(0\d{2,3})(?:\s*[)）])?[-\s－—]?(\d{7,8})(?!\d)/g;
    var m;
    while ((m = re.exec(s))) {
      var area = m[1];
      var num = m[2];
      if (num.charAt(0) === '0') continue;
      // 无分隔符时贪婪匹配可能把 "01012345678" 切成 0101 + 2345678，这里纠正
      if (area.length === 4 && /^0(?:10|2\d)$/.test(area.slice(0, 3))) {
        num = area.slice(3) + num;
        area = area.slice(0, 3);
      }
      if (!/^0(?:10|2\d|[3-9]\d{2})$/.test(area)) continue;
      if (num.length < 7 || num.length > 8) continue;
      out.push(area + '-' + num);
    }
    // 400 / 800 企业热线
    var hotRe = /(?<!\d)([48]00)[-\s]?(\d{3})[-\s]?(\d{4})(?!\d)/g;
    while ((m = hotRe.exec(s))) {
      out.push(m[1] + '-' + m[2] + '-' + m[3]);
    }
    return uniq(out);
  }

  function extractWechatIds(text) {
    var out = [];
    var s = String(text || '');
    var re = /(?<![A-Za-z0-9_])(?:微信号|微信|薇信|威信|v信|wechat\s*id|wechat|weixin|vx|wx|v)\s*(?:号|ID|id)?\s*[:：=]?\s*(1[3-9]\d{9}|[A-Za-z][A-Za-z0-9_-]{4,19})/gi;
    var m;
    while ((m = re.exec(s))) {
      var val = m[1];
      var isPhone = /^1[3-9]\d{9}$/.test(val);
      if (!isPhone && WECHAT_STOPWORDS.has(val.toLowerCase())) continue;
      out.push(val);
    }
    // 直接出现的 wxid_xxx
    var wxidRe = /(?<![A-Za-z0-9_-])wxid_[A-Za-z0-9_-]{3,30}(?![A-Za-z0-9_-])/gi;
    while ((m = wxidRe.exec(s))) out.push(m[0]);
    return uniqCI(out);
  }

  // 浏览器与 Node 通用的 Base64 解码（支持 URL-safe 与缺少 "=" 填充）
  function decodeBase64Text(token) {
    try {
      var std = String(token).replace(/-/g, '+').replace(/_/g, '/');
      while (std.length % 4 !== 0) std += '=';
      var bin;
      if (typeof atob === 'function') {
        bin = atob(std);
      } else if (typeof Buffer !== 'undefined') {
        bin = Buffer.from(std, 'base64').toString('binary');
      } else {
        return null;
      }
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      }
      if (typeof Buffer !== 'undefined') return Buffer.from(std, 'base64').toString('utf8');
      return bin;
    } catch (e) {
      return null;
    }
  }

  function parseDecodedContact(decoded) {
    if (typeof decoded !== 'string') return null;
    var d = decoded.trim();
    if (d.length < 5 || d.length > 80) return null;
    if (!/^[\x20-\x7E\u4e00-\u9fff\uFF00-\uFFEF\u3000-\u303F]+$/.test(d)) return null;

    // 手机号（可带 "tel:" / "电话：" 等前缀）
    var mp = d.match(/(?<!\d)(?:\+?86[-\s]?)?(1[3-9]\d(?:[-\s]?\d{4}){2})(?!\d)/);
    if (mp) {
      var ph = mp[1].replace(/\D/g, '');
      if (/^1[3-9]\d{9}$/.test(ph)) return { type: 'phone', value: ph };
    }
    // 邮箱
    var emails = extractPlainEmails(d);
    if (emails.length) return { type: 'email', value: emails[0] };
    // 微信号（带标签 / wxid_ / 纯微信号）
    var wx = extractWechatIds(d);
    if (wx.length) return { type: 'wechat', value: wx[0] };
    if (/^wxid_[A-Za-z0-9_-]{3,30}$/i.test(d)) return { type: 'wechat', value: d };
    if (/^[A-Za-z][A-Za-z0-9_-]{5,19}$/.test(d) && !WECHAT_STOPWORDS.has(d.toLowerCase())) {
      return { type: 'wechat', value: d };
    }
    return null;
  }

  function extractBase64Contacts(rawText) {
    var out = [];
    var s = String(rawText || '');
    // 8-44 位 Base64 串（支持 URL-safe 与 "=" 填充）；解码后再判断是否为联系方式，避免误伤普通英文单词
    var re = /(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{8,44}={0,2}(?![A-Za-z0-9+/=_-])/g;
    var m;
    while ((m = re.exec(s))) {
      var token = m[0];
      if (/^[a-z]+$/.test(token)) continue; // 纯小写英文单词不可能是联系方式编码
      if (token.replace(/=+$/, '').length % 4 === 1) continue;
      var decoded = decodeBase64Text(token);
      if (!decoded) continue;
      var contact = parseDecodedContact(decoded);
      if (contact) {
        out.push({
          raw: token,
          decoded: decoded.trim(),
          type: contact.type,
          value: contact.value
        });
      }
    }
    return out;
  }

  /**
   * 从一个页面的可见文本里提取全部国内联系方式。
   * 返回：{ emails, obfuscatedEmails, phones, landlines, wechat, base64: [{raw, decoded, type, value}] }
   */
  function extractContacts(rawText) {
    var raw = String(rawText == null ? '' : rawText);
    var working = normalizeObfuscatedText(raw);

    var plainEmails = uniq(extractPlainEmails(raw));
    var allEmails = uniq(extractPlainEmails(working));
    var obfuscatedEmails = allEmails.filter(function (e) {
      return plainEmails.indexOf(e) === -1;
    });

    var phones = extractMobilePhones(working);
    var landlines = extractLandlines(working);
    var wechat = extractWechatIds(working);

    var base64 = extractBase64Contacts(raw);
    var seenB64 = new Set();
    base64 = base64.filter(function (b) {
      var key = b.raw + '|' + b.value;
      if (seenB64.has(key)) return false;
      seenB64.add(key);
      return true;
    });

    base64.forEach(function (b) {
      if (b.type === 'phone') phones.push(b.value);
      else if (b.type === 'email') allEmails.push(b.value);
      else if (b.type === 'wechat') wechat.push(b.value);
    });

    return {
      emails: uniq(allEmails),
      obfuscatedEmails: uniq(obfuscatedEmails),
      phones: uniq(phones),
      landlines: uniq(landlines),
      wechat: uniqCI(wechat),
      base64: base64
    };
  }

  function normalizeContacts(contacts) {
    var c = contacts || {};
    var emails = [];
    var phones = [];
    var base64 = [];
    var seenB64 = new Set();
    (Array.isArray(c.emails) ? c.emails : []).forEach(function (e) {
      var v = String(e || '').trim().toLowerCase();
      if (isValidEmail(v)) emails.push(v);
    });
    (Array.isArray(c.phones) ? c.phones : []).forEach(function (p) {
      var v = String(p || '').replace(/\D/g, '');
      if (/^1[3-9]\d{9}$/.test(v)) phones.push(v);
    });
    (Array.isArray(c.base64) ? c.base64 : []).forEach(function (b) {
      if (!b || typeof b !== 'object') return;
      var item = {
        raw: String(b.raw || ''),
        decoded: String(b.decoded || ''),
        type: String(b.type || ''),
        value: String(b.value || '')
      };
      if (!item.value) return;
      var key = item.raw + '|' + item.value;
      if (seenB64.has(key)) return;
      seenB64.add(key);
      base64.push(item);
    });
    return {
      emails: uniq(emails),
      obfuscatedEmails: uniq((Array.isArray(c.obfuscatedEmails) ? c.obfuscatedEmails : []).map(function (e) {
        return String(e || '').trim().toLowerCase();
      }).filter(Boolean)),
      phones: uniq(phones),
      landlines: uniq((Array.isArray(c.landlines) ? c.landlines : []).map(function (s) {
        return String(s || '').trim();
      }).filter(Boolean)),
      wechat: uniqCI(Array.isArray(c.wechat) ? c.wechat : []),
      base64: base64
    };
  }

  function hasAnyContacts(contacts) {
    var c = contacts || {};
    return Boolean(
      (c.emails && c.emails.length) ||
      (c.phones && c.phones.length) ||
      (c.landlines && c.landlines.length) ||
      (c.wechat && c.wechat.length) ||
      (c.base64 && c.base64.length)
    );
  }

  function normalizeUrl(url) {
    var raw = String(url || '').trim();
    if (!raw) return '';
    try {
      var u = new URL(raw);
      u.hash = '';
      var drop = [];
      u.searchParams.forEach(function (value, key) {
        if (/^(?:utm_.+|spm|from|share_source|share_medium|vd_source|fr)$/i.test(key)) drop.push(key);
      });
      drop.forEach(function (k) { u.searchParams.delete(k); });
      if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
      u.searchParams.sort();
      return u.toString();
    } catch (e) {
      return raw.replace(/#.*$/, '');
    }
  }

  function safeHostname(url) {
    try {
      return new URL(String(url || '')).hostname.toLowerCase().replace(/^www\./, '');
    } catch (e) {
      return '';
    }
  }

  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function contentFingerprint(payload) {
    var p = payload || {};
    var c = p.contacts || {};
    var parts = [
      p.siteId || '',
      p.title || '',
      (c.emails || []).join(','),
      (c.phones || []).join(','),
      (c.landlines || []).join(','),
      (c.wechat || []).join(',').toLowerCase(),
      (c.base64 || []).map(function (b) { return b.value; }).join(','),
      String(p.contentText || '').replace(/\s+/g, ' ').slice(0, 600)
    ];
    return fnv1a(parts.join('|'));
  }

  function generateId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch (e) { /* ignore */ }
    return 'l_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }

  function cleanTitle(title) {
    return String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  }

  function buildLead(payload) {
    var p = payload || {};
    var now = new Date().toISOString();
    var url = String(p.url || '');
    var contacts = normalizeContacts(p.contacts || {});
    return {
      id: generateId(),
      url: url,
      urlKey: normalizeUrl(url),
      domain: safeHostname(url),
      siteId: p.siteId || 'general',
      siteName: p.siteName || '通用网页',
      title: cleanTitle(p.title) || '（无标题）',
      publishedAt: String(p.publishedAt || '').trim(),
      collectedAt: now,
      updatedAt: now,
      contentText: String(p.contentText || '').slice(0, 6000),
      contacts: contacts,
      fingerprint: contentFingerprint({ siteId: p.siteId, title: cleanTitle(p.title), contacts: contacts, contentText: p.contentText }),
      ai: { status: 'uncleaned' }
    };
  }

  /* ===================================================================
   * 站点适配器：正文 / 标题定位规则（Content Script 与 Node 测试共用）
   * 除通用网页外，覆盖招聘站、外包/众包接单站（智包、程序员客栈、猿急送）、
   * 小红书、脉脉、电鸭、微信公众号等国内站点。
   * =================================================================== */
  var SITE_ADAPTERS = [
    {
      id: 'v2ex',
      name: 'V2EX',
      hosts: ['v2ex.com'],
      titleSelectors: ['#Wrapper .header h1', '.topic-title', 'h1'],
      contentSelectors: ['.topic_content, .reply_content'],
      titleStrip: /\s*[-_|]\s*V2EX\s*$/i
    },
    {
      id: 'boss',
      name: 'Boss直聘',
      hosts: ['zhipin.com'],
      titleSelectors: ['.job-name', '.job-title', '.job-detail-header .name', 'h1'],
      contentSelectors: ['.job-detail-section', '.job-sec-text', '.job-detail', '.chat-message', '.message-content', '.dialog-content', '.chat-content'],
      titleStrip: /\s*[-_|]\s*Boss直聘\s*$/i
    },
    {
      id: 'xiaohongshu',
      name: '小红书',
      hosts: ['xiaohongshu.com', 'xhslink.com'],
      titleSelectors: ['#detail-title', '.note-content .title', '.note-title', 'h1'],
      contentSelectors: ['#detail-desc', '.note-text', '.note-content .desc', '.note-scroller .desc'],
      titleStrip: /\s*[-_|]\s*小红书\s*$/i
    },
    {
      id: 'maimai',
      name: '脉脉',
      hosts: ['maimai.cn'],
      titleSelectors: ['.feed-title', '.detail-title', '.post-title', 'h1'],
      contentSelectors: ['.feed-content', '.detail-content', '.post-content', 'article', 'main'],
      titleStrip: /\s*[-_|]\s*脉脉\s*$/i
    },
    {
      id: 'liepin',
      name: '猎聘',
      hosts: ['liepin.com'],
      titleSelectors: ['.job-title', '.title-info h1', '.job-detail-title', 'h1'],
      contentSelectors: ['.job-intro-container', '.job-description', '.job-detail-box', '.content'],
      titleStrip: /\s*[-_|]\s*猎聘(?:网)?\s*$/i
    },
    {
      id: 'eleduck',
      name: '电鸭',
      hosts: ['eleduck.com'],
      titleSelectors: ['.post-title', '.topic-title', 'h1'],
      contentSelectors: ['.post-content', '.topic-content', '.entry-content', 'article', 'main'],
      titleStrip: /\s*[-_|]\s*电鸭(?:社区)?\s*$/i
    },
    {
      id: 'weixin',
      name: '微信公众号',
      hosts: ['mp.weixin.qq.com'],
      titleSelectors: ['#activity-name', '.rich_media_title', 'h1'],
      contentSelectors: ['#js_content', '.rich_media_content'],
      titleStrip: /\s*[-_|]\s*微信公众平台\s*$/i
    },
    {
      id: 'zhibao',
      name: '智包',
      hosts: ['ai-zhibao.cn'],
      titleSelectors: ['h1.detail-title', '.detail-title', '.detail-heading h1', '.title-row h1', 'h1'],
      contentSelectors: ['.detail-main', '.detail-section', '.ant-descriptions-view', '.ant-card-body', 'main'],
      titleStrip: /\s*[-_|]\s*(?:AI\s*)?智包(?:任务大厅|AI\s*众包平台)?\s*$/i
    },
    {
      id: 'proginn',
      name: '程序员客栈',
      hosts: ['proginn.com'],
      titleSelectors: ['.work_detail_title h1', '.work_detail_title .title', 'h1.title', 'h1'],
      contentSelectors: ['.work_detail_top', '.work_detail_info', '.work_detail_content', '.section_work_detail', 'article.desc', 'main'],
      titleStrip: /\s*[-_|]\s*(?:系统开发案例\s*[-_|]\s*)?程序员客栈\s*$/i
    },
    {
      id: 'yuanjisong',
      name: '猿急送',
      hosts: ['yuanjisong.com'],
      titleSelectors: ['.yjs-job-title', '.yjs-order-card-title', '.yjs-emp-mobile-hero-title', 'h1.title', 'h1'],
      contentSelectors: ['.yjs-job-desc-content', '.yjs-job-main', '.yjs-content-card', '.yjs-order-card-desc', '.yjs-order-card', '.yjs-job-mobile-desc', 'main'],
      titleStrip: /\s*[-_|]\s*猿急送\s*$/i
    }
  ];

  var GENERAL_ADAPTER = {
    id: 'general',
    name: '通用网页',
    hosts: [],
    titleSelectors: ['article h1', 'main h1', 'h1'],
    contentSelectors: ['article', 'main', '[role="main"]', '.post-content', '.article-content', '.entry-content', '.rich_media_content', '.content', '#content'],
    titleStrip: null
  };

  function getSiteAdapter(hostname) {
    var host = String(hostname || '').toLowerCase().replace(/:\d+$/, '');
    if (!host) return GENERAL_ADAPTER;
    for (var i = 0; i < SITE_ADAPTERS.length; i++) {
      var a = SITE_ADAPTERS[i];
      for (var j = 0; j < a.hosts.length; j++) {
        var h = a.hosts[j];
        if (host === h || host.endsWith('.' + h)) return a;
      }
    }
    return GENERAL_ADAPTER;
  }

  return {
    extractContacts: extractContacts,
    normalizeObfuscatedText: normalizeObfuscatedText,
    normalizeContacts: normalizeContacts,
    hasAnyContacts: hasAnyContacts,
    normalizeUrl: normalizeUrl,
    safeHostname: safeHostname,
    contentFingerprint: contentFingerprint,
    buildLead: buildLead,
    generateId: generateId,
    decodeBase64Text: decodeBase64Text,
    isValidEmail: isValidEmail,
    cleanTitle: cleanTitle,
    SITE_ADAPTERS: SITE_ADAPTERS,
    GENERAL_ADAPTER: GENERAL_ADAPTER,
    getSiteAdapter: getSiteAdapter
  };
});
