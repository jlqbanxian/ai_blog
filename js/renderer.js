/**
 * 页面渲染：首页（文章列表）、文章页、关于页、404。
 *
 * 写入 HTML 的动态文本一律经过 escapeHtml()，链接一律经过 safeUrl()，
 * 所以配置里出现引号、尖括号或者 javascript: 链接都不会破坏页面。
 */
const Blog = (() => {
  const app = document.getElementById('app');
  const compactToc = window.matchMedia('(max-width: 768px)');
  const TOC_OPEN_LIMIT = 12; // 目录条目超过这个数目的长文默认折叠（桌面端也一样）：展开的话第一屏全是目录
  const markdownCache = new Map(); // 文件地址 → Promise<正文>
  const bodyTextCache = new Map(); // slug → 小写正文，用于全文搜索
  let bodyIndexPromise = null; // 首次建索引的 Promise，只跑一次
  let bodyIndexScheduled = false;
  let viewToken = 0; // 每次渲染自增。异步结果只允许写回「最新一次」渲染，避免旧请求覆盖新页面
  let lastRenderedPath = null; // 用来判断是不是换了一页（同一页内的搜索不应该抢焦点）
  let tocObserver = null;

  /* ------------------------------ 工具函数 ------------------------------ */

  function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, (ch) => entities[ch]);
  }

  /** 只放行相对地址和 http(s) / mailto 链接，其余（如 javascript:、//host）一律替换成 # */
  function safeUrl(url) {
    const value = String(url || '').trim();
    if (!value) return '#';
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
      return /^(?:https?:|mailto:)/i.test(value) ? value : '#';
    }
    return value.startsWith('//') ? '#' : value;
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
        // 元数据命中，或者正文（索引就绪后）命中
        const text = [
          post.title,
          post.excerpt,
          post.category,
          ...tagsOf(post),
          bodyTextCache.get(post.slug) || '',
        ].join('\n').toLowerCase();
        if (!text.includes(keyword)) return false;
      }
      return true;
    });
  }

  /**
   * 全文搜索索引：把所有已发布文章的正文读进内存。
   * 首页空闲时在后台预取；用户一输入关键词就立刻开始。
   * 索引就绪后如果用户还停在搜索结果页，重绘一次补上正文命中的文章。
   */
  function ensureBodyIndex() {
    if (bodyIndexPromise) return bodyIndexPromise;
    const posts = getPublishedPosts();
    bodyIndexPromise = Promise.all(posts.map((post) => {
      const file = `${SITE_CONFIG.postsDir}/${post.slug}.md`;
      return loadMarkdown(file)
        .then((text) => { bodyTextCache.set(post.slug, text.toLowerCase()); })
        .catch(() => { /* 单篇失败不影响其它文章 */ });
    })).then(() => {
      const { path, query } = Router.current();
      if (path === '/' && String(query.q || '').trim()) renderHome(query);
    });
    return bodyIndexPromise;
  }

  function scheduleBodyIndex() {
    if (bodyIndexPromise || bodyIndexScheduled) return;
    bodyIndexScheduled = true;
    const start = () => ensureBodyIndex();
    if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
    else window.setTimeout(start, 300);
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

  /* --------------------------- 页面级 meta / 焦点 -------------------------- */

  function setMeta(attribute, name, value) {
    let element = document.head.querySelector(`meta[${attribute}="${name}"]`);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, name);
      document.head.appendChild(element);
    }
    element.setAttribute('content', value);
  }

  /** 更新标题、描述和分享卡片。分享爬虫大多不执行 JS，静态兜底写在 index.html 里 */
  function setPageMeta({ title, description, type }) {
    const pageTitle = title || SITE_CONFIG.title;
    const desc = description || SITE_CONFIG.description || '';
    document.title = pageTitle;
    setMeta('name', 'description', desc);
    setMeta('name', 'author', SITE_CONFIG.author);
    setMeta('property', 'og:title', pageTitle);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:type', type || 'website');
    setMeta('property', 'og:url', window.location.href);
    setMeta('name', 'twitter:title', pageTitle);
    setMeta('name', 'twitter:description', desc);
  }

  /** 草稿和 404 页面不让搜索引擎收录 */
  function setRobots(noindex) {
    const element = document.getElementById('robotsMeta');
    if (element) element.setAttribute('content', noindex ? 'noindex,nofollow' : 'index,follow');
  }

  /**
   * 换页（而不是同一页内改搜索条件）时，把焦点移到新页面的标题上，
   * 让键盘和读屏用户知道内容变了。preventScroll 避免和滚动位置恢复打架。
   */
  function focusPageHeading() {
    const path = Router.current().path;
    const shouldFocus = lastRenderedPath !== null && lastRenderedPath !== path;
    lastRenderedPath = path;
    if (!shouldFocus || document.activeElement?.matches('[data-article-search]')) return;
    const heading = app.querySelector('h1');
    if (!heading) return;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  function announce(message) {
    const region = document.getElementById('liveRegion');
    if (!region) return;
    region.textContent = '';
    window.setTimeout(() => { region.textContent = message; }, 60);
  }

  /* ------------------------------ 正文增强 ------------------------------ */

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
      if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//') || src.startsWith('#')) {
        // 外链、data: 地址、协议相对地址保持原样
      } else if (src.startsWith('/')) {
        // 站内根路径也要加上部署子目录，否则 GitHub Pages 项目页会 404
        img.setAttribute('src', baseUrl() + src.replace(/^\/+/, ''));
      } else if (baseDir) {
        img.setAttribute('src', assetUrl(`${baseDir}/${src}`));
      }
      img.loading = 'lazy';
    });

    if (window.hljs && typeof window.hljs.highlightElement === 'function') {
      content.querySelectorAll('pre code').forEach((block) => window.hljs.highlightElement(block));
    }
  }

  /** 给每个代码块加一个「复制」按钮，点击事件由 app.js 统一代理 */
  function addCodeCopyButtons(root) {
    root.querySelectorAll('.article-content pre').forEach((pre) => {
      if (pre.querySelector('.code-copy')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'code-copy';
      button.dataset.action = 'copy-code';
      button.setAttribute('aria-label', '复制代码');
      button.textContent = '复制';
      pre.appendChild(button);
    });
  }

  /* -------------------------------- 目录 -------------------------------- */

  function uniqueHeadingId(text, used) {
    const base = text
      .trim()
      .toLowerCase()
      .replace(/[\s　]+/g, '-')
      .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, '')
      .replace(/[、-〿！-／：-＠［-｀｛-･]/g, '')
      .replace(/^-+|-+$/g, '') || 'section';
    let id = base;
    let index = 2;
    while (used.has(id)) id = `${base}-${index++}`;
    used.add(id);
    return id;
  }

  function stopTocObserver() {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }
  }

  /**
   * 根据正文里的二级、三级标题生成目录，并给标题补上 id。
   * 注意：本站用 hash 做路由，所以目录链接不能写成 #标题，
   * 点击行为由 app.js 里的 data-toc-target 处理器接管。
   */
  function buildToc(root, slug) {
    stopTocObserver();
    const toc = root.querySelector('.article-toc');
    const content = root.querySelector('.article-content');
    if (!toc || !content) return;

    const headings = Array.from(content.querySelectorAll('h2, h3'));
    if (headings.length < 2) {
      toc.hidden = true;
      return;
    }

    const used = new Set();
    const items = headings.map((heading) => {
      const text = heading.textContent.trim();
      const id = uniqueHeadingId(text, used);
      heading.id = id;
      return { id, text, level: heading.tagName === 'H3' ? 3 : 2 };
    });

    toc.innerHTML = `
      <summary class="article-toc-title">文章目录 <span class="article-toc-count">${items.length} 节</span></summary>
      <nav aria-label="文章目录">
        <ol class="article-toc-list">
          ${items.map((item) => `
            <li class="article-toc-item article-toc-level-${item.level}">
              <a class="article-toc-link" href="#/article/${encodeURIComponent(slug)}" data-toc-target="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>
            </li>`).join('')}
        </ol>
      </nav>`;
    toc.dataset.entries = String(items.length);
    toc.open = tocStartsOpen(items.length);
    toc.hidden = false;

    if ('IntersectionObserver' in window) {
      tocObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          toc.querySelectorAll('.article-toc-link').forEach((link) => {
            link.classList.toggle('is-active', link.dataset.tocTarget === entry.target.id);
          });
        });
      }, { rootMargin: '-80px 0px -70% 0px', threshold: 0 });
      headings.forEach((heading) => tocObserver.observe(heading));
    }
  }

  /** 目录一开始是展开还是折叠：手机上折叠；桌面端只在条目不多时展开 */
  function tocStartsOpen(entries) {
    return !compactToc.matches && entries <= TOC_OPEN_LIMIT;
  }

  compactToc.addEventListener('change', () => {
    const toc = app.querySelector('.article-toc:not([hidden])');
    if (!toc) return;
    if (compactToc.matches && toc.contains(document.activeElement)) {
      toc.querySelector('summary').focus({ preventScroll: true });
    }
    toc.open = tocStartsOpen(Number(toc.dataset.entries) || 0);
  });

  /* -------------------------------- 模板片段 ------------------------------ */

  function breadcrumbTpl(post, currentLabel) {
    return `
      <nav class="article-breadcrumb" aria-label="面包屑">
        <div class="breadcrumb-path">
          <a href="#/">首页</a>
          ${post && post.category ? `<span class="breadcrumb-sep" aria-hidden="true">/</span><a href="${homeHref({ category: post.category })}">${escapeHtml(post.category)}</a>` : ''}
          <span class="breadcrumb-sep" aria-hidden="true">/</span>
          <span class="breadcrumb-current" aria-current="page">${escapeHtml(currentLabel)}</span>
        </div>
      </nav>`;
  }

  /** 标签胶囊。点击后按这个标签筛选，其余筛选条件（搜索词、分类）保持不变 */
  function chipTpl(tag, filters) {
    const active = filters.tag === tag;
    return `<a class="tag${active ? ' is-active' : ''}"${active ? ' aria-current="true"' : ''} data-tag="${escapeHtml(tag)}" href="${homeHref({ ...filters, tag })}">#${escapeHtml(tag)}</a>`;
  }

  /**
   * 记下键盘焦点所在的筛选链接。筛选会重绘结果区和侧栏，原来那个链接随之被换掉；
   * 重绘后 restoreFilterFocus() 把焦点还给同一个分类或标签，键盘用户不会突然丢了位置。
   */
  function rememberFilterFocus() {
    const active = document.activeElement;
    if (!active || !app.contains(active)) return null;
    const card = active.closest('.card');
    const category = active.matches('.category-item, .card-category');
    return {
      category,
      name: category ? active.dataset.category : active.classList.contains('tag') ? active.dataset.tag : null,
      slug: card ? card.dataset.slug : null,
      sidebar: Boolean(active.closest('.sidebar')),
    };
  }

  function restoreFilterFocus(memory) {
    if (!memory || memory.name === null) return;
    const selector = memory.category ? '.category-item, .card-category' : '.tag';
    const key = memory.category ? 'category' : 'tag';
    // 同名链接在卡片、分类行、侧栏里都有：只回到原来那一块（侧栏或正文区）里的
    const inRegion = [...app.querySelectorAll(selector)].filter((item) => item.dataset[key] === memory.name
      && Boolean(item.closest('.sidebar')) === memory.sidebar
      && item.getClientRects().length);
    // 同一张卡片里的链接优先；激活的那个链接已经不在了（比如所在卡片被筛掉），就把焦点交给结果标题，
    // 下一次 Tab 正好落在第一篇结果上。
    const sameCard = memory.slug ? inRegion.find((item) => item.closest('.card')?.dataset.slug === memory.slug) : null;
    (sameCard || inRegion[0] || app.querySelector('#homeListTitle'))?.focus({ preventScroll: true });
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

  let heroEntered = false; // 首屏的进入动画只在本次打开页面后的第一次渲染时播放

  /** 头像某一档尺寸的地址：大图就是配置里的路径，小图是同目录下把 -512 换成 -256 的那个文件 */
  function avatarUrl(variant) {
    const avatar = String(SITE_CONFIG.avatar || '');
    if (!avatar) return '';
    return assetUrl(variant === 'small' ? avatar.replace(/-512(\.[a-z0-9]+)$/i, '-256$1') : avatar);
  }

  /** 首屏介绍：没有筛选条件时显示在文章列表上方。文案来自配置里的 intro，数字自动统计 */
  function heroTpl(published) {
    const intro = SITE_CONFIG.intro || {};
    const headline = String(intro.headline || SITE_CONFIG.bio || '').trim();
    const detail = String(intro.detail || SITE_CONFIG.description || '').trim();
    const latest = published[0]; // 已按日期从新到旧排好
    const oldest = published[published.length - 1];
    const categoryCount = new Set(published.map((post) => post.category).filter(Boolean)).size;
    const socials = Array.isArray(SITE_CONFIG.socials)
      ? SITE_CONFIG.socials.filter((item) => item && item.name && item.url)
      : [];

    const stats = [`${published.length} 篇文章`];
    if (categoryCount) stats.push(`${categoryCount} 个分类`);
    if (oldest && /^\d{4}-\d{2}/.test(String(oldest.date || ''))) {
      stats.push(`${oldest.date.slice(0, 4)} 年 ${Number(oldest.date.slice(5, 7))} 月起`);
    }

    const photo = SITE_CONFIG.avatar
      ? `<figure class="hero-photo">
          <img src="${escapeHtml(avatarUrl('large'))}"
            srcset="${escapeHtml(avatarUrl('small'))} 256w, ${escapeHtml(avatarUrl('large'))} 512w"
            sizes="(max-width: 768px) 112px, 280px"
            alt="${escapeHtml(SITE_CONFIG.avatarAlt || SITE_CONFIG.author)}"
            width="512" height="512" decoding="async" fetchpriority="high">
        </figure>`
      : '';

    // headline 里的 \n 是写文案的人指定的换行：每一行单独包起来，放不下要折行时浏览器才会把这一行分得均匀
    const title = headline
      ? `<h1 class="hero-title" id="hero-title">${headline.split('\n').map((line) => `<span class="hero-line">${escapeHtml(line)}</span>`).join('\n')}</h1>`
      : '<span id="hero-title"></span>';

    return `
      <section class="hero${photo ? '' : ' hero--no-photo'}${heroEntered ? '' : ' is-enter'}" aria-labelledby="hero-title">
        <div class="hero-text">
          <p class="hero-eyebrow">
            <span class="hero-name">${escapeHtml(SITE_CONFIG.author)}</span>
            ${SITE_CONFIG.role ? `<span class="hero-role">${escapeHtml(SITE_CONFIG.role)}</span>` : ''}
            ${socials.map((item) => {
              const href = safeUrl(item.url);
              const external = /^https?:/i.test(href);
              return `<a class="hero-social" href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escapeHtml(item.name)}<span aria-hidden="true">&nbsp;↗</span></a>`;
            }).join('')}
          </p>
          ${title}
          ${detail ? `<p class="hero-detail">${escapeHtml(detail)}</p>` : ''}
          ${stats.length ? `<ul class="hero-stats" aria-label="博客概况">${stats.map((text) => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
          <div class="hero-actions">
            ${latest ? `<a class="hero-primary" href="#/article/${encodeURIComponent(latest.slug)}">读最新一篇 <span aria-hidden="true">&rarr;</span></a>` : ''}
            <a class="hero-secondary" href="#/about">关于我</a>
          </div>
        </div>
        ${photo}
      </section>`;
  }

  function renderHome(query) {
    ++viewToken; // 首页是同步渲染的，也要作废旧文章的异步回调
    stopTocObserver();
    setRobots(false);

    const filters = normalizeFilters(query);
    const published = getPublishedPosts();
    const posts = filterPosts(published, filters);
    const hasFilter = Boolean(filters.q || filters.tag || filters.category);
    const categories = countBy(published, (post) => (post.category ? [post.category] : []));
    const tags = countBy(published, tagsOf);
    const focusMemory = rememberFilterFocus();

    // 筛选和全文索引只更新结果区，保留搜索输入框及光标。
    if (!app.querySelector('.home-layout')) {
      app.innerHTML = `
        <div class="container">
          <div class="home-intro"></div>
          <div class="home-layout">
            <section class="home-main" aria-labelledby="homeListTitle">
              <div class="section-heading"></div>
              <div class="home-search" role="search" aria-label="在文章列表中搜索">
                <label for="homeSearchInput">搜索文章</label>
                <input type="search" id="homeSearchInput" placeholder="标题、标签或正文"
                  autocomplete="off" enterkeyhint="search" data-article-search>
              </div>
              <div class="home-categories"></div>
              <div class="home-results"></div>
            </section>
            <aside class="sidebar"></aside>
          </div>
        </div>`;
    }

    const intro = app.querySelector('.home-intro');
    if (hasFilter) {
      intro.replaceChildren();
    } else if (!intro.firstElementChild) {
      intro.innerHTML = heroTpl(published);
      heroEntered = true;
    }

    const headingTag = hasFilter ? 'h1' : 'h2';
    app.querySelector('.section-heading').innerHTML = `
      <${headingTag} class="section-heading-title" id="homeListTitle" tabindex="-1"><span class="section-heading-bar" aria-hidden="true"></span>${escapeHtml(listTitle(filters))} <span class="section-heading-count">(${posts.length})</span></${headingTag}>`;
    const categoryRow = app.querySelector('.home-categories');
    categoryRow.innerHTML = mobileCategoriesTpl(categories, filters);
    app.querySelector('.home-results').innerHTML = `
      ${hasFilter ? filterBarTpl(filters) : ''}
      ${posts.length ? `<div class="card-list">${posts.map((post) => cardTpl(post, filters)).join('')}</div>` : emptyTpl()}`;
    const sidebar = app.querySelector('.sidebar');
    const sidebarHtml = sidebarTpl(categories, tags, filters);
    sidebar.innerHTML = sidebarHtml;
    sidebar.hidden = !sidebarHtml.trim(); // 没有分类也没有标签时整块侧栏不占位
    restoreFilterFocus(focusMemory);

    setPageMeta({
      title: SITE_CONFIG.title,
      description: filters.q ? `在 ${SITE_CONFIG.title} 中搜索「${filters.q}」` : SITE_CONFIG.description,
      type: 'website',
    });
    announce(hasFilter ? `找到 ${posts.length} 篇文章` : `共 ${posts.length} 篇文章`);

    // 有搜索词就先建全文索引；否则等浏览器空闲时再偷偷建
    if (filters.q) ensureBodyIndex();
    else scheduleBodyIndex();

    focusPageHeading();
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
      <article class="card" data-slug="${escapeHtml(post.slug)}">
        <div class="card-meta">
          ${post.category ? `<a class="card-category" data-category="${escapeHtml(post.category)}" href="${homeHref({ ...filters, category: post.category })}">${escapeHtml(post.category)}</a>` : ''}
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

  function categoryItemTpl(name, filters, count) {
    const active = filters.category === name;
    return `
      <li>
        <a class="category-item${active ? ' is-active' : ''}"${active ? ' aria-current="true"' : ''}
          data-category="${escapeHtml(name)}"
          href="${homeHref({ ...filters, category: name })}">
          <span class="category-name">${escapeHtml(name || '全部')}</span>
          ${count === undefined ? '' : `<span class="category-count">${count}</span>`}
        </a>
      </li>`;
  }

  function mobileCategoriesTpl(categories, filters) {
    if (!categories.length) return '';
    return `
      <nav class="home-category-filter" aria-label="按分类筛选文章">
        <ul class="category-list">
          ${categoryItemTpl('', filters)}
          ${categories.map(([name]) => categoryItemTpl(name, filters)).join('')}
        </ul>
      </nav>`;
  }

  /** 桌面侧栏显示分类和标签，单栏布局把分类放到结果前。 */
  function sidebarTpl(categories, tags, filters) {
    return `
        ${categories.length ? `
          <div class="sidebar-card sidebar-categories">
            <h2 class="sidebar-card-title"><span class="sidebar-card-bar amber" aria-hidden="true"></span>分类</h2>
            <ul class="category-list">
              ${categories.map(([name, count]) => categoryItemTpl(name, filters, count)).join('')}
            </ul>
          </div>` : ''}

        ${tags.length ? `
          <div class="sidebar-card">
            <h2 class="sidebar-card-title"><span class="sidebar-card-bar indigo" aria-hidden="true"></span>标签</h2>
            <div class="tag-cloud">${tags.map(([tag]) => chipTpl(tag, filters)).join('')}</div>
          </div>` : ''}`;
  }

  /* -------------------------------- 文章页 ------------------------------- */

  function neighborsOf(post) {
    const posts = getPublishedPosts();
    const index = posts.findIndex((item) => item.slug === post.slug);
    return {
      // 列表从新到旧：上一篇是更新的一篇，下一篇是更早的一篇
      prev: index > 0 ? posts[index - 1] : null,
      next: index !== -1 && index < posts.length - 1 ? posts[index + 1] : null,
    };
  }

  function postNavTpl(post) {
    const { prev, next } = neighborsOf(post);
    if (!prev && !next) return '';

    const item = (target, direction, label) => `
      <a class="post-nav-item post-nav-${direction}" href="#/article/${encodeURIComponent(target.slug)}">
        <span class="post-nav-label">${label}</span>
        <span class="post-nav-title">${escapeHtml(target.title || target.slug)}</span>
        ${target.date ? `<time class="post-nav-date" datetime="${escapeHtml(target.date)}">${escapeHtml(target.date)}</time>` : ''}
      </a>`;

    return `
      <nav class="post-nav" aria-label="文章导航">
        ${prev ? item(prev, 'prev', '&larr; 上一篇（更新）') : '<span class="post-nav-empty"></span>'}
        ${next ? item(next, 'next', '下一篇（更早） &rarr;') : '<span class="post-nav-empty"></span>'}
      </nav>`;
  }

  function renderArticle(slug) {
    const token = ++viewToken;
    const post = findPost(slug);
    if (!post) return render404();

    setPageMeta({
      title: `${post.title || post.slug} - ${SITE_CONFIG.title}`,
      description: post.excerpt || SITE_CONFIG.description,
      type: 'article',
    });
    setRobots(post.published === false); // 草稿不收录
    app.innerHTML = shellTpl(loadingTpl());

    const file = `${SITE_CONFIG.postsDir}/${post.slug}.md`;
    loadMarkdown(file)
      .then((markdown) => {
        if (token !== viewToken) return; // 用户已经去了别的页面
        app.innerHTML = shellTpl(articleTpl(post, markdown));
        buildToc(app, post.slug);
        addCodeCopyButtons(app);
        enhanceContent(app, SITE_CONFIG.postsDir);
        Router.settleScroll();
        focusPageHeading();
      })
      .catch((error) => {
        console.error(`[blog] 文章加载失败：${file}`, error);
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(loadErrorTpl(error, file, 'retry-article', post.slug));
        Router.settleScroll();
        focusPageHeading();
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
      <details class="article-toc" hidden></details>
      <div class="article-content">${renderMarkdown(markdown)}</div>
      ${tags.length ? `<div class="article-tags"><span class="article-tags-label">标签：</span>${tags.map((tag) => chipTpl(tag, {})).join('')}</div>` : ''}
      ${postNavTpl(post)}`;
  }

  /* -------------------------------- 关于页 ------------------------------- */

  function renderAbout() {
    const token = ++viewToken;
    stopTocObserver();
    setPageMeta({
      title: `关于 - ${SITE_CONFIG.title}`,
      description: `关于 ${SITE_CONFIG.author}，以及这个博客在写什么。`,
      type: 'website',
    });
    setRobots(false);
    app.innerHTML = shellTpl(loadingTpl());

    loadMarkdown(SITE_CONFIG.aboutFile)
      .then((markdown) => {
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(`
          ${breadcrumbTpl(null, '关于我')}
          <div class="about-head">
            ${avatarUrl('small') ? `<img class="about-avatar" src="${escapeHtml(avatarUrl('small'))}" alt="${escapeHtml(SITE_CONFIG.avatarAlt || '')}" width="72" height="72" decoding="async">` : ''}
            <h1 class="article-title">关于我</h1>
          </div>
          <div class="article-content">${renderMarkdown(markdown)}</div>`);
        addCodeCopyButtons(app);
        enhanceContent(app, '');
        Router.settleScroll();
        focusPageHeading();
      })
      .catch((error) => {
        console.error(`[blog] 关于页面加载失败：${SITE_CONFIG.aboutFile}`, error);
        if (token !== viewToken) return;
        app.innerHTML = shellTpl(loadErrorTpl(error, SITE_CONFIG.aboutFile, 'retry-about', ''));
        Router.settleScroll();
        focusPageHeading();
      });
  }

  /* --------------------------------- 404 -------------------------------- */

  function render404() {
    ++viewToken;
    stopTocObserver();
    setPageMeta({
      title: `页面未找到 - ${SITE_CONFIG.title}`,
      description: '你访问的页面不存在，或者已经被移动到了别处。',
      type: 'website',
    });
    setRobots(true);
    app.innerHTML = shellTpl(`
      <div class="state-block">
        <p class="state-code" aria-hidden="true">404</p>
        <h1 class="state-title">页面未找到</h1>
        <p class="state-desc">你访问的页面不存在，或者已经被移动到了别处。</p>
        <a href="#/" class="back-link"><span aria-hidden="true">&larr;</span> 返回首页</a>
      </div>`);
    announce('页面未找到');
    focusPageHeading();
  }

  return { renderHome, renderArticle, renderAbout, render404, homeUrl };
})();
