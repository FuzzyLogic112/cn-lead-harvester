/*
 * CN Lead Harvester - Background Service Worker (Manifest V3)
 * v2.2.0 商店合规版：
 *  - 不再在 manifest 中声明全局 content_scripts / 全站通配主机权限；只对用户逐个授权的站点
 *    用 chrome.scripting.registerContentScripts 注册自动采集脚本（settings.autoCollectOrigins）
 *  - 初始化默认设置 / 迁移旧版线索数据
 *  - 点击工具栏图标打开右侧 Side Panel（sidePanel API），不支持时回退为弹出窗口 popup.html
 *  - 接收 content.js 自动采集到的线索，统一经 lib/store.js 去重入库
 */
importScripts('lib/extractor.js', 'lib/store.js');

var AUTO_SCRIPT_PREFIX = 'cnlhauto_';

function scriptIdForOrigin(origin) {
  var h = 5381;
  var s = String(origin || '');
  for (var i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  }
  return AUTO_SCRIPT_PREFIX + h.toString(16);
}

function getRegisteredScripts() {
  return new Promise(function (resolve) {
    if (!chrome.scripting || typeof chrome.scripting.getRegisteredContentScripts !== 'function') {
      resolve([]);
      return;
    }
    try {
      chrome.scripting.getRegisteredContentScripts(function (scripts) {
        void chrome.runtime.lastError;
        resolve(Array.isArray(scripts) ? scripts : []);
      });
    } catch (e) {
      resolve([]);
    }
  });
}

function unregisterScriptIds(ids) {
  return new Promise(function (resolve) {
    if (!ids.length || !chrome.scripting || typeof chrome.scripting.unregisterContentScripts !== 'function') {
      resolve();
      return;
    }
    try {
      chrome.scripting.unregisterContentScripts({ ids: ids }, function () {
        void chrome.runtime.lastError;
        resolve();
      });
    } catch (e) {
      resolve();
    }
  });
}

function permissionGranted(origin) {
  return new Promise(function (resolve) {
    try {
      chrome.permissions.contains({ origins: [origin + '/*'] }, function (has) {
        void chrome.runtime.lastError;
        resolve(Boolean(has));
      });
    } catch (e) {
      resolve(false);
    }
  });
}

/**
 * 让动态注册的自动采集内容脚本与用户设置保持一致：
 *  - 仅当 settings.autoCollect 开启，且站点仍在 settings.autoCollectOrigins 中，
 *    同时 chrome.permissions.contains 确认用户仍授予该 origin 的主机权限时，
 *    才对该 origin 注册 lib/extractor.js + content.js（document_idle）。
 *  - 其他所有站点不会被注入任何脚本。
 */
function syncAutoCollectScripts() {
  if (!chrome.scripting || typeof chrome.scripting.registerContentScripts !== 'function') {
    return Promise.resolve();
  }
  return CNLHStore.getSettings().then(function (settings) {
    var enabled = Boolean(settings.autoCollect);
    var origins = Array.isArray(settings.autoCollectOrigins) ? settings.autoCollectOrigins : [];
    return getRegisteredScripts().then(function (scripts) {
      var existingIds = scripts
        .filter(function (s) { return s && typeof s.id === 'string' && s.id.indexOf(AUTO_SCRIPT_PREFIX) === 0; })
        .map(function (s) { return s.id; });
      return unregisterScriptIds(existingIds).then(function () {
        if (!enabled || !origins.length) return [];
        return Promise.all(origins.map(function (origin) {
          var normalized = CNLHStore.normalizeOrigin(origin);
          if (!normalized) return Promise.resolve('');
          return permissionGranted(normalized).then(function (has) { return has ? normalized : ''; });
        }));
      });
    }).then(function (grantedOrigins) {
      var list = grantedOrigins.filter(Boolean).map(function (origin) {
        return {
          id: scriptIdForOrigin(origin),
          matches: [origin + '/*'],
          js: ['lib/extractor.js', 'content.js'],
          runAt: 'document_idle',
          persistAcrossSessions: true
        };
      });
      if (!list.length) return;
      return new Promise(function (resolve) {
        try {
          chrome.scripting.registerContentScripts(list, function () {
            var err = chrome.runtime.lastError;
            if (err) console.warn('[CNLH] 注册自动采集脚本失败：', err.message);
            resolve();
          });
        } catch (e) {
          console.warn('[CNLH] 注册自动采集脚本异常：', e);
          resolve();
        }
      });
    });
  }).catch(function (err) {
    console.warn('[CNLH] 同步自动采集脚本失败：', err);
  });
}

function initialize() {
  CNLHStore.ensureInitialized()
    .then(syncAutoCollectScripts)
    .catch(function (err) {
      console.warn('[CNLH] 初始化失败：', err);
    });
}

chrome.runtime.onInstalled.addListener(initialize);
chrome.runtime.onStartup.addListener(initialize);

// 设置变化（开启/关闭自动采集、增删授权站点）时同步动态内容脚本
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local' || !changes.settings) return;
  var oldVal = changes.settings.oldValue || {};
  var newVal = changes.settings.newValue || {};
  var originsChanged = JSON.stringify(oldVal.autoCollectOrigins || []) !== JSON.stringify(newVal.autoCollectOrigins || []);
  var toggleChanged = Boolean(oldVal.autoCollect) !== Boolean(newVal.autoCollect);
  if (originsChanged || toggleChanged) syncAutoCollectScripts();
});

// 用户添加/移除可选主机权限时（例如在扩展详情里撤销了某站点权限）也要同步
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(function () { syncAutoCollectScripts(); });
}
if (chrome.permissions && chrome.permissions.onRemoved) {
  chrome.permissions.onRemoved.addListener(function () { syncAutoCollectScripts(); });
}

// 点击扩展图标：优先打开右侧侧边栏（Side Panel），旧版或非 Chromium 浏览器回退为弹窗
chrome.action.onClicked.addListener(function (tab) {
  function openFallbackWindow() {
    return new Promise(function (resolve) {
      try {
        chrome.windows.create({
          url: chrome.runtime.getURL('popup.html'),
          type: 'popup',
          width: 480,
          height: 780
        }, function () {
          var err = chrome.runtime.lastError;
          if (err) console.error('[CNLH] 打开回退弹窗失败：', err.message);
          resolve();
        });
      } catch (err) {
        console.error('[CNLH] 打开回退弹窗异常：', err);
        resolve();
      }
    });
  }

  try {
    if (chrome.sidePanel && typeof chrome.sidePanel.open === 'function' && tab && tab.windowId != null) {
      return chrome.sidePanel.open({ windowId: tab.windowId }).catch(function (err) {
        console.warn('[CNLH] sidePanel.open 失败，回退弹窗：', err);
        return openFallbackWindow();
      });
    }
  } catch (err) {
    console.warn('[CNLH] sidePanel API 不可用，回退弹窗：', err);
  }
  return openFallbackWindow();
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || !message.action) return;

  if (message.action === 'saveLead') {
    CNLHStore.upsertLead(message.payload || {}, {
      source: message.mode === 'auto' ? 'auto' : 'manual',
      auto: message.mode === 'auto'
    }).then(function (result) {
      sendResponse({
        ok: result.action !== 'limit',
        action: result.action,
        error: result.error || ''
      });
    }).catch(function (err) {
      sendResponse({ ok: false, error: (err && err.message) || String(err) });
    });
    return true; // 异步响应
  }

  if (message.action === 'syncAutoCollect') {
    syncAutoCollectScripts().then(function () {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.action === 'init') {
    initialize();
    sendResponse({ ok: true });
    return;
  }
});
