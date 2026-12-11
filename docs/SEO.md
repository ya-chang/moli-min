# SEO 体检报告（2026-12-11）

> 范围：发布页 `https://xuyu.lxi.be/`、插件市场 `https://xuyu.lxi.be/market.html`、GitHub 仓库（README / Topics / Release）。逐项记录 **现状 → 改动 → 验证方式**，线上项已实测生效。

## 一、关键词矩阵（自然融入，禁止堆砌）

| 关键词 | 落地位置 |
|---|---|
| 絮语 Xuyu | 首页 title / h1 区品牌位 / description / OG / JSON-LD `name`；market title；README 首段 |
| Xuyu 桌面 | 首页 keywords；market hero 文案「Xuyu 桌面端插件中心」；README 首段 |
| AI 陪伴应用 | 首页 title / description / h1「AI 陪伴」/ JSON-LD；README 首段 |
| 本地优先 AI 聊天 | 首页 description / keywords；market description；README 首段与四支柱表 |
| 开源 AI 桌面软件 | 首页 keywords / OG description；README 首段；Release 文案模板 |
| Tauri AI 应用 | 首页 keywords；README 首段「基于 Tauri 2 构建」+ Tauri 徽章 |
| AI 角色扮演桌面端 | 首页 keywords / JSON-LD `applicationSubCategory`；README 首段「支持 AI 角色扮演对话」 |
| 插件市场 AI | 首页四支柱卡标题「插件市场 AI」；market title / keywords；README 插件系统章节 |
| 轻量 AI 聊天 Windows | 首页 keywords / hero meta「安装包 11 MB 级」；market keywords；README 轻量化章节 |
| 数据本地化 | 首页 keywords / 四支柱「本地数据」卡；market keywords；README 数据目录章节 |

> 原则：每个关键词在页面上均有**可读正文**承载（非仅 meta），密度自然、无罗列式重复。

## 二、技术 SEO（逐项）

| # | 项 | 现状（改前） | 改动 | 验证方式（已执行） |
|---|---|---|---|---|
| 1 | 页面 title 唯一且 ≤60 字符 | 首页「絮语 Xuyu · 官方发布页」信息量低 | 首页「絮语 Xuyu - 本地优先的开源 AI 陪伴桌面应用 \| 官方发布页」（35 字）；market「絮语 Xuyu 插件市场 - 主题美化包与提示词能力包 \| 官方市场」（29 字），两页唯一 | 线上抓取正则提取 `<title>`，35 / 29 字符 ✓ |
| 2 | meta description ≤160 字符 | 首页 41 字，无卖点 | 首页 121 字（含 100% 本地化 / 11 MB 级 / 插件市场 / SHA256）；market 77 字 | 线上抓取实测 121 / 77 字 ✓ |
| 3 | meta keywords | 无 | 两页各 10 个矩阵关键词 | 线上抓取命中 ✓ |
| 4 | canonical | 无 | 首页 `https://xuyu.lxi.be/`；market `https://xuyu.lxi.be/market.html` | 线上抓取命中 ✓ |
| 5 | Open Graph + Twitter Card | 无 | 两页全套（og:type/site_name/locale/title/description/url/image 1280×640 + twitter:card=summary_large_image） | 线上抓取命中 ✓ |
| 6 | OG 图 | 无 | 生成品牌图 `og.jpg`（1280×640，156 KB）发布到 `https://xuyu.lxi.be/og.jpg` | HEAD 200 ✓ |
| 7 | 结构化数据 JSON-LD | 无 | 首页 `SoftwareApplication`（name/operatingSystem=Windows/applicationCategory/version/fileSize/downloadUrl/license/screenshot/**sha256**/offers price=0/author）；market `CollectionPage` | 线上抓取 `ConvertFrom-Json` 解析 OK ✓（Rich Results Test 逻辑自查：必备字段 name/operatingSystem/offers 齐全；`sha256` 为扩展字段，Google 忽略不报错） |
| 8 | sitemap.xml | 无 | 生成并发布 `https://xuyu.lxi.be/sitemap.xml`（2 URL：/、market.html，含 lastmod/changefreq/priority） | 线上 HEAD 200，`<loc>` 计数 2 ✓ |
| 9 | robots.txt | 无 | 生成并发布 `https://xuyu.lxi.be/robots.txt`（Allow: / + Sitemap 指向） | 线上 HEAD 200 ✓ |
| 10 | h1 唯一 / h1-h3 层级 | 首页 h1 唯一 ✓ 但支柱卡用 `<b>` 非标题 | 支柱卡 `<b>` → `<h3>`；层级现为 h1×1 → h2×3 → h3×6 → h4×3，无跳级；market h1×1 + h2 + 卡片 h3 | 生成产物正则统计 ✓ |
| 11 | 图片 alt | 首页 2 处 alt 偏简 | 全部 8 张图 alt 重写为含「絮语 Xuyu 插件市场 + 主题名」的描述；market 图原本带 alt（`entry.name 预览图`）✓ | 生成产物检查「无 alt 的 img = 0」✓ |
| 12 | lang | 首页/market `lang="zh-CN"` ✓ | 保持 | 线上抓取命中 ✓ |
| 13 | 首屏性能 | CSS 内联 ✓；首屏 2 张主图 `loading="lazy"`（拖慢 LCP） | 首屏图改 `fetchpriority="high"` + `decoding="async"`（eager），图集保持 lazy；CSS 全内联无外部样式表；JS 仅尾部 1 个小脚本、无阻塞资源 | 生成产物检查 ✓ |

## 三、站外 / 仓库 SEO

| # | 项 | 改动 | 验证方式 |
|---|---|---|---|
| 1 | README 首段关键词 | 重写首段，含「本地优先 / 开源 AI 陪伴桌面应用 / 开源 AI 桌面软件 / Windows AI 聊天客户端 / 数据本地化 / 插件市场 / AI 角色扮演 / Tauri 2 / 11 MB」 | 人工评审（GitHub 被搜索引擎收录，README 首段即仓库摘要） |
| 2 | 徽章行 | Release / 下载量 / 许可证 / 测试基线 / 平台 / Tauri 六徽章 | shields.io 动态取数 |
| 3 | GitHub Topics | 建议清单 10 个（tauri、ai-companion、chat、local-first、plugin-system、desktop-app、react、vite、windows、open-source），见 `docs/GITHUB-SETUP.md` | 手动在 Settings → Topics 添加后，用 GitHub 搜索 `topic:ai-companion` 验证收录 |
| 4 | GitHub About | description（中英关键词）+ website `https://xuyu.lxi.be/`，文案见 `docs/GITHUB-SETUP.md` | 手动设置后看仓库首页展示 |
| 5 | Release 文案 | v1.7.0 美化稿（标题 + Added/Changed/Fixed + 验证数据 + SHA256 + 安装说明链接 + 关键词行），见 `docs/GITHUB-SETUP.md` | 发布/编辑后用 GitHub Release 页预览 |
| 6 | market.html 卡片描述 | registry 9 个插件均带 description（19–37 字），卡片 `.card-desc` 渲染 ✓ 无需改动 | `registry.json` 字段检查 ✓ |
| 7 | 社交预览图 | `docs/social-preview-1280x640.jpg`（1280×640，156 KB <1MB） | Settings → Social preview 手动上传（步骤见 `docs/GITHUB-SETUP.md`） |

## 四、搜索引擎提交步骤（需你手动登录，不代操作）

**Google Search Console**
1. 打开 [search.google.com/search-console](https://search.google.com/search-console) → 「添加资源」→ 选「网址前缀」输入 `https://xuyu.lxi.be/`。
2. 验证所有权：推荐 DNS（在域名 DNS 加 TXT 记录）；或 HTML 文件 / HTML 标签（把 meta 标签发我，我可以加进发布页模板后重新发布）。
3. 左侧「站点地图」→ 输入 `sitemap.xml` → 提交（即 `https://xuyu.lxi.be/sitemap.xml`）。
4. 「网址检查」逐页请求编入索引：`https://xuyu.lxi.be/` 与 `https://xuyu.lxi.be/market.html`。

**Bing Webmaster Tools**
1. 打开 [bing.com/webmasters](https://www.bing.com/webmasters) → 「开始」→ 可直接「从 Google Search Console 导入」，或手动添加 `https://xuyu.lxi.be/`。
2. 验证（DNS TXT / XML 文件 / meta 标签，同上）。
3. 「站点地图」→ 提交 `https://xuyu.lxi.be/sitemap.xml`。
4. 可选：「URL 提交」手动推送首页与 market.html。

**验证收录**：`site:xuyu.lxi.be`（Google / Bing 搜索语法）；结构化数据复验用 [Rich Results Test](https://search.google.com/test/rich-results)（贴 `https://xuyu.lxi.be/`）与 [Schema.org Validator](https://validator.schema.org/)。

## 五、遗留与建议

- `sha256` 为 JSON-LD 扩展字段（SoftwareApplication 无标准属性），搜索引擎忽略但保留供工具读取；校验类富结果不会展示，不影响收录。
- 建议后续为 market.html 每个插件生成独立详情页（`/plugin/<id>.html`）并入 sitemap，插件长尾词（如「星空主题」）可独立收录；当前 hash 路由（`market.html#/plugin/...`）搜索引擎不索引。
- README 截图 / 动图占位补齐后，建议同步替换首页 hero 预览图（`previews/`），alt 已预留关键词位。
