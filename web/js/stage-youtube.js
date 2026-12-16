/**
 * 하위 메뉴(장소) 페이지에 영상보기 버튼을 붙인다.
 * menu.js가 자동 로드한다. WebMenu.WM_YoutubeUrl이 있을 때만 표시.
 * 호스트: [data-stage] / section.stage → 없으면 body 고정 우하단.
 */
(() => {
  if (window.__TRIP_STAGE_YOUTUBE_BOOTED__) return;
  window.__TRIP_STAGE_YOUTUBE_BOOTED__ = true;

  const CSS_HREF = "css/stage-youtube.css?v=ytFade2";
  const BTN_SRC = "img/btnYoutube.png?v=ytBtnWhite1";

  function isLocalHost(host) {
    const h = String(host || "").toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  }

  function appPath(path) {
    if (window.TripEnterBase && typeof window.TripEnterBase.path === "function") {
      return window.TripEnterBase.path(path);
    }
    const host = (window.location.hostname || "").toLowerCase();
    const base = isLocalHost(host) ? "" : "/trip";
    const cleaned = String(path || "").replace(/^\/+/, "");
    if (!cleaned) return base ? `${base}/` : "/";
    return `${base}/${cleaned}`.replace(/\/{2,}/g, "/");
  }

  function restUrl(path) {
    if (window.TripEnterBase && typeof window.TripEnterBase.rest === "function") {
      return window.TripEnterBase.rest(path);
    }
    const cleaned = String(path || "")
      .replace(/^\/+/, "")
      .replace(/^rest\//, "");
    const host = (window.location.hostname || "").toLowerCase();
    const base = isLocalHost(host) ? "" : "/trip";
    return `${base}/rest/${cleaned}`.replace(/\/{2,}/g, "/");
  }

  function currentFolder() {
    let pathname = window.location.pathname || "/";
    if (window.TripEnterBase && typeof window.TripEnterBase.strip === "function") {
      pathname = window.TripEnterBase.strip(pathname);
    } else {
      const host = (window.location.hostname || "").toLowerCase();
      if (!isLocalHost(host) && pathname.startsWith("/trip")) {
        pathname = pathname.slice("/trip".length) || "/";
      }
    }
    return String(pathname)
      .replace(/\/index\.html?$/i, "")
      .replace(/^\/+|\/+$/g, "");
  }

  function cleanFolder(folder) {
    return String(folder || "")
      .replace(/^\/+|\/+$/g, "")
      .trim();
  }

  function findMenuByFolder(menus, folder) {
    const target = cleanFolder(folder);
    if (!target) return null;
    const stack = Array.isArray(menus) ? menus.slice() : [];
    while (stack.length) {
      const node = stack.shift();
      if (!node) continue;
      if (cleanFolder(node.folder) === target) return node;
      if (Array.isArray(node.children) && node.children.length) {
        stack.push(...node.children);
      }
    }
    return null;
  }

  function ensureCss() {
    if (document.querySelector('link[data-stage-youtube-css]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = appPath(CSS_HREF);
    link.setAttribute("data-stage-youtube-css", "");
    document.head.appendChild(link);
  }

  function findHosts() {
    const staged = document.querySelectorAll("[data-stage], section.stage");
    if (staged.length) return Array.from(staged);
    return [];
  }

  function ensureFixedHost() {
    let host = document.querySelector("[data-stage-youtube-host]");
    if (host) return host;
    host = document.createElement("div");
    host.className = "stage-youtube-host stage-youtube-host--fixed";
    host.setAttribute("data-stage-youtube-host", "");
    document.body.appendChild(host);
    return host;
  }

  function ensureButton(host) {
    let btn = host.querySelector("[data-stage-youtube]");
    if (btn) return btn;

    btn = document.createElement("a");
    btn.className = "stage-youtube-btn";
    btn.setAttribute("data-stage-youtube", "");
    btn.setAttribute("aria-label", "영상보기");
    btn.target = "_blank";
    btn.rel = "noopener noreferrer";
    btn.hidden = true;
    btn.href = "#";

    const img = document.createElement("img");
    img.src = appPath(BTN_SRC);
    img.alt = "영상보기";
    img.width = 384;
    img.height = 106;
    img.decoding = "async";
    btn.appendChild(img);

    host.appendChild(btn);
    return btn;
  }

  function prepareHost(host) {
    if (host.classList.contains("stage-youtube-host--fixed")) return;
    const style = window.getComputedStyle(host);
    if (style.position === "static") {
      host.style.position = "relative";
    }
  }

  async function resolveYoutubeUrl() {
    const folder = currentFolder();
    if (!folder) return "";

    if (Array.isArray(window.__TRIP_CACHED_MENUS__) && window.__TRIP_CACHED_MENUS__.length) {
      const menu = findMenuByFolder(window.__TRIP_CACHED_MENUS__, folder);
      return menu && menu.youtubeUrl ? String(menu.youtubeUrl).trim() : "";
    }

    const res = await fetch(restUrl("get/menu"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) throw new Error(`menu ${res.status}`);
    const data = await res.json();
    const menus = Array.isArray(data.menus) ? data.menus : [];
    const menu = findMenuByFolder(menus, folder);
    return menu && menu.youtubeUrl ? String(menu.youtubeUrl).trim() : "";
  }

  async function boot() {
    ensureCss();

    let hosts = findHosts();
    let url = "";
    try {
      url = await resolveYoutubeUrl();
    } catch (err) {
      console.error("stage youtube button:", err);
      return;
    }

    if (!url) {
      hosts.forEach((host) => {
        const btn = host.querySelector("[data-stage-youtube]");
        if (!btn) return;
        btn.hidden = true;
        btn.removeAttribute("href");
      });
      return;
    }

    if (!hosts.length) {
      hosts = [ensureFixedHost()];
    }

    hosts.forEach((host) => {
      prepareHost(host);
      const btn = ensureButton(host);
      btn.href = url;
      btn.hidden = false;
    });
  }

  function start() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  start();
})();
