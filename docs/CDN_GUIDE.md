# 外部图床与 CDN 托管指南（CDN Guide）

站点已通过 `tools/optimize-media.mjs` 完成全量 WebP 图片瘦身与 160kbps 音频压缩，并内置了统一媒体路由 [js/media-config.js](../js/media-config.js)。

默认情况下所有配置为空字符串 `''`，站点直接加载本地压缩资源，开箱即可离线或托管在 GitHub Pages / Vercel / Netlify 上运行。如果你希望进一步将大体积静态资源（`assets/works/`、`assets/gallery/`、`assets/audio/`）迁移至外部图床 / 对象存储以彻底减轻 Git 仓库体积并提升国内/全球访问速度，请按以下步骤操作。

---

## 第一步：生成待上传媒体包

在仓库根目录运行（需本机安装 Node.js 与 `ffmpeg`）：

```bash
node tools/optimize-media.mjs
```

执行后会在本地生成 `media-upload-pack/assets/`（已被 `.gitignore` 忽略，不会误提交进 Git），目录结构与仓库内的 `assets/` 一致：

```text
media-upload-pack/
└── assets/
    ├── audio/          # 12 首 128–160kbps MP3
    ├── covers/         # 48 张 320px WebP 封面
    ├── gallery/        # 98 张 1600px AVIF（灯箱高清原图）
    ├── gallery-thumb/  # 98 张 440px WebP（滚动条缩略图）
    ├── works/          # 63 张 ≤2048px WebP（作品灯箱高清图）
    ├── works-thumb/    # 63 张 480px WebP（瀑布流缩略图）
    ├── hero.jpeg       # 首页开屏原图（保留未压缩版本）
    ├── og-card.jpg     # 社交分享卡片（1200×630）
    └── ...
```

---

## 第二步：上传到图床 / 对象存储

### 方案 A：Cloudflare R2（强烈推荐：每月 10 GB 免费存储 + 零流量费）

1. 在 Cloudflare 控制台创建 R2 存储桶（例如 `devcl-media`），并绑定自定义公开域名（例如 `https://cdn.devcl.top`）。
2. **务必配置 CORS 规则**（见下方「CORS 关键配置」，否则 STUDIO 页音频实时频谱会因跨域策略静音！）。
3. 使用 `rclone` 整目录同步上传：
   ```bash
   rclone copy media-upload-pack/assets r2:devcl-media/assets --progress --transfers 8
   ```
   或者在 Cloudflare R2 控制台直接拖入 `assets` 文件夹。

### 方案 B：阿里云 OSS / 腾讯云 COS（国内直连加速）

- **阿里云 OSS**（`ossutil`）：
  ```bash
  ossutil cp -r media-upload-pack/assets/ oss://<你的Bucket名>/assets/ -u
  ```
- **腾讯云 COS**（`coscli`）：
  ```bash
  coscli sync media-upload-pack/assets/ cos://<你的Bucket名>/assets/
  ```
- 同样需要在存储桶的「安全管理 → 跨域访问 CORS 设置」中添加允许 `GET` / `HEAD` 的跨域规则。

---

## ⚠️ 关键配置：对象存储 CORS 规则

STUDIO 页面使用 Web Audio API（`AudioContext.createMediaElementSource`）渲染实时音频频谱；首页头像与 ARCHIVE 粒子 Logo 也依赖 Canvas 读取图像。当媒体资源托管在不同域名时，存储桶**必须**返回 `Access-Control-Allow-Origin`，示例规则（Cloudflare R2 JSON 格式）：

```json
[
  {
    "AllowedOrigins": [
      "https://devcl.top",
      "https://www.devcl.top",
      "https://yunshangnanchen.github.io",
      "http://localhost:8080",
      "*"
    ],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range", "Origin", "Accept"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 86400
  }
]
```

同时建议对 `assets/` 下的静态文件设置长缓存头：
`Cache-Control: public, max-age=31536000, immutable`

---

## 第三步：在 `js/media-config.js` 一键启用

打开 [js/media-config.js](../js/media-config.js)：

- **全站全部走图床 / CDN**：只需填入 `base`（末尾不带斜杠）：
  ```js
  var CONFIG = {
    base: 'https://cdn.example.com',
    ...
  };
  ```
- **仅重资产走图床（缩略图留在仓库内，保证首屏极快）**：保留 `base: ''`，仅填写重资产目录完整前缀：
  ```js
  var CONFIG = {
    base: '',
    works: 'https://cdn.example.com/assets/works',
    gallery: 'https://cdn.example.com/assets/gallery',
    audio: 'https://cdn.example.com/assets/audio'
  };
  ```

---

## 第四步（可选）：从 Git 仓库中移出已上云的重资产

确认线上访问正常后，如果你希望把 Git 仓库瘦身到 10 MB 以内，可只移除已上传到 CDN 的重目录（保留代码与 `works-thumb` / `gallery-thumb` / `covers` 缩略图）：

```bash
git rm -r assets/audio assets/works assets/gallery
```

并在 `.gitignore` 中追加对应目录，后续只维护图床与清单文件即可。
