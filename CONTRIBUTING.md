# 贡献指南（Contributing Guide）

欢迎参与 `nanchenjiajia-studio-site` 的维护与优化！为保持仓库轻量、提交历史清晰及全站「黑白极简漫画风」的视觉一致性，请遵循以下协作规范。

## 1. 标准 Fork & PR 工作流

1. 在 GitHub 上 **Fork** 主仓库 `yunshangnanchen/nanchenjiajia-studio-site` 到个人账号下。
2. 克隆个人 Fork 并关联上游仓库：
   ```bash
   git clone https://github.com/<你的用户名>/nanchenjiajia-studio-site.git
   cd nanchenjiajia-studio-site
   git remote add upstream https://github.com/yunshangnanchen/nanchenjiajia-studio-site.git
   ```
3. 每次开发前先同步上游 `main`，并从最新 `main` 切出语义化分支：
   ```bash
   git fetch upstream
   git checkout -b feat/<简短功能名> upstream/main
   ```
   - 分支前缀建议：`feat/`（功能与界面优化）、`fix/`（缺陷修复）、`perf/`（性能与体积优化）、`refactor/`（重构）、`docs/`（文档）。
4. 按逻辑拆分原子提交，推送到个人 Fork：
   ```bash
   git push -u origin feat/<简短功能名>
   ```
5. 在 GitHub 上向上游 `main` 发起 Pull Request，并按 `.github/pull_request_template.md` 填写变更摘要与验证结果。

## 2. 提交信息规范（Conventional Commits）

格式：`<type>(<scope>): <简短祈使句描述>`

- `feat`: 新功能或界面/交互增强（如 `feat(ui): upgrade works lightbox with title and swipe`）
- `fix`: 缺陷修复（如 `fix(gallery): preserve scroll offset on window resize`）
- `perf`: 资源压缩或运行时性能优化（如 `perf(assets): convert works and covers to WebP`）
- `refactor`: 代码结构整理（如 `refactor(studio): extract inline audio player to js/studio.js`）
- `docs`: 文档更新（如 `docs(cdn): add Cloudflare R2 and OSS hosting guide`）
- `chore`: 忽略规则、模板、脚本维护

## 3. 媒体资源规范（图片与音频）

- **禁止直接提交未经压缩的原始大图（> 500 KB）或 320kbps 超大音频**。
- 新增或更新图片/音频后，请运行媒体优化脚本（依赖本机 `node` 与 `ffmpeg`）：
  ```bash
  node tools/optimize-media.mjs
  ```
- 如需接入外部图床或对象存储（如 Cloudflare R2、阿里云 OSS、腾讯云 COS），请参见 [docs/CDN_GUIDE.md](docs/CDN_GUIDE.md) 并仅修改 `js/media-config.js`。

## 4. 本地预览与提交前检查

切勿仅靠双击 `file://` 检查（部分 Canvas / Web Audio / ES 行为在 HTTP 下才完整一致），请使用本地静态服务预览：

```bash
npx --yes serve .
# 或
python -m http.server 8080
```

提交前确认四个页面（`index.html`、`studio.html`、`github.html`、`archive.html`）在桌面端与移动端均无控制台报错、无 404 资源、视觉延续黑白极简漫画风格。
