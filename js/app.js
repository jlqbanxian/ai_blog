/**
 * 启动入口：应用站点信息、配置 Markdown 渲染、注册路由、绑定导航栏交互。
 */
(() => {
  const app = document.getElementById('app');
  const searchInput = document.getElementById('searchInput');
  const navMenu = document.getElementById('navMenu');
  const mobileToggle = document.getElementById('mobileToggle');
  const backToTop = document.getElementById('backToTop');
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

    setMobileMenu(false);

    // 搜索框始终反映当前页面的搜索条件（比如按「后退」回到搜索结果页时）
    const keyword = path === '/' ? String(query.q || '').trim() : '';
    if (searchInput.value.trim() !== keyword) searchInput.value = keyword;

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
  searchInput.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => applySearch(searchInput.value), SEARCH_DELAY);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    window.clearTimeout(searchTimer);
    applySearch(searchInput.value);
    event.preventDefault();
  });

  /* ------------------------------ 移动端菜单 ----------------------------- */

  function setMobileMenu(open) {
    navMenu.classList.toggle('open', open);
    mobileToggle.setAttribute('aria-expanded', String(open));
    mobileToggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
  }

  mobileToggle.addEventListener('click', () => setMobileMenu(!navMenu.classList.contains('open')));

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

  /* ---------------------------- 加载失败后的重试 ------------------------- */

  app.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!button) return;
    if (button.dataset.action === 'retry-article') Blog.renderArticle(button.dataset.slug);
    if (button.dataset.action === 'retry-about') Blog.renderAbout();
  });

  /* -------------------------------- 启动 -------------------------------- */

  applySiteInfo();
  Router.start();
})();
