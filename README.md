# Chenpi 的博客

线上地址：<https://jlqbanxian.github.io/ai_blog/>

一个纯 HTML + CSS + JavaScript 的个人博客：没有构建步骤，没有框架，不依赖任何 CDN。
文章用 Markdown 写，站点信息和文章索引都集中在 `js/config.js` 里，可以直接部署到 GitHub Pages 或 EdgeOne Pages。

## 功能

- **文章列表、文章详情、关于页面**
- 搜索（标题、摘要、分类、标签，以及后台索引好的正文），并且可以和标签、分类筛选叠加
- Markdown 渲染、代码语法高亮、图片懒加载、代码块一键复制
- **文章目录**：根据正文的二级、三级标题自动生成，滚动时高亮当前小节。手机上、以及条目超过 12 条的长文，目录默认折叠，点一下展开
- **上一篇 / 下一篇**：在文章底部按日期顺序跳转
- **主题切换**：跟随系统 / 浅色 / 深色三态循环，选择记在浏览器里
- 移动端适配：首页列表前可搜索和选分类，标签云放在列表下方，顶栏菜单也能搜索
- 无障碍：跳到正文链接、搜索/筛选结果播报、换页后焦点移到标题、符合对比度的文字颜色
- 草稿（不出现在列表里，但可以通过地址预览、且不会被搜索引擎收录）、404 页面、加载失败重试
- 返回列表时记住刚才的滚动位置
- 站点级分享卡片（Open Graph / Twitter Card）、`robots.txt`、`sitemap.xml`、静态 `404.html`
- 首页首屏介绍：一张照片、一句大标题、文章统计和一个主操作，文案在 `js/config.js` 的 `intro` 里改；手机上缩成小图，和作者名并排

## 目录结构

```
.
├── index.html            整站唯一的 HTML 文件：导航栏 + 页脚，中间内容由 JS 渲染
├── 404.html              GitHub Pages 找不到路径时显示的静态页面
├── about.md              「关于」页面的内容
├── robots.txt            搜索引擎抓取规则
├── sitemap.xml           站点地图（hash 路由下只列首页，原因见文件内注释）
├── css/
│   ├── style.css         设计变量（配色、字体、间距）、导航栏、首页、侧边栏、页脚
│   ├── article.css       文章正文的排版、代码块与复制按钮
│   └── responsive.css    不同屏幕尺寸的适配、打印样式
├── js/
│   ├── config.js         ★ 站点配置：站点信息 + 文章索引（日常只改这个）
│   ├── router.js         hash 路由（#/、#/article/xxx、#/about）
│   ├── renderer.js       各页面的渲染、目录、上下篇、全文搜索索引
│   └── app.js            启动入口、主题切换、搜索框、移动端菜单等交互
├── posts/                文章正文（Markdown）
│   └── images/           文章里用到的图片
├── pages/                文章的配套页面：独立的静态页面，不在路由里，例如上下文切换的单步切换模拟器
├── blogs/                部分文章的笔记原稿，只作存档，不参与站点渲染；线上显示的是 posts/ 里转换后的版本
├── assets/lib/           第三方库的本地副本：marked、highlight.js
├── .nojekyll             让 GitHub Pages 跳过 Jekyll 处理（不要删除）
└── .gitignore
```

## 本地预览

需要通过本地服务器打开，不能直接双击 `index.html` —— 浏览器不允许 `file://` 页面读取本地的 `.md` 文件。

在项目目录下执行（任选其一）：

```bash
# 已安装 Python
python -m http.server 8000

# 或者，已安装 Node.js
npx serve .
```

然后访问 <http://localhost:8000/>。修改任何文件后刷新浏览器即可看到效果。

## 写一篇新文章

1. 在 `posts/` 目录里新建一个 Markdown 文件，例如 `my-first-post.md`。
2. 打开 `js/config.js`，在 `posts` 数组里加一条记录：

```js
{
  slug: 'my-first-post',        // 对应 posts/my-first-post.md，也是文章地址 #/article/my-first-post
  title: '我的第一篇文章',
  date: '2026-12-01',
  category: '随笔',
  tags: ['开始'],
  excerpt: '显示在文章列表里的摘要，建议写一两句话。',
},
```

各字段的含义：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `slug` | 是 | 文件名（不含 `.md`）。建议只用小写字母、数字和 `-` |
| `title` | 是 | 标题 |
| `date` | 是 | 发布日期，格式 `YYYY-MM-DD`。列表按它从新到旧排列 |
| `category` | 否 | 分类。侧栏的「分类」会自动汇总 |
| `tags` | 否 | 标签数组。侧栏的「标签」会自动汇总 |
| `excerpt` | 否 | 列表里显示的摘要 |
| `published` | 否 | 写 `false` 表示草稿 |

几条约定：

- **正文从二级标题（`##`）开始写**，不要写一级标题 —— 标题由配置里的 `title` 生成。
- **正文里的 `##` 和 `###` 会自动生成文章目录**，并成为目录里可点击的条目；想取消某篇的目录，让它少于两个这样的小标题即可。
- **图片**放在 `posts/images/` 下，用相对于 Markdown 文件的路径引用：`![说明](images/photo.jpg)`。写成 `/images/photo.jpg` 这类站内根路径也可以，会自动补上 GitHub Pages 的仓库子目录。
- **单个换行就会换行显示**，不需要在行尾留两个空格（如果不想要这个效果，把 `js/app.js` 里的 `breaks: true` 改成 `false`）。
- **全文搜索**：首页空闲时会自动读取所有已发布文章的正文建立索引，不需要手动维护。搜索刚打开时可能先只匹配标题/摘要，索引就绪后结果会自动补齐。
- **草稿**（`published: false`）不会出现在列表、分类和标签里，但在地址栏输入 `#/article/文件名` 可以直接打开预览；草稿页面会带 `noindex`，不会被搜索引擎收录。注意静态托管没有权限控制，草稿文件本身是公开的，只是别人不知道地址。
- 文件请保存为 **UTF-8 编码**。

## 修改站点信息

都在 `js/config.js` 的顶部：

| 字段 | 说明 |
| --- | --- |
| `title` | 站点名称：导航栏、页脚、浏览器标签页 |
| `tagline` | 一句话标语，显示在站点名称下方和页脚。留空则不显示 |
| `description` | 站点描述，给搜索引擎看的 |
| `author` / `role` | 作者名、身份标签：显示在首页首屏和文章页 |
| `avatar` / `avatarAlt` | 照片的路径和文字描述：显示在首页首屏右侧和关于页标题旁。留空则首页首屏只显示文字 |
| `intro` | 首页首屏的大标题（`headline`）和说明（`detail`）。文章数、分类数和起始月份自动统计 |
| `bio` | 作者简介。`intro.headline` 留空时用它当首屏大标题 |
| `socials` | 社交链接数组，显示在首页首屏作者名的右边。不需要就留 `[]` |
| `footerText` | 页脚的版权说明，留空则使用默认文案 |

浏览器标签页上的图标（favicon）是 `index.html` 里 `<link rel="icon">` 的一张内嵌 SVG，想换的话把那一行改成自己的图标路径即可。

## 部署

两种方式都只需要把代码推送到 Git 仓库，不需要在本地构建。站点会自动适应部署地址：GitHub Pages 的 `/仓库名/` 子路径和根域名都直接可用，不需要改 `baseUrl`。

### GitHub Pages

线上站点就是按这个方式部署的，仓库为 `ai_blog`，分支为 `master`。

1. 在 GitHub 上创建仓库 `ai_blog`，把项目推送上去。
2. 打开仓库的 **Settings → Pages**，在 **Build and deployment** 里选择：
   - Source：`Deploy from a branch`
   - Branch：`master`，目录：`/ (root)`
3. 保存后等待一两分钟，访问 <https://jlqbanxian.github.io/ai_blog/>。

之后每次 `git push` 都会自动更新。如果仓库名叫 `你的用户名.github.io`，站点会直接部署在根路径上，同样不需要改任何配置。

`.nojekyll` 必须一起提交（仓库里已有这个文件），否则 GitHub Pages 会先跑一遍 Jekyll。`robots.txt` 和 `sitemap.xml` 里写死了 `https://jlqbanxian.github.io/ai_blog/`；以后换成自定义域名时记得同步修改这两处和 `index.html` 里的 canonical / Open Graph 地址。

### EdgeOne Pages

1. 登录腾讯云控制台，进入 EdgeOne Pages（官方文档现在的标题叫「EdgeOne Makers」）。
2. 新建项目，选择「导入 Git 仓库」，授权并选择存放博客的仓库（支持 GitHub、GitLab、Gitee 等）。
3. 填写构建配置：**根目录** `./`、**输出目录** `/`（都是默认值）、**构建命令**留空 —— 本项目没有构建步骤。如果界面要求必须填写，可以填一个空操作，例如 `echo ok`。
4. 选择加速区域，点击「开始部署」。之后每次 push 都会自动部署。

界面上的文字可能和这里略有出入，以官方文档为准：
[导入 Git 仓库](https://pages.edgeone.ai/zh/document/importing-a-git-repository) ·
[构建流程与设置指南](https://pages.edgeone.ai/zh/document/build-guide)

## 自定义样式

- **换配色、字体、圆角、间距**：改 `css/style.css` 顶部 `:root` 里的变量。深色模式的变量在紧随其后的 `:root[data-theme="dark"]` 里，两套主题互不影响。
- **文章正文的排版**：`css/article.css`。正文在深色主题下的变量在该文件顶部的 `:root[data-theme="dark"] .article-content` 里。
- **换首页的照片**：替换 `assets/images/avatar-512.jpg`（正方形，512×512）和 `avatar-256.jpg`（256×256，给手机和关于页用）。分享卡片 `share-card.jpg` 是 1200×630 的图，要一起换。
- **屏幕断点**（侧栏何时出现、导航何时折叠）：`css/responsive.css`。

主题的选择顺序是「跟随系统 / 浅色 / 深色」，由导航栏右侧的按钮循环切换。`index.html` 的 `<head>` 里有一小段脚本，会在样式表加载前根据 `localStorage` 里的 `chenpi-blog-theme` 和系统设置决定 `data-theme`，避免页面闪一下再变色。清掉这个键就会回到跟随系统。

汉字用系统自带的字体。拉丁字母和数字用放在 `assets/fonts/` 里的两个字体文件（Inter 和 JetBrains Mono，都只含拉丁字符，一共约 70 KB）。站点不向任何外部域名发请求，在任何网络环境下都能正常显示。

## 第三方库

`assets/lib/` 里是两个开源库的本地副本，站点不会向任何第三方域名发请求：

| 文件 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| `marked.umd.js` | marked 18.3.0 | MIT | 把 Markdown 渲染成 HTML |
| `highlight.min.js` | highlight.js 11.12.0 | BSD-3-Clause | 代码语法高亮 |
| `github-dark.min.css` | highlight.js 的 GitHub Dark 主题 | BSD-3-Clause | 代码块的配色 |

要升级时，从 [marked](https://github.com/markedjs/marked/releases)（取 `lib/marked.umd.js`）和 [highlight.js cdn-release](https://github.com/highlightjs/cdn-release/releases)（取 `build/highlight.min.js` 和 `build/styles/github-dark.min.css`）下载新版本，覆盖同名文件即可。

`assets/fonts/` 里是两个字体的拉丁字符子集，都是 SIL Open Font License 授权（许可全文在同目录）：

| 文件 | 来源 | 用途 |
| --- | --- | --- |
| `inter-latin-wght-normal.woff2` | Inter（可变字体，48 KB） | 界面和正文里的拉丁字母、数字 |
| `jetbrains-mono-latin-400-normal.woff2` | JetBrains Mono（21 KB） | 代码块、日期 |

汉字不在字体文件里，由访客系统自带的中文字体显示（Windows 上是微软雅黑，macOS 和 iOS 上是苹方）。不想要这两个文件的话，删掉它们和 `css/style.css` 开头的两段 `@font-face` 即可，会自动退回到系统字体。

## 常见问题

**文章打不开，提示「内容加载失败」**
如果是直接双击打开的 `index.html`，请改用本地服务器（见「本地预览」）。否则检查 `posts/` 下是否有和 `slug` 同名的 `.md` 文件。

**新文章没有出现在列表里**
检查 `js/config.js` 的 `posts` 数组里是否登记了这篇文章、`slug` 和文件名是否一致、是否写了 `published: false`。线上站点还需要等待部署完成，并强制刷新（`Ctrl + Shift + R`）清掉浏览器缓存。

**图片不显示**
图片路径是相对于 Markdown 文件写的。放在 `posts/images/` 下的图片要写成 `![说明](images/xxx.jpg)`。写成 `/images/xxx.jpg` 也会自动加上部署子目录。

**文章目录没有出现**
目录需要正文里至少有两个 `##` 或 `###` 标题。只有一个（或没有）时，目录会自动隐藏。

**搜索结果里没有正文命中的文章**
全文索引在首页空闲时后台建立，也可以直接开始输入关键词触发。等一两秒，结果会自动补齐；如果某篇文章文件读取失败，它仍然能按标题、摘要、标签被搜到。

**主题切换按钮在哪**
导航栏右侧，浅色 / 深色 / 跟随系统三态循环。选择会保存在浏览器的 `localStorage`（键名 `chenpi-blog-theme`），清除后恢复跟随系统。

**关于搜索引擎收录**
页面内容由浏览器渲染，不执行 JavaScript 的爬虫只能看到首页的静态信息。现在已补上站点级 Open Graph / Twitter Card、`robots.txt`、`sitemap.xml` 和静态 `404.html`，但 hash 路由下所有文章共用同一个 URL，单篇文章仍然无法被单独收录，分享链接也不会显示文章标题。个人博客一般问题不大；如果很在意 SEO，需要改成真实路径路由并在部署时预渲染（如 Hexo、Hugo），这会引入构建步骤。
