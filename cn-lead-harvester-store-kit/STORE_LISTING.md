# Chrome Web Store / Microsoft Edge Add-ons 上架资料包（v2.2.0 商店合规版）

本目录是 **网页信息整理与 AI 笔记侧边栏**（显示名与 `manifest.json` 一致）的上架资料，不包含在扩展上传包内。

| 项目 | 路径 | 说明 |
| --- | --- | --- |
| 上传包（zip） | `cn-lead-harvester-store.zip` | `manifest.json` 位于压缩包**根目录**，仅含运行时必需文件 + `LICENSE` + `README.md`，可直接上传 Chrome Web Store 与 Microsoft Edge Add-ons |
| 隐私政策页 | `cn-lead-harvester-store-kit/privacy-policy.html` | 单文件静态页（中文 + English），使用下方 GitHub Pages 链接 |
| 重新打包脚本 | `cn-lead-harvester-store-kit/build-store-zip.py` | 修改扩展源码后运行 `python cn-lead-harvester-store-kit/build-store-zip.py` 重新生成上传包 |
| 扩展源码工程 | `cn-lead-harvester/` | 从商店包还原的运行源码 |

- 项目主页 https://github.com/FuzzyLogic112/cn-lead-harvester
- 支持与反馈 https://github.com/FuzzyLogic112/cn-lead-harvester/issues
- 隐私政策 https://fuzzylogic112.github.io/cn-lead-harvester/privacy-policy.html
- 上传包 https://github.com/FuzzyLogic112/cn-lead-harvester/releases/download/v2.2.0/cn-lead-harvester-store.zip

---

## 1. 商店展示信息（可直接粘贴）

### 1.1 名称 Name

- **中文：** 网页信息整理与 AI 笔记侧边栏
- **English：** Web Page Info Organizer & AI Notes Side Panel

### 1.2 简短描述 Summary（manifest description，≤ 132 字符）

- **中文（76 字符）：**
  > 在你主动操作时整理当前网页的公开文字与联系方式，用 AI 提炼要点、匹配评分并生成文案，可导出 Excel 兼容 CSV 或同步飞书。数据仅保存在本机。
- **English：**
  > Organize public page text and contact details on demand, turn them into structured AI notes, export Excel-friendly CSV or push to Feishu. Data stays local.

### 1.3 详细描述 Detailed Description（中文）

> **网页信息整理与 AI 笔记侧边栏** 是一款轻量的浏览器侧边栏工具：只在你主动点击时，整理当前网页上公开可见的文字与联系方式，再用你自己配置的 AI 接口做结构化提炼、匹配评分和文案生成，最后导出为 Excel 兼容的 CSV，或同步到你的飞书群 / 多维表格。
>
> **主要功能**
> - **一键整理当前页**：点击「采集当前页」，读取当前标签页的公开标题、网址、发布时间与正文摘录，自动识别页面中公开出现的邮箱（含 `[at]`、`(dot)`、`#` 等常见写法）、手机号、座机 / 400 热线、微信号与 Base64 编码的联系方式。
> - **三种 AI 笔记模式**：💼 求职 / 招聘、🛠️ 外包 / 接单、🌍 外贸 / 商业情报。每条笔记记住自己的模式，按模式输出结构化字段、1–5 匹配分、推荐理由和中文破冰 / 接单文案或英文 Cold Email。
> - **AI 服务商可选**：DeepSeek、Google Gemini，或任意 OpenAI 兼容接口（通义千问、智谱 GLM、OpenAI 等）。API Key 只保存在本机。
> - **本地存储与去重**：线索与设置保存在浏览器本机 `chrome.storage.local`（最多约 2000 条）；相同 URL 自动更新，同站点相同内容自动去重，支持搜索、按站点筛选、按匹配分排序、删除与清空。
> - **导出与同步**：导出带 UTF-8 BOM 的 CSV（Windows / macOS Excel 双击打开中文不乱码）、一键复制全部联系方式与全部文案；支持飞书群机器人 Webhook 互动卡片与飞书多维表格自动化 Webhook 逐条写入。
> - **按需权限与明确同意**：不再申请访问所有网站的权限。只有你点击「采集当前页」时临时读取当前页；「浏览时自动采集」只在你逐个站点明确授权后生效。首次使用会展示数据发送说明，必须由你勾选同意后才会把数据发送到你配置的 AI 接口或飞书 Webhook。
>
> **隐私承诺**
> 扩展开发者不运营任何收集数据的服务器，不会收到你的网页内容、个人简介或 API Key，不出售、不共享你的数据。所有脚本都打包在扩展内，不使用远程代码。
>
> **开源许可**
> 本项目基于开源项目 B2B Lead Scraper（MIT License）改造，并保留其许可证与署名。

### 1.4 Detailed Description (English)

> **Web Page Info Organizer & AI Notes Side Panel** is a lightweight browser side-panel tool. Only when you take an action, it organizes the publicly visible text and contact details on the page you are viewing, turns them into structured notes with your own AI endpoint, and lets you export Excel-friendly CSV or send results to your own Feishu webhook.
>
> **Key features**
> - **One-click page organizer:** Click “Collect current page” to read the active tab’s public title, URL, publish time and body excerpt, and extract publicly visible email addresses (including obfuscated forms), phone / hotline numbers, WeChat IDs and Base64-encoded contact details.
> - **Three AI note modes:** Job & Recruiting, Freelance & Outsourcing, and Trade & Business Intelligence. Each note remembers its mode, with structured fields, a 1–5 match score, a short rationale, and a Chinese outreach message or English cold email.
> - **Bring your own AI provider:** DeepSeek, Google Gemini, or any OpenAI-compatible endpoint (Qwen, GLM, OpenAI, etc.). API keys are stored locally only.
> - **Local storage & deduplication:** Notes and settings are stored in local `chrome.storage.local` (up to ~2,000 items). Same-URL updates, same-site content deduplication, search, site filter, sort by score, delete and clear all.
> - **Export & sync:** UTF-8 BOM CSV that opens cleanly in Excel, one-click copy of all contact details and all generated copy, plus Feishu group-bot interactive cards and Feishu Bitable automation webhook records.
> - **Least-privilege permissions & affirmative consent:** No all-sites host permission. The current page is read only when you click “Collect current page”; auto-collect runs only on individual sites you explicitly authorize. A non-dismissible disclosure explains what is sent and where; data is sent to your configured AI endpoint or Feishu webhook only after you give affirmative consent.
>
> **Privacy**
> The developer does not operate any data-collecting server and never receives your page content, profile text, or API keys. Data is not sold or shared. All scripts are bundled; no remote code is used.
>
> **License**
> Based on B2B Lead Scraper (MIT License); original license and attribution are preserved.

### 1.5 类别 / Category

- Chrome Web Store：**Productivity → Tools**（生产力 → 工具）
- Edge Add-ons：**Productivity**（生产力）

---

## 2. 单一用途声明 Single purpose（CWS「隐私权规范」页 / Edge 提交表单）

**English（建议直接粘贴）：**

> The extension has one single purpose: to help the user turn the publicly visible text and contact details of the current web page into organized local notes in a side panel, optionally enrich those notes with the user's own configured AI endpoint, and export or sync them to the services the user configured (CSV download or Feishu webhook).

**中文：**

> 本扩展的单一用途是：在侧边栏中把用户当前浏览网页的公开文字与联系方式整理为本机笔记，并可选择用用户自己配置的 AI 接口做结构化提炼，以及导出 CSV 或同步到用户自己配置的飞书 Webhook。

---

## 3. 权限审核说明 Permission Justification（逐项，可直接粘贴）

> 在 Chrome Web Store 开发者后台「隐私权规范 → 权限正当性说明」和 Edge Partner Center 的权限说明中，按下列内容逐项填写。

### 3.1 `storage`

- **EN:** Used to save the user's collected notes (leads), extension settings (cleaning mode, theme, deduplication, per-site auto-collect authorizations), the user's data-sharing consent record, and the user's own AI API keys and Feishu webhook URL locally via `chrome.storage.local` on the user's device. This data is not transmitted to the developer.
- **中文：** 通过 `chrome.storage.local` 在本机保存用户采集的线索笔记、扩展设置（清洗模式、主题、去重、逐站点自动采集授权）、数据发送同意记录，以及用户本人填写的 AI API Key 与飞书 Webhook 地址。以上数据不会发送给开发者。

### 3.2 `activeTab`

- **EN:** Grants temporary access to the currently active tab only when the user invokes the extension (clicks the toolbar icon or the “Collect current page” button), so the extension can read the public text of the page the user explicitly asked to organize. The extension has no persistent access to browsing history or other tabs.
- **中文：** 仅在用户主动调用扩展（点击工具栏图标或侧边栏「采集当前页」按钮）时，临时访问当前激活的标签页，读取用户要求整理的页面公开文字。扩展不会长期访问浏览历史或其他标签页。

### 3.3 `sidePanel`

- **EN:** Displays the extension's main user interface in the browser's side panel (Chrome Side Panel API / Edge sidebar), which is the extension's primary UI.
- **中文：** 使用浏览器 Side Panel API 在右侧侧边栏显示扩展的主界面，这是扩展的主要操作界面。

### 3.4 `scripting`

- **EN:** Injects the extension's own bundled script (`lib/extractor.js` and `content.js`, packaged in the extension — no remote code) into the current tab when the user clicks “Collect current page” (using the `activeTab` grant) or into sites for which the user explicitly granted per-site auto-collect permission (registered dynamically via `chrome.scripting.registerContentScripts` with `matches: [grantedOrigin + '/*']`). It is used only to read the public page text and extract publicly visible contact details.
- **中文：** 当用户点击「采集当前页」（配合 `activeTab`）或对某站点明确授权「自动采集」后（通过 `chrome.scripting.registerContentScripts` 仅匹配 `已授权 origin + '/*'`），向对应页面注入扩展自带的 `lib/extractor.js` 与 `content.js`（均为安装包内脚本，无远程代码），仅用于读取页面公开文字并提取公开可见的联系方式。

### 3.5 `host_permissions`（仅 3 个默认接口域名）

| 声明项 | English justification | 中文说明 |
| --- | --- | --- |
| `https://api.deepseek.com/*` | Calls the DeepSeek Chat Completions API with the user's own API key when the user clicks “Test connection”, “Incremental clean” or “Clean this item”. No request is made without an explicit user action. | 仅当用户点击「测试连接」「增量清洗」「清洗此条」时，使用用户本人的 API Key 调用 DeepSeek 对话补全接口。无用户操作时不发起请求。 |
| `https://generativelanguage.googleapis.com/*` | Calls the Google Gemini generateContent API with the user's own API key when the user selects Gemini and clicks “Test connection” or runs AI cleaning. | 当用户选择 Google Gemini 并点击「测试连接」或运行 AI 清洗时，使用用户本人的 API Key 调用 Gemini generateContent 接口。 |
| `https://open.feishu.cn/*` | Delivers the cleaned lead data to the Feishu group-bot or Bitable automation webhook URL that the user configured, only when the user clicks “Push to Feishu”. | 仅当用户点击「推送到飞书」时，把已清洗的线索数据发送到用户自己填写的飞书群机器人或多维表格自动化 Webhook 地址。 |

### 3.6 `optional_host_permissions`（`https://*/*`、`http://*/*`）

- **EN:** Requested at runtime, **per individual origin**, only in two user-initiated cases: (1) the user enters a custom OpenAI-compatible Base URL or a custom Feishu webhook on a domain other than the three default endpoints above — the extension calls `chrome.permissions.request({ origins: [urlOrigin + '/*'] })` only for that endpoint's origin when saving/testing settings or calling the endpoint; (2) the user clicks “Allow auto-collect for this site” or turns on the auto-collect toggle while on a specific page — the extension requests only that page's origin (`currentOrigin + '/*'`) and registers the bundled content script only for that granted origin. If the user declines, no access is granted and the related feature does not run. The extension never holds a persistent all-sites permission in its manifest.
- **中文：** 仅在两种由用户主动触发的情况下，**按单个 origin** 在运行时申请：① 用户填写了上述三个默认接口之外的自定义 OpenAI 兼容 Base URL 或自定义飞书 Webhook 时，保存/测试设置或调用前只对该接口域名调用 `chrome.permissions.request({ origins: [urlOrigin + '/*'] })`；② 用户在具体网页上点击「允许当前站点自动采集」或开启自动采集开关时，只申请该页面 origin（`当前 origin + '/*'`），并只对该授权站点动态注册扩展内置内容脚本。用户拒绝授权时不会获得任何权限，对应功能也不会运行。扩展清单中不声明任何常驻的全站主机权限。

### 3.7 未申请的权限（可粘贴到备注 / 审核说明）

- **EN:** The extension does not request `tabs`, `cookies`, `history`, `webRequest`, `downloads`, `management`, `nativeMessaging`, or any other permission. It does not use a background content script declared for all URLs; `content_scripts` is not declared in `manifest.json`.
- **中文：** 扩展未申请 `tabs`、`cookies`、`history`、`webRequest`、`downloads`、`management`、`nativeMessaging` 等任何与核心功能无关的权限；`manifest.json` 中未声明 `content_scripts`，不向所有网站常驻注入脚本。

---

## 4. 远程代码声明 Remote code

- **Chrome Web Store 选项：** 选择 **“No, I am not using remote code.”**
- **EN explanation:** All JavaScript and CSS (background service worker, side panel, content scripts, extractors, exporters) are packaged inside the extension. AI API responses and Feishu responses are treated only as data (JSON parsed as plain data), never executed as code. There are no external script tags, no `eval`, no `new Function`, and no remotely loaded modules.
- **中文说明：** 所有脚本与样式（后台 Service Worker、侧边栏、内容脚本、提取器、导出器）均打包在扩展安装包内。AI 接口与飞书接口的返回值只作为数据解析，绝不作为代码执行；不存在外部 `<script>`、`eval`、`new Function` 或远程加载模块。

---

## 5. 用户数据披露问卷建议答案（Privacy Practices / Data Usage）

在 Chrome Web Store「隐私权规范 → 数据使用」与 Edge Partner Center 的隐私问卷中，建议如实填写：

| 问卷项 | 建议答案 | 理由 |
| --- | --- | --- |
| 是否收集或使用以下数据（问答勾选） | 仅勾选 **Website content（网站内容）** 与 **User-generated content（用户生成内容，即用户填写的个人简介 / 技能背景）**；如问卷将 API Key 归为 **Authentication information**，也勾选并注明仅本地存储、不传开发者 | 用户主动采集的页面文字 / 联系方式与个人简介在用户点击 AI 清洗或飞书推送时会发送到用户自己配置的第三方接口 |
| 数据是否出售给第三方？ | **No / 否** | 不出售、不出租 |
| 数据是否用于与核心功能无关的目的？ | **No / 否** | 仅用于网页信息整理、AI 笔记与用户配置的导出 / 同步 |
| 数据是否用于判断信用度或贷款？ | **No / 否** | 不用于此类目的 |
| 是否将数据转让给第三方？ | 仅在用户主动操作时发送给**用户自己配置的** AI 服务商 / 飞书 Webhook；不会发送给开发者或广告商 | 见隐私政策「数据何时会离开你的设备」 |
| 是否遵守 Limited Use（有限使用）要求？ | **Yes / 是** | 数据仅用于扩展单一用途 |
| 是否使用远程代码？ | **No / 否** | 所有脚本均打包在扩展内 |

---

## 6. 审核测试步骤 Reviewer Test Instructions（可直接粘贴）

1. Install the extension and click its toolbar icon to open the side panel (or the fallback popup on older browsers).
2. On first open, a non-dismissible data-sharing disclosure appears with a checkbox. Tick “我已阅读并理解以上说明” and click “同意并继续” (Agree and continue). Verify that without ticking, the agree button is disabled, and that clicking “暂不同意，仅使用本地功能” keeps a persistent banner and blocks AI cleaning / Test connection / Push to Feishu.
3. Open any public article or job page (for example a public V2EX thread). Click “采集当前页” (Collect current page) in the side panel. The extension injects its bundled script via `activeTab` + `chrome.scripting.executeScript` and saves the page to the local list. No host permission prompt is required for this action.
4. To test a connection/cleaning without a real API key, open Settings → AI provider, choose “DeepSeek”, enter any key, click “测试连接” (Test connection). The extension contacts `https://api.deepseek.com/*` (declared host permission) and shows either a success or a specific error message. For a custom OpenAI-compatible Base URL on another domain, clicking Save / Test triggers Chrome's optional-permission prompt for that single origin.
5. To test per-site auto-collect: with a public page active, click “允许当前站点自动采集” (Allow auto-collect for this site). Chrome shows an optional-permission prompt for that site's origin only. After allowing, a dynamic content script is registered for that origin only (`chrome.scripting.getRegisteredContentScripts` lists `cnlhauto_*` entries with `matches: [origin + '/*']`). Clicking “移除该站点授权” removes the permission and unregisters the script.
6. Feishu: enter a Feishu group-bot webhook URL (`https://open.feishu.cn/open-apis/bot/v2/hook/...`) and click “推送到飞书”. The extension posts cleaned leads only when the button is clicked.
7. Verify `chrome://extensions` → Details: Site access shows only the three declared API endpoints by default; no access to all sites is requested.

---

## 7. 提交前检查清单

- [ ] 上传包使用 `cn-lead-harvester-store.zip`（`manifest.json` 在 zip 根目录，不含 tests / docs / store-kit 文件）
- [ ] 版本号为 `2.2.0`，`manifest.json` 中无 `<all_urls>`、无 `content_scripts`
- [ ] `permissions` 仅 `storage`、`activeTab`、`sidePanel`、`scripting`
- [ ] `host_permissions` 仅 `https://api.deepseek.com/*`、`https://generativelanguage.googleapis.com/*`、`https://open.feishu.cn/*`
- [ ] `optional_host_permissions` 为 `https://*/*`、`http://*/*`
- [x] `privacy-policy.html` 已部署到公网 HTTPS，并验证 HTTP 200。提交时复制文首链接至 Privacy Policy URL
- [ ] Chrome Web Store「单一用途说明」「权限正当性说明」「远程代码：否」「数据使用问卷」按本文件第 2–5 节填写
- [ ] Edge Add-ons 提交时填写相同的权限说明与隐私政策 URL，并上传同一 zip
- [ ] 上传图标：`icons/icon128.png`（商店图标 128×128）；两店共用以下 3 张 1280×800 PNG 截图，使用模拟数据，隐藏密钥、Webhook、真实联系方式和个人标签页。
- [ ] 在 Chrome 和 Edge 按第 6 节实测。原包未附 npm 测试工程。

---

## 8. v2.2.0 商店合规改动摘要

1. **权限最小化**：移除 `<all_urls>` 主机权限与 `content_scripts` 全局声明；改为 `activeTab` + `chrome.scripting.executeScript` 按需注入；自动采集改为逐站点 `chrome.permissions.request({ origins: [origin + '/*'] })` 授权 + 后台 `chrome.scripting.registerContentScripts` 仅对已授权站点注册；自定义 AI Base URL / 飞书 Webhook 也按 origin 在运行时申请可选权限。
2. **数据发送明确同意**：侧边栏新增不可绕过的同意遮罩（勾选 + 「同意并继续」，持久化到 `settings.dataConsentAccepted`）与常驻提示横幅；AI 清洗、测试连接、飞书推送统一经 `requireDataConsent()` 门控；设置页提供「撤回同意」。
3. **商店安全元数据**：名称与描述改为单一用途的「网页信息整理与 AI 笔记侧边栏」定位，不点名具体平台；版本升至 `2.2.0`；新增中英双语隐私政策页与本上架资料包。
4. **功能保持不变**：三模式（求职 / 外包 / 外贸）、全部国内站点适配器（V2EX、Boss直聘、小红书、脉脉、猎聘、电鸭、微信公众号、智包、程序员客栈、猿急送）、联系方式提取与 Base64 解码、UTF-8 BOM CSV、飞书群机器人与多维表格同步全部保留。

## 9. 两店提交顺序

1. 在 Chrome 和 Edge 分别加载解压后的发布附件，按第 6 节测试，使用干净的浏览器配置截取以下画面。
   - 首次使用的数据发送同意说明，展示选择按钮。
   - 示例网页和侧边栏，展示采集后的列表、来源与 CSV 导出入口。
   - AI 清洗后的模拟记录，展示摘要、匹配评分与生成文案。
2. 在 [Chrome 开发者后台](https://chrome.google.com/webstore/devconsole/) 和 [Edge 合作伙伴中心](https://partner.microsoft.com/dashboard/microsoftedge/overview) 分别上传发布附件。勿上传 GitHub 自动生成的源码压缩包。
3. 使用文首的项目、支持与隐私链接。第 1 节为展示文案，第 2–5 节为用途、权限、远程代码和数据披露参考，第 6 节为审核步骤。按实际使用的数据核对问卷后提交。
4. 使用源码目录下的 icons/icon128.png，上传截图并预览。规格参考 [Chrome](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) 和 [Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/publish/publish-extension)。


## 10. 已备好的素材
使用 [商店图标](../cn-lead-harvester/icons/icon128.png) 和三张 1280×800 PNG，按顺序上传 [线索列表](screenshots/01-leads.png)、[模拟 AI 结果](screenshots/02-ai.png)、[数据授权](screenshots/03-consent.png)。截图来自 Edge 扩展页面，使用模拟数据与模拟接口。
