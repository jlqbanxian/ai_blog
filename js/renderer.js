/**
 * 页面渲染：首页（文章列表）、文章页、关于页、404。
 *
 * 写入 HTML 的动态文本一律经过 escapeHtml()，链接一律经过 safeUrl()，
 * 所以配置里出现引号、尖括号或者 javascript: 链接都不会破坏页面。
 */
const Blog = (() => {
  const app = document.getElementById('app');
  const markdownCache = new Map(); // 文件地址 → Promise<正文>
  let viewToken = 0; // 每次渲染自增。异步结果只允许写回「最新一次」渲染，避免旧请求覆盖新页面

  /* ------------------------------ 工具函数 ------------------------------ */

  function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, (ch) => entities[ch]);
  }

  /** 只放行相对地址和 http(s) / mailto 链接，其余（如 javascript:）一律替换成 # */
  function safeUrl(url) {
    const value = String(url || '').trim();
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
    return !hasScheme || /^(?:https?:|mailto:)/i.test(value) ? value : '#';
  }

  /** 站点根地址。留空时自动识别，GitHub Pages 的 /仓库名/ 子路径也能正确处理 */
  function baseUrl() {
    const configured = String(SITE_CONFIG.baseUrl || '').trim();
    if (configured) return configured.endsWith('/') ? configured : `${configured}/`;
    // 地址是 /repo/index.html 或 /repo/ 时得到 /repo/，根域名下得到 /
    return window.location.pathname.replace(/[^/]*$/, '');
  }

  /** 把相对路径拼成完整的站内资源地址 */
  function assetUrl(path) {
    return baseUrl() + String(path || '').replace(/^\/+/, '');
  }

  function tagsOf(post) {
    return Array.isArray(post.tags) ? post.tags.map(String) : [];
  }

  /** 已发布的文章，按日期从新到旧。published: false 的是草稿，不返回 */
  function getPublishedPosts() {
    return SITE_CONFIG.posts
      .filter((post) => post && post.slug && post.published !== false)
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function findPost(slug) {
    return SITE_CONFIG.posts.find((post) => post && post.slug === slug);
  }

  /** 把文章的某个字段（分类或标签）汇总成 [名称, 篇数] 列表，篇数多的在前 */
  function countBy(posts, pick) {
    const counts = new Map();
    posts.forEach((post) => pick(post).forEach((name) => counts.set(name, (counts.get(name) || 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  }

  function normalizeFilters(query) {
    return {
      q: String(query.q || '').trim(),
      tag: String(query.tag || ''),
      category: String(query.category || ''),
    };
  }

  /** 首页地址：#/?q=关键词&tag=标签&category=分类，为空的筛选条件不会出现在地址里 */
  function homeUrl(filters = {}) {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.tag) params.set('tag', filters.tag);
    if (filters.q) params.set('q', filters.q);
    const text = params.toString();
    return `#/${text ? `?${text}` : ''}`;
  }

  /** 首页链接的 href。& 在 HTML 属性里要写成 &amp; */
  function homeHref(filters) {
    return escapeHtml(homeUrl(filters));
  }

  function filterPosts(posts, filters) {
    const keyword = filters.q.toLowerCase();
    return posts.filter((post) => {
      if (filters.category && post.category !== filters.category) return false;
      if (filters.tag && !tagsOf(post).includes(filters.tag)) return false;
      if (keyword) {
        const text = [post.title, post.excerpt, post.category, ...tagsOf(post)].join('\n').toLowerCase();
        if (!text.includes(keyword)) return false;
      }
      return true;
    });
  }

  /** 去掉文件开头的 BOM（记事本保存 UTF-8 文件时可能写入），否则第一个标题会被当成正文 */
  function stripBom(text) {
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  /** 阅读时间：中文按每分钟 400 字、英文按每分钟 200 词估算，代码块不计入 */
  function estimateReadingTime(markdown) {
    const text = markdown.replace(/```[\s\S]*?```/g, ' ');
    const ideographs = /\p{Script=Han}/gu; // 汉字
    const cjkCharacters = (text.match(ideographs) || []).length;
    const words = (text.replace(ideographs, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    return Math.max(1, Math.round(cjkCharacters / 400 + words / 200));
  }

  function renderMarkdown(markdown) {
    if (!window.marked || typeof window.marked.parse !== 'function') {
      throw new Error('Markdown 渲染库没有加载（assets/lib/marked.umd.js）');
    }
    return window.marked.parse(markdown);
  }

  /** 读取 Markdown 文件。结果会缓存，来回翻页时不重复请求 */
  function loadMarkdown(path) {
    const url = assetUrl(path);
    if (!markdownCache.has(url)) {
      const request = fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
          return response.text();
        })
        .then((text) => stripBom(text).replace(/\r\n?/g, '\n')) // 去掉记事本可能写入的 BOM，统一换行符
        .catch((error) => {
          markdownCache.delete(url); // 失败的不缓存，点「重试」时才会重新请求
          throw error;
        });
      markdownCache.set(url, request);
    }
    return markdownCache.get(url);
  }

  /**
   * 正文渲染成 HTML 之后的收尾工作：
   *   - 站外链接在新标签页打开
   *   - 相对路径的图片按「Markdown 文件所在目录」解析，并开启懒加载
   *   - 代码高亮（highlight.js 是可选的，没加载时代码块照常显示，只是没有颜色）
   */
  function enhanceContent(root, baseDir) {
    const content = root.querySelector('.article-content');
    if (!content) return;

    content.querySelectorAll('a[href]').forEach((link) => {
      let target;
      try {
        target = new URL(link.getAttribute('href'), window.location.href);
      } catch (error) {
        return;
      }
      if ((target.protocol === 'http:' || target.protocol === 'https:') && target.host !== window.location.host) {
        link.target = '_blank';
        link.rel = 'noopener';
      }
    });

    content.querySelectorAll('img[src]').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (baseDir && src && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(src)) {
        img.setAttribute('src', assetUrl(`${baseDir}/${src}`));
      }
      img.loading = 'lazy';
    });

    if (window.hljs && typeof window.hljs.highlightElement === 'function') {
      content.querySelectorAll('pre code').forEach((block) => window.hljs.highlightElement(block));
    }
  }

  /* -------------------------------- 模板片段 ------------------------------ */

  function breadcrumbTpl(post, currentLabel) {
    return `
      <nav class="article-breadcrumb" aria-label="面包屑">
        <a href="#/" class="back-link"><span aria-hidden="true">&larr;</span> 返回首页</a>
        <div class="breadcrumb-path">
          <a href="#/">首页</a>
          ${post && post.category ? `<span class="breadcrumb-sep" aria-hidden="true">/</span><a href="${homeHref({ category: post.category })}">${escapeHtml(post.category)}</a>` : ''}
          <span class="breadcrumb-sep" aria-hidden="true">/</span>
          <span class="breadcrumb-current">${escapeHtml(currentLabel)}</span>
        </div>
      </nav>`;
  }

  /** 标签胶囊。点击后按这个标签筛选，其余筛选条件（搜索词、分类）保持不变 */
  function chipTpl(tag, filters) {
    const active = filters.tag === tag;
    return `<a class="tag${active ? ' is-active' : ''}" href="${homeHref({ ...filters, tag })}">#${escapeHtml(tag)}</a>`;
  }

  function shellTpl(inner) {
    return `<div class="container container--narrow"><article class="article-detail">${inner}</article></div>`;
  }

  function loadingTpl() {
    return '<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span class="sr-only">加载中…</span></div>';
  }

  function loadErrorTpl(error, path, action, slug) {
    const hint = window.location.protocol === 'file:'
      ? '你是直接双击打开的 index.html 吧？浏览器不允许 file:// 页面读取本地文件。请在项目目录里运行 <code>python -m http.server 8000</code>，然后访问 <code>http://localhost:8000/</code>。'
      : `请确认文件 <code>${escapeHtml(path)}</code> 存在，然后重试。`;
    return `
      <div class="state-block">
        <p class="state-code" aria-hidden="true">:(</p>
        <h1 class="state-title">内容加载失败</h1>
        <p class="state-desc">${escapeHtml(error && error.message ? error.message : '未知错误')}<br>${hint}</p>
        <div class="state-actions">
          <button type="button" class="btn-primary" data-action="${action}" data-slug="${escapeHtml(slug || '')}">重试</button>
          <a href="#/" class="back-link"><span aria-hidden="true">&larr;</span> 返回首页</a>
        </div>
      </div>`;
  }

  /* --------------------------------- 首页 ------------------------------- */

  function renderHome(query) {
    const filters = normalizeFilters(query);
    const published = getPublishedPosts();
    const posts = filterPosts(published, filters);
    const hasFilter = Boolean(filters.q || filters.tag || filters.category);

    app.innerHTML = `
      <div class="container">
        <div class="home-layout">
          <section class="home-main">
            ${hasFilter ? filterBarTpl(filters) : ''}
            <div class="section-heading">
              <h1 class="section-heading-title"><span class="section-heading-bar" aria-hidden="true"></span>${escapeHtml(listTitle(filters))} <span class="section-heading-count">(${posts.length})</span></h1>
            </div>
            ${posts.length ? `<div class="card-list">${posts.map((post) => cardTpl(post, filters)).join('')}</div>` : emptyTpl()}
          </section>
          ${sidebarTpl(published, filters)}
        </div>
      </div>`;

    document.title = SITE_CONFIG.title;
  }

  function listTitle(filters) {
    const parts = [];
    if (filters.category) parts.push(`分类：${filters.category}`);
    if (filters.tag) parts.push(`标签：#${filters.tag}`);
    if (filters.q) parts.push(`搜索：“${filters.q}”`);
    return parts.length ? parts.join(' · ') : '最新文章';
  }

  function filterBarTpl(filters) {
    const badges = [];
    if (filters.category) badges.push(`分类：${filters.category}`);
    if (filters.tag) badges.push(`#${filters.tag}`);
    if (filters.q) badges.push(`“${filters.q}”`);
    return `
      <div class="filter-bar">
        <div class="filter-bar-current">
          <span class="filter-bar-label">当前筛选：</span>
          <span class="filter-bar-badges">${badges.map((text) => `<span class="filter-bar-badge">${escapeHtml(text)}</span>`).join('')}</span>
        </div>
        <a href="#/" class="filter-bar-clear">重置</a>
      </div>`;
  }

  function cardTpl(post, filters) {
    const url = `#/article/${encodeURIComponent(post.slug)}`;
    const title = escapeHtml(post.title || post.slug);
    return `
      <article class="card">
        <div class="card-meta">
          ${post.category ? `<a class="card-category" href="${homeHref({ ...filters, category: post.category })}">${escapeHtml(post.category)}</a>` : ''}
          ${post.date ? `<time class="card-date" datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>` : ''}
        </div>
        <h2 class="card-title"><a class="card-link" href="${url}">${title}</a></h2>
        ${post.excerpt ? `<p class="card-excerpt">${escapeHtml(post.excerpt)}</p>` : ''}
        <div class="card-bottom">
          <div class="card-tags">${tagsOf(post).slice(0, 4).map((tag) => chipTpl(tag, filters)).join('')}</div>
          <span class="card-read-more" aria-hidden="true">阅读全文 <span class="card-read-more-arrow">&rarr;</span></span>
        </div>
      </article>`;
  }

  function emptyTpl() {
    return `
      <div class="empty-state">
        <p class="empty-state-title">没有找到匹配的文章</p>
        <p class="empty-state-desc">换个关键词或标签试试，也可以清除筛选条件看全部文章。</p>
        <a href="#/" class="back-link">清除筛选条件</a>
      </div>`;
  }

  function sidebarTpl(posts, filters) {
    const categories = countBy(posts, (post) => (post.category ? [post.category] : []));
    const tags = countBy(posts, tagsOf);
    const socials = Array.isArray(SITE_CONFIG.socials) ? SITE_CONFIG.socials.filter((item) => item && item.name && item.url) : [];

    const avatar = SITE_CONFIG.avatar
      ? `<span class="author-avatar"><img src="${escapeHtml(assetUrl(SITE_CONFIG.avatar))}" alt="${escapeHtml(SITE_CONFIG.author)}" width="64" height="64"></span>`
      : `<span class="author-avatar" aria-hidden="true">${escapeHtml(Array.from(String(SITE_CONFIG.author || '?'))[0])}</span>`;

    return `
      <aside class="sidebar">
        <div class="sidebar-card author-card">
          ${avatar}
          <p class="author-name">${escapeHtml(SITE_CONFIG.author)}</p>
          ${SITE_CONFIG.role ? `<span class="author-role">${escapeHtml(SITE_CONFIG.role)}</span>` : ''}
          ${SITE_CONFIG.bio ? `<p class="author-bio">${escapeHtml(SITE_CONFIG.bio)}</p>` : ''}
          <div class="author-stats">
            <div class="author-stat"><span class="author-stat-label">文章</span><span class="author-stat-value">${posts.length}</span></div>
            <div class="author-stat"><span class="author-stat-label">分类</span><span class="author-stat-value">${categories.length}</span></div>
            <div class="author-stat"><span class="author-stat-label">标签</span><span class="author-stat-value">${tags.length}</span></div>
          </div>
          ${socials.length ? `<div class="author-socials">${socials.map((item) => {
            const href = safeUrl(item.url);
            const external = /^https?:/i.test(href);
            return `<a class="social-btn" href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(item.name)}</a>`;
          }).join('')}</div>` : ''}
        </div>

        ${categories.length ? `
          <div class="sidebar-card">
            <h2 class="sidebar-card-title"><span class="sidebar-card-bar amber" aria-hidden="true"></span>分类</h2>
            <ul class="category-list">
              ${categories.map(([name, count]) => `
                <li>
                  <a class="category-item${filters.category === name ? ' is-active' : ''}" href="${homeHref({ ...filters, category: name })}">
                    <span class="category-name">${escapeHtml(name)}</span>
                    <span class="category-count">${count}</span>
                  </a>
                </li>`).join('')}
            </ul>
          </div>` : ''}

        ${tags.length ? `
          <div class="sidebar-card">
            <h2 class="sidebar-card-title"><span class="sidebar-card-bar indigo" aria-hidden="true"></span>标签</h2>
            <div class="tag-cloud">${tags.map(([tag]) => chipTpl(tag, filters)).join('')}</div>
          </div>` : ''}
      </aside>`;
  }

  /* -------------------------------- 文章页 ------------------------------- */

  function renderArticle(slug) {
    const token = ++viewToken;
    const post = findPost(slug);
    if (!post) return render404();

    document.title = `${post.title || post.slug} - ${SITE_CONFIG.title}`;
    app.innerHTML = shellTpl(loadingTpl());

    const file = `${SITE_CONFIG.postsDir}/${post.slug}.md`;
    loadMarkdown(file)
      .then((markdown) => {
        if (token !== viewToken) return; // 用户已经去了别的页面
        app.innerHTML = shellTpl(articleTpl(post, markdown));
        enhanceContent(app, SITE_CONFIG.postsDir);
        Router.settleScroll();
      })
      .catch((error) => {
        console.error(`[blog] 文章加载失败：${file}`, error);
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(loadErrorTpl(error, file, 'retry-article', post.slug));
        Router.settleScroll();
      });
  }

  function articleTpl(post, markdown) {
    const tags = tagsOf(post);
    return `
      ${breadcrumbTpl(post, post.title || post.slug)}
      <h1 class="article-title">${escapeHtml(post.title || post.slug)}</h1>
      <div class="article-meta">
        <span class="article-meta-item">${escapeHtml(SITE_CONFIG.author)}</span>
        ${post.date ? `<span class="meta-separator" aria-hidden="true">|</span><time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>` : ''}
        <span class="meta-separator" aria-hidden="true">|</span>
        <span class="article-meta-item">约 ${estimateReadingTime(markdown)} 分钟读完</span>
      </div>
      ${post.published === false ? '<p class="draft-notice">这是一篇草稿（配置里写的是 <code>published: false</code>），不会出现在文章列表里，只有知道地址的人才能打开。</p>' : ''}
      <div class="article-content">${renderMarkdown(markdown)}</div>
      ${tags.length ? `<div class="article-tags"><span class="article-tags-label">标签：</span>${tags.map((tag) => chipTpl(tag, {})).join('')}</div>` : ''}`;
  }

  /* -------------------------------- 关于页 ------------------------------- */

  function renderAbout() {
    const token = ++viewToken;
    document.title = `关于 - ${SITE_CONFIG.title}`;
    app.innerHTML = shellTpl(loadingTpl());

    loadMarkdown(SITE_CONFIG.aboutFile)
      .then((markdown) => {
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(`
          ${breadcrumbTpl(null, '关于我')}
          <h1 class="article-title">关于我</h1>
          <div class="article-content">${renderMarkdown(markdown)}</div>`);
        enhanceContent(app, '');
        Router.settleScroll();
      })
      .catch((error) => {
        console.error(`[blog] 关于页面加载失败：${SITE_CONFIG.aboutFile}`, error);
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(loadErrorTpl(error, SITE_CONFIG.aboutFile, 'retry-about', ''));
        Router.settleScroll();
      });
  }

  /* --------------------------------- 404 -------------------------------- */

  function render404() {
    ++viewToken;
    document.title = `页面未找到 - ${SITE_CONFIG.title}`;
    app.innerHTML = shellTpl(`
      <div class="state-block">
        <p class="state-code" aria-hidden="true">404</p>
        <h1 class="state-title">页面未找到</h1>
        <p class="state-desc">你访问的页面不存在，或者已经被移动到了别处。</p>
        <a href="#/" class="back-link"><span aria-hidden="true">&larr;</span> 返回首页</a>
      </div>`);
  }

  return { renderHome, renderArticle, renderAbout, render404, homeUrl };
})();
