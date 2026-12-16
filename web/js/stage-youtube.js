/**
 * stage([data-stage]) 우하단에 영상보기 버튼을 붙이고
 * WebMenu.WM_YoutubeUrl(youtubeUrl)을 새 탭으로 연다.
 */
(() => {
  function restUrl(path) {
    if (window.TripEnterBase && typeof window.TripEnterBase.rest === "function") {
      return window.TripEnterBase.rest(path);
    }
    const cleaned = String(path || "")
      .replace(/^\/+/, "")
      .replace(/^rest\//, "");
    return `/rest/${cleaned}`;
  }

  function assetUrl(path) {
    if (window.TripEnterBase && typeof window.TripEnterBase.path === "function") {
      return window.TripEnterBase.path(path);
    }
    const cleaned = String(path || "").replace(/^\/+/, "");
    return cleaned ? `/${cleaned}` : "/";
  }

  function currentFolder() {
    let pathname = window.location.pathname || "/";
    if (window.TripEnterBase && typeof window.TripEnterBase.strip === "function") {
      pathname = window.TripEnterBase.strip(pathname);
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

  function ensureButton(stage) {
    let btn = stage.querySelector("[data-stage-youtube]");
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
    img.src = assetUrl("img/btnYoutube.png");
    img.alt = "영상보기";
    img.width = 384;
    img.height = 106;
    img.decoding = "async";
    btn.appendChild(img);

    stage.appendChild(btn);
    return btn;
  }

  async function bindStage(stage) {
    const btn = ensureButton(stage);
    const folder = currentFolder();
    if (!folder) {
      btn.hidden = true;
      return;
    }

    try {
      const res = await fetch(restUrl("get/menu"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) throw new Error(`menu ${res.status}`);
      const data = await res.json();
      const menus = Array.isArray(data.menus) ? data.menus : [];
      const menu = findMenuByFolder(menus, folder);
      const url = menu && menu.youtubeUrl ? String(menu.youtubeUrl).trim() : "";
      if (!url) {
        btn.hidden = true;
        btn.removeAttribute("href");
        return;
      }
      btn.href = url;
      btn.hidden = false;
    } catch (err) {
      console.error("stage youtube button:", err);
      btn.hidden = true;
    }
  }

  function boot() {
    const stages = document.querySelectorAll("[data-stage]");
    stages.forEach((stage) => {
      const style = window.getComputedStyle(stage);
      if (style.position === "static") {
        stage.style.position = "relative";
      }
      bindStage(stage);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
