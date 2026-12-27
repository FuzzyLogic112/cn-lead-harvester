# 网页信息整理与 AI 笔记侧边栏（Chrome / Edge 扩展 · Manifest V3 · v2.2.0 商店合规版）

一个直接「加载已解压」即可使用的侧边栏笔记工具：在浏览 **V2EX、Boss直聘、小红书、脉脉、猎聘、电鸭、智包、程序员客栈、猿急送、微信公众号** 以及任意普通网页时，点击「采集当前页」即可整理当前页面公开的正文与联系方式；支持用 **DeepSeek / OpenAI 兼容接口 / Google Gemini** 对笔记做结构化提炼、1–5 分匹配度打分和文案生成，内置 **💼 求职 / 招聘、🛠️ 外包 / 接单、🌍 外贸 / 商业情报** 三种模式（一键切换，逐条记录模式，按模式生成中文破冰/接单文案或英文 Cold Email 开发信）；支持 **带 UTF-8 BOM 的 CSV 导出**、**一键复制所有联系方式** 和 **飞书群机器人 / 飞书多维表格 Webhook 推送**。

> **v2.2.0 商店合规版**：已移除全站通配主机权限（all-urls）与全局 `content_scripts`，改为 `activeTab` + `chrome.scripting.executeScript` 按需注入、逐站点授权自动采集、首次使用不可绕过的**数据发送同意说明**，以及中英双语隐私政策与上架资料包（见 `../cn-lead-harvester-store-kit/`）。全部功能（三模式 / 站点适配器 / CSV / 飞书）保持不变。

> 本项目基于开源项目 [jeremymartinezq/B2B-Lead-Scraper](https://github.com/jeremymartinezq/B2B-Lead-Scraper)（MIT License）改造，保留其 `LICENSE` 与署名（见文末「开源致谢」）。

---

## 一、三步安装

**方式 A（商店上传包，推荐）：** 使用 `/workspace/projects/cn-lead-harvester-store.zip`——压缩包内 `manifest.json` 位于根目录，可直接上传 Chrome Web Store 与 Microsoft Edge Add-ons；本地安装时先解压到一个文件夹（例如 `cn-lead-harvester/`）再加载。

**方式 B（直接使用源码目录）：** 使用 `cn-lead-harvester/` 文件夹。

1. 准备一个包含 `manifest.json` 的文件夹（解压 `cn-lead-harvester-store.zip` 或直接使用 `cn-lead-harvester/`）。
2. 打开 Chrome（或 Edge），地址栏输入 `chrome://extensions/`（Edge 为 `edge://extensions/`），打开 **开发者模式**。
3. 点击左上角 **加载已解压的扩展程序**，选择该文件夹（能看到 `manifest.json` 的那一层）即可。

安装后建议在浏览器右上角「拼图」菜单里把本扩展 **固定** 到工具栏。
点击工具栏图标会在右侧打开 **侧边栏（Side Panel）**；若浏览器不支持或版本较旧，会自动回退为独立弹窗（`popup.html`）显示同一套界面。

环境要求：Chrome / Chromium 114+（Manifest V3、Side Panel API）。无需安装依赖、无需构建，纯 HTML / CSS / JS。

---

## 二、首次使用：数据发送同意说明

首次打开侧边栏时，会显示一份**不可绕过的「数据使用授权」说明**（无关闭按钮），逐项写明：

- **发送什么**：仅在你主动点击「测试连接」「增量清洗 / 清洗此条」或「推送到飞书」时，发送你主动采集的当前网页标题、网址、正文摘录与提取到的联系方式，以及你在「设置」中填写的个人简介 / 技能背景；不会发送浏览历史、其他标签页或未采集的页面。
- **发送到哪里**：只发送到你自行选择的 AI 服务商接口（DeepSeek、Google Gemini 或你填写的 OpenAI 兼容 Base URL）和 / 或你填写的飞书 Webhook 地址；扩展开发者不会收到这些数据。
- **API Key 与本地数据**：API Key、线索与设置只保存在本机 `chrome.storage.local`，不会上传给开发者或任何其他服务器。

必须勾选「我已阅读并理解以上说明」并点击 **「同意并继续」**（保存为 `settings.dataConsentAccepted = true`）后，AI 清洗、测试连接与飞书推送才会启用。若点击「暂不同意，仅使用本地功能」，界面底部会常驻提示横幅，本地采集、CSV 导出与复制仍可用，外部发送保持禁用，直到你同意。可随时在「设置 → 数据与隐私」中 **撤回同意**。

---

## 三、快速使用

### 1. 设置（第一次使用先做这一步）
打开插件 →「**设置**」标签：

- **个人简介 / 技能背景**：例如「熟悉 AI 工具、自动化脚本、浏览器插件开发，Python / JavaScript，可接远程外包」。AI 会据此打分并生成自荐文案。
- **AI 模型设置**（三选一，API Key 只保存在本机 `chrome.storage.local`）：
  - **DeepSeek**：接口 `https://api.deepseek.com/v1/chat/completions`，默认模型 `deepseek-chat`，填入 API Key 即可。
  - **OpenAI 兼容**：填写 Base URL + 模型名 + API Key，适用于通义千问（DashScope 兼容模式）、智谱 GLM、OpenAI、各类中转/聚合接口。Base URL 填到版本号即可，例如 `https://dashscope.aliyuncs.com/compatible-mode/v1`，插件会自动拼接 `/chat/completions`。保存或测试时，会按该接口域名弹出**可选访问权限**请求，允许后才能调用。
  - **Google Gemini**：默认模型 `gemini-2.5-flash`，填入 API Key 即可。
  - 可点击「**测试连接**」验证配置。
- **飞书同步设置**（可选）：
  - **飞书群机器人 Webhook（互动卡片）**：飞书群 → 设置 → 群机器人 → 添加「自定义机器人」，复制 Webhook 地址（`https://open.feishu.cn/open-apis/bot/v2/hook/...`）。
  - **飞书多维表格自动化 Webhook（逐条记录）**：在多维表格「自动化 → 当收到 Webhook 请求时」创建流程并复制地址，插件会逐条 POST 中文键字段（字段示例可在「导出 / 同步」页展开查看）。若 Webhook 不在 `open.feishu.cn` 域名下，会按域名请求可选访问权限。
- 点击「**保存设置**」。

### 2. 线索列表
- 打开目标页面（如 V2EX 招聘帖、Boss直聘职位页、小红书笔记等），点击侧边栏顶部「**采集当前页**」。此时扩展通过 `activeTab` + `chrome.scripting.executeScript` 按需注入采集脚本，**不需要访问所有网站的权限**。
- 若打开面板后切换到了别的标签页（`activeTab` 失效），点击「采集当前页」时浏览器会就当前站点弹出一次**单站点访问授权**，允许后即可采集。
- **浏览时自动采集（逐站点授权）**：默认关闭。在某个网页上打开「自动采集」开关，或点击站点权限栏的「**允许当前站点自动采集**」，浏览器只会为该站点 origin 弹出权限请求；允许后后台仅对已授权站点动态注册采集脚本（`chrome.scripting.registerContentScripts`，`matches` 仅为该 origin）。可随时点击「移除该站点授权」撤销。未授权站点不会注入任何脚本。
- 采集内容：页面标题、URL、域名、发布时间、清洗后的正文；并自动提取：
  - 邮箱（含 `[at]` / `(at)` / `[dot]` / `at dot` / `#` 等混淆写法，如 `zhangsan [at] gmail [dot] com`、`bar#qq#com`）
  - 中国大陆手机号（`1[3-9]` 开头 11 位，支持 `+86`、空格、横线分隔；自动避开薪资、日期、订单号、时间戳、身份证号等长数字）
  - 座机 / 400、800 企业热线
  - 微信号（`微信：` / `vx:` / `wx:` / `V：` / `WeChat ID:` / `wxid_` 等写法）
  - **Base64 编码联系方式**（V2EX 常见防爬写法，如 `MTM4MDAxMzgwMDA=` → `13800138000`）：自动解码并以紫色「Base64→…」标签标出
- 去重：同一 URL 只保留一条（内容更新时刷新并保留原有 AI 结果）；「设置 → 同域名内容去重」开启时，同站点相同标题/联系方式/正文的页面只保留一条。
- 支持关键词搜索、按站点筛选、仅看有联系方式、按匹配分排序、删除单条线索。

### 3. AI 清洗与匹配
- 顶部「**清洗模式**」一键切换三种场景（立即保存到 `settings.mode`，默认 `job`）：
  - **💼 求职 / 招聘（job）**：公司/发布方、岗位/需求名称、薪资/预算、城市/是否远程、联系方式；帖子类型为真招聘 / 真外包 / 广告/水贴 / 其他；生成中文「破冰打招呼 / 自荐文案」。
  - **🛠️ 外包 / 接单（freelance）**：客户/发布方、项目名称、预算/报价、工期/截止、技术栈/交付要求、联系方式；帖子类型为真外包 / 真需求 / 广告/水贴 / 其他；生成中文「接单自荐 / 报价文案」（突出复用成熟方案、快速交付）。
  - **🌍 外贸 / 商业情报（trade）**：公司名称、主营业务/产品、目标市场、关键联系人/职位、联系方式；帖子类型为高意向客户 / 普通企业 / 无效页；生成简洁专业的**英文 Cold Email 开发信**。
- 切到「**AI 清洗与匹配**」，点击「**增量清洗（N 条待清洗）**」：处理尚未清洗、内容已更新或上次清洗失败的线索；勾选「**强制重新清洗全部**」才会重跑已清洗项。每条线索会记住清洗时的 `ai.mode`，混合模式的线索在同一列表中按各自模式渲染字段标签和文案。
- 支持按「全部 / 仅已清洗 / 高分 ≥4 / 待清洗」筛选与按匹配分排序；每条卡片可单独「重新清洗此条」（按当前选中的模式重新清洗）。

### 4. 导出 / 同步
- **导出 CSV（Excel 兼容）**：文件开头带 UTF-8 BOM（`\uFEFF`），Windows / macOS 的 Excel 双击打开中文不乱码；包含通用列 + 三种模式专属列（求职列 / 外包列 / 外贸列）与「线索模式」列，混合模式线索在同一张表中按对应列展示、互不串列。
- **一键复制所有联系方式**：按线索分组汇总（手机 / 微信 / 邮箱 / 座机，自动去重）。
- **复制全部文案**：汇总所有已生成的破冰文案 / 接单自荐文案 / 英文 Cold Email，并标注所属模式。
- **推送到飞书**：仅推送已清洗线索，可按「仅未推送过 / 全部」与匹配分筛选；群机器人互动卡片与多维表格记录均按 `ai.mode` 渲染对应字段标签（外加「线索模式」字段，并保留旧版招聘字段别名以兼容既有 Bitable 映射）。推送过会标记并计入统计。

---

## 四、常见问题

- **点击图标没反应？** 首次安装后先到 `chrome://extensions/` 确认已启用；若 Chrome 版本低于 116，会以弹窗窗口打开（`popup.html` 自动跳转到面板）。
- **「采集当前页」提示失败或要求授权？** 仅支持 `http / https` 网页；若打开面板后切换了标签页，点击「采集当前页」时在浏览器的单站点授权提示中点击「允许」即可。浏览器内置页面（`chrome://`、扩展商店）无法采集。
- **AI 接口请求失败？** 检查 API Key、余额与 Base URL；使用自定义 OpenAI 兼容 Base URL 时确认已允许访问该域名；「测试连接」会给出具体中文错误。Base URL 一般填到 `/v1` 版本号即可。
- **自动采集是否会保存很多无关页面？** 不会：自动采集只在你逐个授权的站点运行，且只保存检测到至少一个联系方式的页面，默认关闭。
- **数据存在哪里？** 全部保存在本机 `chrome.storage.local`（最多约 2000 条线索，正文每条截断至 6000 字）。除了你主动操作时向你配置的 AI 接口与飞书 Webhook 发送数据之外，插件不会向任何服务器发送数据。
- **隐私政策与上架文案在哪里？** 见 `../cn-lead-harvester-store-kit/privacy-policy.html` 与 `../cn-lead-harvester-store-kit/STORE_LISTING.md`；上传包为 `../cn-lead-harvester-store.zip`。

---

## 五、权限说明（权限最小化）

| 权限 | 用途 |
| --- | --- |
| `storage` | 在本机保存线索、设置、同意记录与 API Key |
| `activeTab` | 点击扩展图标 / 「采集当前页」时临时访问当前标签页 |
| `sidePanel` | 在浏览器右侧以侧边栏显示面板 |
| `scripting` | 点击「采集当前页」或授权某站点自动采集后，向该页面注入扩展内置采集脚本（无远程代码） |
| `host_permissions`：`https://api.deepseek.com/*`、`https://generativelanguage.googleapis.com/*`、`https://open.feishu.cn/*` | 仅在你主动操作时调用 DeepSeek / Gemini 默认接口与飞书默认 Webhook |
| `optional_host_permissions`：`https://*/*`、`http://*/*` | **仅运行时按单个 origin 申请**：自定义 OpenAI 兼容 Base URL / 自定义飞书 Webhook 域名，或你明确点击「允许当前站点自动采集」的站点 |

未申请 `tabs`、`cookies`、`history`、`webRequest`、`downloads` 等权限；`manifest.json` 不声明全局 `content_scripts`。

---

## 六、目录结构

```
cn-lead-harvester/
├── manifest.json          # MV3 清单（sidePanel + service worker；无全局 content_scripts / 无全站通配主机权限）
├── background.js          # Service Worker：初始化、旧数据迁移、打开侧边栏/回退弹窗、按授权站点动态注册自动采集脚本
├── content.js             # 页面采集：国内站点正文定位 + 仅限已授权站点的自动采集 + SPA 路由监听
├── sidepanel.html         # 侧边栏主界面（四个标签页 + 数据发送同意遮罩/横幅 + 站点授权栏）
├── popup.html             # 侧边栏不可用时的弹窗回退入口
├── panel.css              # 界面样式（含深色模式）
├── app.js                 # 面板交互逻辑（同意门控 / 可选权限申请 / 三模式 UI）
├── lib/
│   ├── extractor.js       # 国内联系方式提取 / Base64 解码 / URL 规范化 / 内容指纹 / 站点适配器（浏览器 + Node 共用）
│   ├── export.js          # CSV（UTF-8 BOM，三模式通用+专属列）/ 联系方式汇总 / 飞书卡片与多维表格载荷
│   ├── ai.js              # DeepSeek / OpenAI 兼容 / Gemini 调用、三模式提示词与 JSON 解析校验
│   └── store.js           # chrome.storage.local 存储、去重、旧版数据迁移、同意与 origin 辅助函数
├── icons/                 # 沿用原项目图标（icon16 / icon48 / icon128）
├── tests/run-tests.js     # Node 测试
├── LICENSE                # 原项目 MIT 许可证（保留）
├── README.md
└── package.json

../cn-lead-harvester-store-kit/
├── privacy-policy.html    # 中英双语隐私政策（部署到 GitHub Pages / Netlify 等后填入商店 Privacy Policy URL）
├── STORE_LISTING.md       # Chrome / Edge 商店简介 + 每项权限审核说明（Permission Justification）+ 提交清单
└── build-store-zip.py     # 重新生成 ../cn-lead-harvester-store.zip（manifest.json 位于 zip 根目录）

../cn-lead-harvester-store.zip  # 商店上传包：仅运行时文件 + LICENSE + README.md
```

### 运行测试与打包（可选）

```bash
export PATH="/workspace/tooling/node/bin:$PATH"
node --check background.js && node --check content.js && node --check app.js \
  && for f in lib/*.js tests/*.js; do node --check "$f"; done
python3 ../cn-lead-harvester-store-kit/build-store-zip.py
node tests/run-tests.js
```

测试覆盖：普通/混淆邮箱、手机号与座机（含防误判）、微信号、V2EX Base64 联系方式解码、URL 规范化与去重、存储去重、带 BOM 的 CSV 生成与公式注入防护、飞书载荷、AI 提示词/响应解析/Mock 请求（含 `response_format` 降级重试与 Gemini thought 过滤）、三模式（求职 / 外包 / 外贸）提示词与字段归一、混合模式 CSV 与飞书卡片/多维表格输出、站点适配器（含智包 / 程序员客栈 / 猿急送域名匹配、选择器与标题清理）、`manifest.json` 权限最小化（无全站通配主机权限、无 `content_scripts`、显式与可选主机权限）、`activeTab` 按需注入、按站点自动采集授权、数据发送同意门控、隐私政策与上架资料、上传包结构校验。

---

## 七、开源致谢与许可

- 原项目：[jeremymartinezq/B2B-Lead-Scraper](https://github.com/jeremymartinezq/B2B-Lead-Scraper)（MIT License，Copyright (c) 2024 B2B Lead Scraper）。
- 复用/改造内容：MV3 清单结构与基础配置、后台 Service Worker 初始化与扫描计数思路、Content Script 的自动扫描与 MutationObserver 防抖重采机制、弹窗 UI 结构与深色模式样式、CSV 导出（升级为 UTF-8 BOM）与图标资源。
- 新增的国内化能力：V2EX / Boss直聘 / 小红书 / 脉脉 / 猎聘 / 电鸭 / 智包 / 程序员客栈 / 猿急送 / 微信公众号正文定位、中文混淆邮箱与手机/座机/微信号提取、V2EX Base64 联系方式解码标记、Side Panel 四分区界面、URL + 域名内容去重、DeepSeek / OpenAI 兼容 / Gemini 增量清洗、三模式（求职 / 外包 / 外贸）匹配打分与文案生成、一键复制联系方式、飞书群机器人与多维表格 Webhook 推送、旧版线索自动迁移。
- 本项目继续以 MIT License 发布，完整许可见 `LICENSE`。
