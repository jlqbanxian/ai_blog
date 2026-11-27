/**
 * 启动入口：应用站点信息、配置 Markdown 渲染、注册路由、绑定导航栏交互。
 */
(() => {
  const app = document.getElementById('app');
  const searchInput = document.getElementById('searchInput');
  const searchInputMobile = document.getElementById('searchInputMobile');
  const navMenu = document.getElementById('navMenu');
  const mobileToggle = document.getElementById('mobileToggle');
  const backToTop = document.getElementById('backToTop');
  const themeToggle = document.getElementById('themeToggle');
  const skipLink = document.getElementById('skipLink');
  const SEARCH_DELAY = 150; // 停止输入片刻后再搜索，不必每敲一个字就重新渲染一次列表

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

    // 搜索框始终反映当前页面的搜索条件（比如按「后退」回到搜索结果页时）
    const keyword = path === '/' ? String(query.q || '').trim() : '';
    [searchInput, searchInputMobile].forEach((input) => {
      if (input && input.value.trim() !== keyword) input.value = keyword;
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

  let searchTimer = 0;
  [searchInput, searchInputMobile].forEach((input) => {
    if (!input) return;

    input.addEventListener('input', () => {
      window.clearTimeout(searchTimer);
      const value = input.value;
      searchTimer = window.setTimeout(() => applySearch(value), SEARCH_DELAY);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      window.clearTimeout(searchTimer);
      applySearch(input.value);
      if (input === searchInputMobile) {
        setMobileMenu(false);
        input.blur();
      }
      event.preventDefault();
    });
  });

  /* ------------------------------ 移动端菜单 ----------------------------- */

  function setMobileMenu(open) {
    navMenu.classList.toggle('open', open);
    mobileToggle.setAttribute('aria-expanded', String(open));
    mobileToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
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
  backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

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

  /** 目录跳转：不能用 #标题，否则会把 hash 路由带到不存在的页面 */
  function jumpToHeading(link) {
    const target = document.getElementById(link.dataset.tocTarget);
    if (!target) return;
    target.setAttribute('tabindex', '-1');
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
