/*
 * CN Lead Harvester - 页面内容采集脚本（Content Script）
 * v2.2.0 商店合规版：本脚本不再通过 manifest 的 content_scripts 注入到所有网站，
 * 仅在以下两种用户主动授权的情况下运行：
 *   1. 用户在侧边栏点击「采集当前页」时，用 activeTab + chrome.scripting.executeScript 按需注入；
 *   2. 用户对某个站点明确授权「自动采集」后，后台用 scripting.registerContentScripts 仅在该站点注入。
 *  - 站点适配器统一维护在 lib/extractor.js（V2EX、Boss直聘、小红书、脉脉、猎聘、电鸭、微信公众号、
 *    智包、程序员客栈、猿急送），其余页面使用可读正文回退
 *  - 调用 lib/extractor.js 提取邮箱（含混淆写法）、手机、座机、微信号、Base64 编码联系方式
 *  - 支持「采集当前页」手动消息，以及仅限用户已授权站点的「浏览时自动采集」（仅自动保存含联系方式的页面）
 *  - 支持 SPA 路由变化检测与 DOM 变化防抖重扫
 */
(function () {
  'use strict';

  var root = typeof globalThis !== 'undefined' ? globalThis : window;
  if (root.__CNLH_CONTENT_LOADED__) return;
  root.__CNLH_CONTENT_LOADED__ = true;

  var Extractor = root.CNLHExtractor;
  if (!Extractor) {
    console.warn('[CNLH] lib/extractor.js 未加载，content.js 退出');
    return;
  }

  var MAX_CONTENT_TEXT = 6000;
  // 站点适配器（含智包 / 程序员客栈 / 猿急送等国内外包接单站）统一由 lib/extractor.js 提供
  var SITE_ADAPTERS = (Extractor && Array.isArray(Extractor.SITE_ADAPTERS)) ? Extractor.SITE_ADAPTERS : [];
  var GENERAL_ADAPTER = (Extractor && Extractor.GENERAL_ADAPTER) ? Extractor.GENERAL_ADAPTER : {
    id: 'general',
    name: '通用网页',
    hosts: [],
    titleSelectors: ['article h1', 'main h1', 'h1'],
    contentSelectors: ['article', 'main', '[role="main"]', '.post-content', '.article-content', '.entry-content', '.rich_media_content', '.content', '#content'],
    titleStrip: null
  };

  var lastAutoKey = '';
  var lastUrl = '';
  var autoEnabled = false;
  var observer = null;
  var debounceTimer = null;
  var urlWatchTimer = null;

  function getAdapter(hostname) {
    if (Extractor && typeof Extractor.getSiteAdapter === 'function') {
      return Extractor.getSiteAdapter(hostname);
    }
    var host = String(hostname || '').toLowerCase();
    for (var i = 0; i < SITE_ADAPTERS.length; i++) {
      var a = SITE_ADAPTERS[i];
      for (var j = 0; j < a.hosts.length; j++) {
        var h = a.hosts[j];
        if (host === h || host.endsWith('.' + h)) return a;
      }
    }
    return GENERAL_ADAPTER;
  }

  function nodeText(node) {
    if (!node) return '';
    var t = '';
    if (typeof node.innerText === 'string' && node.innerText.trim()) {
      t = node.innerText;
    } else {
      t = node.textContent || '';
    }
    return t.replace(/\u00a0/g, ' ');
  }

  function pickFirstText(doc, selectors) {
    if (!doc || !selectors) return '';
    for (var i = 0; i < selectors.length; i++) {
      var node;
      try {
        node = doc.querySelector(selectors[i]);
      } catch (e) {
        node = null;
      }
      if (node) {
        var t = cleanInline(nodeText(node));
        if (t) return t;
      }
    }
    return '';
  }

  function pickBestContent(doc, selectors) {
    var best = '';
    if (!doc || !selectors) return '';
    for (var i = 0; i < selectors.length; i++) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selectors[i]);
      } catch (e) {
        nodes = null;
      }
      if (!nodes || !nodes.length) continue;
      var parts = [];
      for (var j = 0; j < nodes.length; j++) {
        var t = nodeText(nodes[j]).trim();
        if (t) parts.push(t);
      }
      var joined = parts.join('\n\n');
      if (joined.length > best.length) best = joined;
    }
    return best;
  }

  function getReadableText(doc) {
    if (!doc || !doc.body) return '';
    try {
      var clone = doc.body.cloneNode(true);
      var removeSel = 'script, style, noscript, iframe, svg, canvas, nav, header, footer, aside, form, button, select, textarea, [hidden], [aria-hidden="true"]';
      var removed = clone.querySelectorAll(removeSel);
      for (var i = 0; i < removed.length; i++) {
        if (removed[i].parentNode) removed[i].parentNode.removeChild(removed[i]);
      }
      return clone.textContent || '';
    } catch (e) {
      return '';
    }
  }

  function cleanInline(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function cleanContent(text) {
    var lines = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map(function (line) {
        return line.replace(/[\t\f\v ]+/g, ' ').trim();
      })
      .filter(Boolean);
    return lines.join('\n').slice(0, MAX_CONTENT_TEXT);
  }

  function extractPublishedAt(doc) {
    var metaSelectors = [
      'meta[property="article:published_time"]',
      'meta[property="og:published_time"]',
      'meta[name="pubdate"]',
      'meta[name="publishdate"]',
      'meta[name="date"]'
    ];
    for (var i = 0; i < metaSelectors.length; i++) {
      var meta = doc.querySelector(metaSelectors[i]);
      if (meta) {
        var content = meta.getAttribute('content');
        if (content && content.trim()) return content.trim();
      }
    }
    var timeEl = doc.querySelector('time[datetime]');
    if (timeEl) {
      var dt = timeEl.getAttribute('datetime') || timeEl.textContent || '';
      if (dt.trim()) return dt.trim();
    }
    var ago = doc.querySelector('.topic_info .ago, .ago[title]');
    if (ago) {
      var title = ago.getAttribute('title');
      if (title && title.trim()) return title.trim();
    }
    return '';
  }

  function getTitle(doc, adapter) {
    var title = pickFirstText(doc, adapter.titleSelectors);
    if (!title) {
      var og = doc.querySelector('meta[property="og:title"]');
      if (og && og.getAttribute('content')) title = cleanInline(og.getAttribute('content'));
    }
    if (!title) title = cleanInline(doc.title || '');
    if (adapter.titleStrip) title = title.replace(adapter.titleStrip, '');
    // 通用清理：去掉 " - 站点名" 结尾
    title = title.replace(/\s*[-_|]\s*(V2EX|小红书|Boss直聘|脉脉|猎聘|猎聘网|电鸭|电鸭社区|微信公众平台|AI\s*智包(?:任务大厅)?|智包|程序员客栈|猿急送)\s*$/i, '');
    return cleanInline(title).slice(0, 200);
  }

  function getMetaDescription(doc) {
    var parts = [];
    ['meta[name="description"]', 'meta[property="og:description"]'].forEach(function (sel) {
      var m = doc.querySelector(sel);
      if (m && m.getAttribute('content')) parts.push(m.getAttribute('content'));
    });
    return parts.join(' ').slice(0, 1000);
  }

  function collectPage() {
    var doc = document;
    var loc = window.location;
    var adapter = getAdapter(loc.hostname);
    var title = getTitle(doc, adapter);

    var contentRaw = pickBestContent(doc, adapter.contentSelectors);
    if (!contentRaw || contentRaw.length < 40) {
      var readable = getReadableText(doc);
      if (readable.length > contentRaw.length) contentRaw = readable;
    }
    var contentText = cleanContent(contentRaw);

    var mailtos = [];
    try {
      var links = doc.querySelectorAll('a[href^="mailto:"]');
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        var addr = href.replace(/^mailto:/i, '').split('?')[0];
        if (addr) mailtos.push(addr);
      }
    } catch (e) { /* ignore */ }

    var textForContacts = [title, getMetaDescription(doc), contentText, mailtos.join(' ')].join('\n');
    var contacts = Extractor.extractContacts(textForContacts);

    return {
      url: loc.href,
      title: title || (adapter.name + ' 页面'),
      siteId: adapter.id,
      siteName: adapter.name,
      publishedAt: extractPublishedAt(doc),
      contentText: contentText.slice(0, MAX_CONTENT_TEXT),
      contacts: contacts
    };
  }

  function hasContacts(contacts) {
    return Extractor.hasAnyContacts(contacts);
  }

  function sendAutoCollect() {
    if (!autoEnabled) return;
    if (!/^https?:/i.test(window.location.href)) return;
    var page;
    try {
      page = collectPage();
    } catch (e) {
      return;
    }
    if (!hasContacts(page.contacts)) return;
    var key = page.url + '|' + page.title + '|' + JSON.stringify(page.contacts);
    if (key === lastAutoKey) return;
    lastAutoKey = key;
    try {
      chrome.runtime.sendMessage({ action: 'saveLead', payload: page, mode: 'auto' }, function () {
        // 忽略返回；后台已做 URL / 域名去重
        void chrome.runtime.lastError;
      });
    } catch (e) { /* extension context may be invalidated */ }
  }

  function scheduleAutoCollect(delay) {
    if (!autoEnabled) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(sendAutoCollect, delay || 1500);
  }

  function setupObserver() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function () {
      if (!autoEnabled) return;
      scheduleAutoCollect(1800);
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function watchUrlChanges() {
    if (urlWatchTimer) return;
    lastUrl = window.location.href;
    urlWatchTimer = setInterval(function () {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        lastAutoKey = '';
        if (autoEnabled) {
          setupObserver();
          scheduleAutoCollect(1200);
        }
      }
    }, 1000);
  }

  /**
   * 只有总开关开启、且当前站点在用户授权的 autoCollectOrigins 列表里，自动采集才会运行。
   * 这样即使用户临时点击「采集当前页」把本脚本注入到未授权站点，也不会自动采集任何页面。
   */
  function isAutoCollectAllowedForThisOrigin(settings) {
    var s = settings || {};
    if (!s.autoCollect) return false;
    var list = Array.isArray(s.autoCollectOrigins) ? s.autoCollectOrigins : [];
    var origin = window.location.origin;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === origin) return true;
    }
    return false;
  }

  function applyAutoSetting(settings, triggerDelay) {
    var was = autoEnabled;
    autoEnabled = isAutoCollectAllowedForThisOrigin(settings);
    if (autoEnabled) {
      setupObserver();
      lastUrl = window.location.href;
      if (!was) scheduleAutoCollect(triggerDelay || 1500);
    } else if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  function loadAutoSetting() {
    try {
      chrome.storage.local.get(['settings'], function (res) {
        var s = (res && res.settings) || {};
        applyAutoSetting(s, 1500);
      });
    } catch (e) { /* ignore */ }
  }

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local' || !changes.settings) return;
    applyAutoSetting(changes.settings.newValue || {}, 600);
  });

  chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
    if (!request || !request.action) return;
    if (request.action === 'ping') {
      sendResponse({ ok: true, siteId: getAdapter(window.location.hostname).id });
      return;
    }
    if (request.action === 'collectNow') {
      try {
        var page = collectPage();
        sendResponse({ ok: true, page: page });
      } catch (err) {
        sendResponse({ ok: false, error: (err && err.message) || String(err) });
      }
      return;
    }
  });

  loadAutoSetting();
  watchUrlChanges();
})();
