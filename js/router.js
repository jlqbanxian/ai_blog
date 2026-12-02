/**
 * 极简 hash 路由。
 *
 * 地址形如   #/article/hello-world?from=home
 *   path  →  '/article/hello-world'，与 add() 注册的正则按注册顺序匹配，捕获组作为第 1 个参数传给处理函数
 *   query →  { from: 'home' }
 *
 * 为什么用 # 后面的部分当地址：服务器永远只会收到对 index.html 的请求，
 * 所以部署在 GitHub Pages / EdgeOne Pages 这类纯静态托管上时，不需要任何重定向配置就能直接打开任意文章。
 */
const Router = (() => {
  const routes = [];
  const changeListeners = [];
  const scrollMemory = new Map(); // 离开某个地址时记下滚动位置，回到这个地址时还原
  let currentHash = null;
  let pendingScrollTop = 0;

  function decode(value) {
    try {
      return decodeURIComponent(value);
    } catch (error) {
      return value; // 地址里有残缺的百分号编码时原样返回，交给 404 处理
    }
  }

  function parse(hash) {
    const raw = String(hash || '').replace(/^#/, '');
    const mark = raw.indexOf('?');
    let path = mark === -1 ? raw : raw.slice(0, mark);
    // 没有以 / 开头的片段（比如别人随手加的 #top、#comments）也当作一个路径：
    // 它会被兜底路由接住、显示 404 页面，而不是匹配失败后正文区一片空白
    if (!path) path = '/';
    else if (!path.startsWith('/')) path = `/${path}`;
    const query = {};
    if (mark !== -1) {
      new URLSearchParams(raw.slice(mark + 1)).forEach((value, key) => {
        query[key] = value;
      });
    }
    return { path, query };
  }

  /** 注册路由。pattern 里的捕获组会作为 handler 的第 1 个参数 */
  function add(pattern, handler) {
    routes.push({ pattern, handler });
  }

  /** 每次路由变化后调用 listener({ path, query, hash }) */
  function onChange(listener) {
    changeListeners.push(listener);
  }

  function applyScroll() {
    window.scrollTo(0, pendingScrollTop);
  }

  /** 解析当前地址并渲染对应页面 */
  function navigate() {
    const hash = window.location.hash || '#/';
    const { path, query } = parse(hash);

    if (currentHash !== null && currentHash !== hash) {
      scrollMemory.set(currentHash, window.scrollY);
    }

    const route = routes.find((item) => item.pattern.test(path));
    if (!route) {
      console.error(`[router] 没有能处理 ${path} 的路由`);
      return;
    }

    const match = path.match(route.pattern);
    route.handler(match[1] ? decode(match[1]) : '', query);

    currentHash = hash;
    pendingScrollTop = scrollMemory.get(hash) || 0;
    applyScroll();
    changeListeners.forEach((listener) => listener({ path, query, hash }));
  }

  /** 替换当前地址（不新增浏览历史）并立即重新渲染。适合搜索框输入这类高频变化 */
  function replace(hash) {
    window.history.replaceState(null, '', hash);
    navigate();
  }

  /** 当前地址解析结果 */
  function current() {
    return parse(window.location.hash);
  }

  /**
   * 异步页面（文章正文加载完成）渲染完后调用。
   * 刚进入页面时正文还没回来、页面不够长，滚动位置还原不了，等正文就位后在这里补上。
   */
  function settleScroll() {
    if (pendingScrollTop > 0) applyScroll();
  }

  function start() {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'; // 滚动位置由本路由自己管理
    }
    window.addEventListener('hashchange', navigate);
    navigate();
  }

  return { add, onChange, navigate, replace, current, settleScroll, start };
})();
