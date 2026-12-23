# exam_set/shell —— 手机题库壳（PWA）

**一次部署的「题库书架」**：装到手机主屏幕一次，之后每套题仍由桌面端 `build.py` 生成**单文件 HTML**（桌面端完全不用改），把 `.html` 传到手机、在这个壳里导入，就离线存在手机上刷题。

- 一个主屏幕图标 = 整个题库书架；加科目 / 更新题包只需传一个 HTML 文件进手机，不用重新部署。
- 题包**原样**存入浏览器 Cache Storage，由 Service Worker 在 `sets/<id>.html` 返回，和桌面产物逐字节相同；打开时只在最前面注入一条「← 题库」返回栏（不写回缓存）。
- 进度仍用题包自己的 `localStorage[storageKey]`（和桌面版同一格式），壳首页会按 `storageKey` 读出每套题的已掌握 / 未掌握 / 未做。
- 重复导入同一题包（`storageKey` 相同）→ 原地更新、保留进度；移除题包 → 删除缓存文件、**保留进度**，重新导入同一题包可继续。
- 所有样式与脚本内联，图标本地生成，无外链、无后端。

## 文件清单

| 文件 | 作用 |
| ---- | ---- |
| `index.html` | 壳页面：题库书架（首页统计环 / 题包卡片 / 导入拖拽 / 安装到主屏幕 / 两段确认移除） |
| `sw.js` | Service Worker：`exam-shell-shell-<版本>` 缓存壳自身；`exam-sets-v1` 缓存导入的题包；返回题包时注入「← 题库」栏 |
| `manifest.webmanifest` | PWA 清单：`display: standalone`、`start_url: ./`、图标（含 maskable） |
| `icons/` | `icon-192.png`、`icon-512.png`、`icon-maskable-512.png`、`apple-touch-icon.png`（由 `exam_set/make_shell_icons.py` 生成） |

相关工具：`exam_set/shell_smoke_test.py`（通用冒烟测试）、`exam_set/make_shell_icons.py`（重画图标）。

## 本机预览（开发用）

`localhost` 属于安全上下文，可以注册 Service Worker：

```bash
python -m http.server 8000 --directory exam_set/shell
# 电脑浏览器打开 http://localhost:8000/
```

## 一次性部署（HTTPS）

**当前已部署地址**：<https://hjr20060905.github.io/exam-shell/> （公开仓库 <https://github.com/hjr20060905/exam-shell>，只含本目录壳文件，2026-12-23 部署）。已用 `python exam_set/shell_smoke_test.py --base-url https://hjr20060905.github.io/exam-shell/` 在真实 HTTPS 地址上跑通 44/44 项检查（含 Service Worker、断网可用）。

需要 HTTPS 静态托管（Service Worker 的硬性要求）。壳是纯静态目录，**把 `exam_set/shell/` 里的全部文件放到站点根目录或任意子路径都可以**（所有路径都是相对的）。

- **GitHub Pages（最顺手）**：新建一个**只放壳文件**的公开仓库（例如 `exam-shell`），把 `exam_set/shell/` 里的内容推到仓库根，仓库 Settings → Pages → Source 选 `main / (root)`。地址形如 `https://<用户名>.github.io/exam-shell/`。⚠️ 不要公开整个 Obsidian 库，里面是私人笔记。
- **Cloudflare Pages / 腾讯 EdgeOne Pages**：控制台选「直接上传 / Direct Upload」，上传 `exam_set/shell/` 文件夹即可，不需要公开仓库。
- **自己的 HTTPS 服务器**：把 `exam_set/shell/` 整个目录传上去。

国内手机访问 `github.io` 的稳定性需要实测；不行就换国内可达的静态托管，壳本身不用改。

## 手机端使用

1. 用手机浏览器打开部署地址（Android Chrome / iPhone Safari）。
2. 装到主屏幕：
   - Android Chrome：地址栏旁菜单「安装应用」（或页面里的「安装到主屏幕」按钮）。
   - iPhone Safari：底部「分享」→「添加到主屏幕」。
3. 电脑上照旧 `python exam_set/build.py --config ...` 生成单文件 HTML → 传到手机（微信文件 / 数据线 / 网盘 / AirDrop）。
   - iPhone：先把微信里的 `.html` 用「其他应用打开」存到「文件」App（或 iCloud Drive）。
4. 打开主屏幕上的「自检题库」→「选择题包文件（.html）」→ 选中题包；以后断网也能刷。
5. 更新题包：同样再导入一次（同一 `storageKey` 会原地替换，进度保留）。

## 更新壳与缓存说明

- 壳的静态文件走 `exam-shell-shell-<SHELL_VERSION>` 缓存（cache-first）；**改动 `index.html` / `sw.js` / 图标后，把 `sw.js` 里的 `SHELL_VERSION` 加一**（`v1` → `v2`）。新 SW 安装后 `skipWaiting` + `clients.claim`，旧壳缓存自动清理，页面会自动刷新一次；已导入的题包缓存 `exam-sets-v1` **不受影响**。
- 题包文件由 `sets/<id>.html` 返回；`id` 由题包的 `storageKey` 决定（`slug + FNV-1a 哈希`），所以同一套题重新构建后 `id` 不变，更新自然覆盖。
- 数据都在本机浏览器：题包原文在 Cache Storage，题包列表在 `localStorage['exam-shell-sets-v1']`，学习进度在各题包自己的 `localStorage[storageKey]`。卸载 PWA / 清除站点数据会清掉它们（移除题包不会清进度）。
- 壳加载后会调用 `navigator.storage.persist()` 请求持久化存储；iOS 添加到主屏幕的 Web App 有独立存储，不受 Safari 标签页 7 天清理影响，但系统存储极紧张时仍可能回收数据，重要进度建议定期截图或以后加导出功能。

## 验证

```bash
# 通用冒烟测试（Android 视口 390×844，真实 Service Worker）：
python exam_set/shell_smoke_test.py --shots "C:/临时目录/shots"

# 直接测已部署的 HTTPS 地址（不再本地起服务）：
python exam_set/shell_smoke_test.py --base-url https://hjr20060905.github.io/exam-shell/
```

覆盖：manifest/图标、空首页、导入 Java 题包（标题/题型统计/元数据/缓存）、打开题包（返回栏 / 数据完整）、答一题后返回看进度、**断网刷新与断网打开题包**、重新导入更新（进度保留）、无效文件报错、两段确认移除（进度保留）、重新导入恢复进度、无 console 报错、无外部请求。换别的题包用 `--set-html` 指定。

## 已知边界

- 需要 HTTPS（或 localhost）；用 `http://192.168.x.x` 这类局域网地址打开时无法注册 Service Worker，页面会显示黄色提示条。
- 题包必须是本套件 `build.py` 生成、带 `var CONFIG = ` / `var QUESTIONS = ` / `window.__SELFCHECK__` 的单文件 HTML；缺 `storageKey` 的题包会被拒绝（无法区分进度）。
- 一次导入上限 20 MB（正常单文件题包约几百 KB）。
- `sw.js` 依赖浏览器缓存 API 与 `Response` 构造；iOS Safari 11.3+ / Android Chrome 均可。
