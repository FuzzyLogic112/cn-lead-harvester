# 网页信息整理与 AI 笔记侧边栏 · v2.2.0

Chrome / Edge Manifest V3 扩展。整理当前网页公开信息，导出 CSV，可选 AI 摘要与飞书推送。

- 项目主页 https://github.com/FuzzyLogic112/cn-lead-harvester
- 支持与反馈 https://github.com/FuzzyLogic112/cn-lead-harvester/issues
- 隐私政策 https://fuzzylogic112.github.io/cn-lead-harvester/privacy-policy.html
- 上传包 https://github.com/FuzzyLogic112/cn-lead-harvester/releases/download/v2.2.0/cn-lead-harvester-store.zip

## 本地使用

下载并解压 Release 附件，在 chrome://extensions 或 edge://extensions 打开开发者模式，选择「加载已解压的扩展程序」，指向含 manifest.json 的目录。使用源码时选择仓库内的 cn-lead-harvester/。

首次使用请阅读数据发送说明。启用 AI 或飞书会向配置的服务发送相关数据。请勿在公开 Issue 中粘贴密钥、Webhook 或个人信息。

## 维护

- [功能与使用说明](cn-lead-harvester/README.md)
- [双店上架资料](cn-lead-harvester-store-kit/STORE_LISTING.md)
- 用 Python 3 在仓库根目录运行 `python cn-lead-harvester-store-kit/build-store-zip.py`，生成并校验根目录的上传包。新增运行文件时同步更新脚本清单。
- Pages 从 main 的 docs/ 发布。修改隐私页时同步更新 store-kit 副本。

运行源码还原自 v2.2.0 商店包，未附原开发测试工程。打包脚本按原包文件清单补建。

## 许可与致谢

基于 [b2b-lead-scraper](https://github.com/jeremymartinezq/B2B-Lead-Scraper) 改造，保留 [MIT License](LICENSE) 和 Copyright (c) 2024 B2B Lead Scraper。

## 商店截图与图标
[Edge 模拟数据截图（1280×800）](cn-lead-harvester-store-kit/screenshots/) 依次展示线索列表、模拟 AI 结果和授权说明。截图不进入上传包。

图标使用 Bootstrap Icons 1.13.2 的 journal-text，见 [MIT 许可](cn-lead-harvester/LICENSE-BOOTSTRAP-ICONS.txt)。v2.2.0 修订版上传包 SHA-256 为 `52343e9a4627d584dc4fcd95f3435d82babee14cce7b60674ff35d1c61b50d33`。
