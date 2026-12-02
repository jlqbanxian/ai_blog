/**
 * 启动入口：应用站点信息、配置 Markdown 渲染、注册路由、绑定导航栏交互。
 */
(() => {
  const app = document.getElementById('app');
  const searchInputMobile = document.getElementById('searchInputMobile');
  const navMenu = document.getElementById('navMenu');
  const mobileToggle = document.getElementById('mobileToggle');
  const backToTop = document.getElementById('backToTop');
  const themeToggle = document.getElementById('themeToggle');
  const skipLink = document.getElementById('skipLink');
  const SEARCH_DELAY = 150; // 停止输入片刻后再搜索，不必每敲一个字就重新渲染一次列表
  const searchSelector = 'input[data-article-search]';
  let searchTimer = 0;

  /* ------------------------------ 启动自检 ------------------------------ */

  if (typeof SITE_CONFIG === 'undefined') {
    return fail('站点配置没有加载：请确认 js/config.js 文件存在。');
  }
  if (!window.marked || typeof window.marked.parse !== 'function') {
    return fail('Markdown 渲染库没有加载：请确认 assets/lib/marked.umd.js 文件存在。');
  }

  function fail(message) {
    app.innerHTML = `
      <div class="container container--narrow">
        <div class="article-detail">
          <div class="state-block">
            <p class="state-code" aria-hidden="true">:(</p>
            <h1 class="state-title">站点没有正常启动</h1>
            <p class="state-desc">${message}</p>
          </div>
        </div>
      </div>`;
  }

  /**
   * breaks: true —— 单个换行也会换行显示，更符合中文写作习惯；
   *          如果你的文章段落是从别处拷来的硬换行文本，把它改成 false 即可。
   */
  window.marked.use({ gfm: true, breaks: true });

  /* ---------------------------- 应用站点信息 ---------------------------- */

  function applySiteInfo() {
    const setText = (selector, value) => {
      document.querySelectorAll(selector).forEach((element) => { element.textContent = value; });
    };

    setText('[data-site="title"]', SITE_CONFIG.title);
    setText('[data-site="author"]', SITE_CONFIG.author);
    setText('[data-site="footer-text"]', SITE_CONFIG.footerText || `本站文章由 ${SITE_CONFIG.author} 原创，转载请注明出处。`);

    const tagline = String(SITE_CONFIG.tagline || '');
    document.querySelectorAll('[data-site="tagline"]').forEach((element) => {
      element.textContent = tagline;
      if (!tagline) element.hidden = true; // 没写标语就连分隔符一起藏起来
    });
    const separator = document.querySelector('.footer-sep');
    if (separator) separator.hidden = !tagline;

    document.title = SITE_CONFIG.title;
    const description = document.querySelector('meta[name="description"]');
    if (description) description.setAttribute('content', SITE_CONFIG.description);

    document.getElementById('footerYear').textContent = new Date().getFullYear();
  }

  /* -------------------------------- 主题 -------------------------------- */

  const THEME_KEY = 'chenpi-blog-theme';
  const THEME_MODES = ['auto', 'light', 'dark'];
  const THEME_LABELS = { auto: '跟随系统', light: '浅色', dark: '深色' };

  function currentThemeMode() {
    const mode = document.documentElement.getAttribute('data-theme-mode');
    return THEME_MODES.includes(mode) ? mode : 'auto';
  }

  function resolvedTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  /** 应用主题并记住选择。auto 不写 localStorage，下次打开继续跟随系统 */
  function applyTheme(mode) {
    const resolved = resolvedTheme(mode);
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-mode', mode);

    try {
      if (mode === 'auto') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, mode);
    } catch (error) { /* 隐私模式下写不了，忽略即可 */ }

    if (themeToggle) {
      const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length];
      themeToggle.setAttribute('aria-label', `主题：${THEME_LABELS[mode]}。点击切换为${THEME_LABELS[next]}`);
      themeToggle.setAttribute('title', `主题：${THEME_LABELS[mode]}（点击切换）`);
    }

    // 浏览器地址栏 / 状态栏颜色跟着主题走
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', resolved === 'dark' ? '#0f172a' : '#f5f7fb');
    });
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const mode = currentThemeMode();
      applyTheme(THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length]);
    });
    applyTheme(currentThemeMode()); // 补上按钮文案和 theme-color
  }

  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemThemeChange = () => {
    if (currentThemeMode() === 'auto') applyTheme('auto');
  };
  if (typeof systemTheme.addEventListener === 'function') systemTheme.addEventListener('change', onSystemThemeChange);
  else if (typeof systemTheme.addListener === 'function') systemTheme.addListener(onSystemThemeChange);

  /* -------------------------------- 路由 -------------------------------- */

  Router.add(/^\/$/, (params, query) => Blog.renderHome(query));
  Router.add(/^\/article\/([^/]+)$/, (slug) => Blog.renderArticle(slug));
  Router.add(/^\/about$/, () => Blog.renderAbout());
  Router.add(/^\/.*$/, () => Blog.render404()); // 兜底：以上都没匹配上

  /** 每次路由变化后同步导航栏状态 */
  Router.onChange(({ path, query }) => {
    const activePage = path === '/' ? 'home' : path === '/about' ? 'about' : '';
    document.querySelectorAll('.nav-link[data-page]').forEach((link) => {
      const active = link.dataset.page === activePage;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    removeScrollSpacer(); // 上一篇文章为目录跳转补的页尾空间不留到下一页

    // 导航后以地址为准，取消上个页面还没提交的输入。
    window.clearTimeout(searchTimer);
    const keyword = path === '/' ? String(query.q || '').trim() : '';
    document.querySelectorAll(searchSelector).forEach((input) => {
      if (input.value.trim() !== keyword) input.value = keyword;
    });

    updateBackToTop();
  });

  /* -------------------------------- 搜索 -------------------------------- */

  function applySearch(value) {
    const { path, query } = Router.current();
    const keyword = value.trim();
    if (path === '/' && String(query.q || '').trim() === keyword) return; // 条件没变

    // 在首页搜索会保留当前的标签 / 分类筛选；在其它页面搜索则回到未筛选的首页
    const filters = path === '/' ? query : {};
    Router.replace(Blog.homeUrl({ ...filters, q: keyword }));
  }

  function isSearchInput(target) {
    return target instanceof HTMLInputElement && target.matches(searchSelector);
  }

  function queueSearch(input) {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      if (input.isConnected) applySearch(input.value);
    }, SEARCH_DELAY);
  }

  // 首页搜索框由路由创建。三个入口共用输入处理，并等待中文输入法选字。
  document.addEventListener('compositionstart', (event) => {
    if (isSearchInput(event.target)) window.clearTimeout(searchTimer);
  });
  document.addEventListener('compositionend', (event) => {
    if (isSearchInput(event.target)) queueSearch(event.target);
  });
  document.addEventListener('input', (event) => {
    if (isSearchInput(event.target) && !event.isComposing) queueSearch(event.target);
  });
  document.addEventListener('keydown', (event) => {
    const input = event.target;
    if (event.key !== 'Enter' || event.isComposing || !isSearchInput(input)) return;
    window.clearTimeout(searchTimer);
    applySearch(input.value);
    if (input === searchInputMobile) {
      setMobileMenu(false);
      const heading = document.getElementById('homeListTitle');
      if (heading) heading.focus({ preventScroll: true });
    }
    event.preventDefault();
  });

  /* ------------------------------ 移动端菜单 ----------------------------- */

  function setMobileMenu(open) {
    const focusWasInMenu = navMenu.contains(document.activeElement);
    navMenu.classList.toggle('open', open);
    mobileToggle.setAttribute('aria-expanded', String(open));
    mobileToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');

    // 菜单在 DOM 中位于按钮之前：打开后把焦点送进去，否则下一次 Tab 会跳过整份菜单。
    // 关闭时如果焦点还在菜单里，把它还给按钮，避免留在已隐藏的搜索框或链接上。
    if (open) navMenu.querySelector('.nav-link')?.focus({ preventScroll: true });
    else if (focusWasInMenu) mobileToggle.focus({ preventScroll: true });
  }

  mobileToggle.addEventListener('click', () => setMobileMenu(!navMenu.classList.contains('open')));

  // 点了菜单里的导航链接就收起菜单（搜索输入导致的路由变化不会收起）
  navMenu.querySelectorAll('a.nav-link').forEach((link) => {
    link.addEventListener('click', () => setMobileMenu(false));
  });

  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && !event.target.closest('.navbar')) setMobileMenu(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMobileMenu(false);
  });

  // 屏幕变宽后菜单恢复为横排，收起展开状态
  window.matchMedia('(max-width: 768px)').addEventListener('change', (event) => {
    if (!event.matches) setMobileMenu(false);
  });

  /* ------------------------------- 回到顶部 ----------------------------- */

  function updateBackToTop() {
    backToTop.classList.toggle('visible', window.scrollY > 300);
  }

  window.addEventListener('scroll', updateBackToTop, { passive: true });
  backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: scrollBehavior() }));

  /* ------------------------------ 正文交互 ------------------------------- */

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function scrollBehavior() {
    return prefersReducedMotion() ? 'auto' : 'smooth';
  }

  function fallbackCopy(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    textarea.remove();
    return ok;
  }

  async function copyCode(button) {
    const pre = button.closest('pre');
    const code = pre ? pre.querySelector('code') : null;
    if (!code) return;

    const text = code.innerText;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = fallbackCopy(text);
      }
    } catch (error) {
      ok = fallbackCopy(text);
    }

    button.textContent = ok ? '已复制' : '复制失败';
    // 读屏软件念的是 aria-label 而不是按钮文字，结果要写在这里才会被读出来
    button.setAttribute('aria-label', ok ? '代码已复制' : '复制失败，请手动选择代码');
    button.classList.toggle('is-copied', ok);
    window.setTimeout(() => {
      button.textContent = '复制';
      button.setAttribute('aria-label', '复制代码');
      button.classList.remove('is-copied');
    }, 1600);
  }

  /**
   * 页面末尾的可滚动空间。正文最后几个小节离页面底太近时，滚到底标题也到不了导航栏下方，
   * 会被吸顶的导航栏挡住一截。差多少就在页脚下面临时补多少空白，换页时撤掉。
   */
  let scrollSpacer = null;

  function ensureHeadingClearsNav(target, clearTop) {
    const spacerHeight = scrollSpacer ? scrollSpacer.offsetHeight : 0;
    const bare = document.documentElement.scrollHeight - window.innerHeight - spacerHeight; // 没有占位时能滚到的最大位置
    const wanted = window.scrollY + target.getBoundingClientRect().top - clearTop; // 让标题停在导航栏下方要滚到的位置
    // 至少保住当前的滚动位置：占位变矮时页面会突然往上跳
    const height = Math.max(0, Math.ceil(Math.max(wanted - bare, window.scrollY - bare)));

    if (!height) {
      removeScrollSpacer();
      return;
    }
    if (!scrollSpacer) {
      scrollSpacer = document.createElement('div');
      scrollSpacer.className = 'scroll-spacer';
      scrollSpacer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(scrollSpacer);
    }
    scrollSpacer.style.height = `${height}px`;
  }

  function removeScrollSpacer() {
    if (!scrollSpacer) return;
    scrollSpacer.remove();
    scrollSpacer = null;
  }

  /** 目录跳转：不能用 #标题，否则会把 hash 路由带到不存在的页面 */
  function jumpToHeading(link) {
    const target = document.getElementById(link.dataset.tocTarget);
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    // scroll-margin-top 是样式里为吸顶导航栏留出的距离（css/article.css）
    ensureHeadingClearsNav(target, parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
    target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    target.focus({ preventScroll: true });
  }

  app.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const tocLink = target.closest('[data-toc-target]');
    if (tocLink) {
      event.preventDefault();
      jumpToHeading(tocLink);
      return;
    }

    const button = target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'retry-article') Blog.renderArticle(button.dataset.slug);
    if (action === 'retry-about') Blog.renderAbout();
    if (action === 'copy-code') copyCode(button);
  });

  /* ------------------------------ 跳到正文 ------------------------------- */

  if (skipLink) {
    skipLink.addEventListener('click', () => {
      app.setAttribute('tabindex', '-1');
      // 只移动焦点，不滚动：<main> 紧跟在吸顶导航栏后面，把它滚到视口顶端反而会让页面无故下移
      app.focus({ preventScroll: true });
    });
  }

  /* -------------------------------- 启动 -------------------------------- */

  applySiteInfo();
  Router.start();
})();
