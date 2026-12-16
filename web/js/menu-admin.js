/**
 * 메뉴관리: WebMenu 트리 + 활성/비활성 + 영상보기 URL (UA_Level < 100)
 */
(() => {
  if (window.TripEnterMenuAdmin) return;

  function restUrl(path) {
    if (window.TripEnterBase && typeof window.TripEnterBase.rest === "function") {
      return window.TripEnterBase.rest(path);
    }
    const cleaned = String(path || "")
      .replace(/^\/+/, "")
      .replace(/^rest\//, "");
    const host = (window.location.hostname || "").toLowerCase();
    const local = host === "127.0.0.1" || host === "localhost" || host === "::1";
    const base = local ? "" : "/trip";
    return `${base}/rest/${cleaned}`.replace(/\/{2,}/g, "/");
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, "&#96;");
  }

  function setOpen(modal, open) {
    if (!modal) return;
    const wasOpen = !modal.hidden;
    modal.hidden = !open;
    document.body.classList.toggle("is-menu-admin-open", open);
    if (wasOpen && !open) {
      document.dispatchEvent(new CustomEvent("tripenter:menus-changed"));
    }
  }

  function ensureModal() {
    let modal = document.querySelector("[data-menu-admin-modal]");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.className = "menu-admin-modal";
    modal.setAttribute("data-menu-admin-modal", "");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "menu-admin-title");
    modal.hidden = true;
    modal.innerHTML = `
      <div class="menu-admin-backdrop" data-menu-admin-close tabindex="-1"></div>
      <div class="menu-admin-panel">
        <div class="menu-admin-head">
          <h2 class="menu-admin-title font-display" id="menu-admin-title">메뉴관리</h2>
          <button type="button" class="menu-admin-close" data-menu-admin-close aria-label="닫기">×</button>
        </div>
        <p class="menu-admin-copy">활성 여부와 영상보기 URL을 수정할 수 있습니다. URL은 포커스를 벗어나면 저장됩니다.</p>
        <div class="menu-admin-tree" data-menu-admin-tree aria-live="polite">
          <p class="menu-admin-empty">불러오는 중…</p>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-menu-admin-close]")) setOpen(modal, false);
      const openBtn = event.target.closest("[data-menu-admin-open-yt]");
      if (openBtn) {
        event.preventDefault();
        const wrap = openBtn.closest(".menu-admin-youtube");
        const input = wrap && wrap.querySelector("[data-menu-admin-youtube]");
        const url = input ? String(input.value || "").trim() : "";
        if (!url) return;
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) setOpen(modal, false);
    });
    modal.addEventListener("change", onToggleChange);
    modal.addEventListener("focusout", onYoutubeBlur);
    modal.addEventListener("keydown", onYoutubeKeydown);
    modal.addEventListener("input", onYoutubeInput);
    return modal;
  }

  function labelFor(node) {
    const title = String(node.title || "").trim();
    const place = String(node.place || "").trim();
    if (node.parentId == null) return title || place || `메뉴 #${node.id}`;
    if (place && place !== title) return place;
    return title || place || `메뉴 #${node.id}`;
  }

  function syncOpenButton(wrap) {
    if (!wrap) return;
    const input = wrap.querySelector("[data-menu-admin-youtube]");
    const btn = wrap.querySelector("[data-menu-admin-open-yt]");
    if (!input || !btn) return;
    const url = String(input.value || "").trim();
    btn.disabled = !url;
  }

  function renderNode(node, depth) {
    const children = Array.isArray(node.children) ? node.children : [];
    const hasKids = children.length > 0;
    const subtitle = node.subtitle ? String(node.subtitle).trim() : "";
    const folder = node.folder ? String(node.folder).trim() : "";
    const meta = [subtitle, folder].filter(Boolean).join(" · ");
    const checked = node.isActive ? " checked" : "";
    const inactiveClass = node.isActive ? "" : " is-inactive";
    const youtubeUrl = node.youtubeUrl ? String(node.youtubeUrl).trim() : "";
    const openDisabled = youtubeUrl ? "" : " disabled";
    const isRoot = node.parentId == null;
    const youtubeHtml = isRoot
      ? ""
      : `
        <div class="menu-admin-youtube">
          <label class="menu-admin-youtube-label">
            <span class="menu-admin-youtube-caption">영상보기 URL</span>
            <input
              type="url"
              class="menu-admin-youtube-input"
              data-menu-admin-youtube
              data-id="${Number(node.id)}"
              data-saved="${escapeAttr(youtubeUrl)}"
              value="${escapeAttr(youtubeUrl)}"
              placeholder="https://youtu.be/…"
              autocomplete="off"
              spellcheck="false"
            />
          </label>
          <button
            type="button"
            class="menu-admin-youtube-open"
            data-menu-admin-open-yt
            aria-label="영상보기 URL 새 탭에서 열기"
            ${openDisabled}
          >열기</button>
        </div>`;

    let kidsHtml = "";
    if (hasKids) {
      kidsHtml = `<ul class="menu-admin-children" role="group">${children
        .map((child) => renderNode(child, depth + 1))
        .join("")}</ul>`;
    }

    return `
      <li class="menu-admin-node${inactiveClass}" data-depth="${depth}" role="treeitem" aria-expanded="${hasKids ? "true" : "false"}">
        <div class="menu-admin-row">
          <div class="menu-admin-label">
            <span class="menu-admin-name">${escapeHtml(labelFor(node))}</span>
            ${meta ? `<span class="menu-admin-meta font-mono">${escapeHtml(meta)}</span>` : ""}
          </div>
          <label class="menu-admin-switch">
            <input type="checkbox" data-menu-admin-active data-id="${Number(node.id)}"${checked} />
            <span class="menu-admin-switch-ui" aria-hidden="true"></span>
            <span class="menu-admin-switch-text">${node.isActive ? "활성" : "비활성"}</span>
          </label>
        </div>
        ${youtubeHtml}
        ${kidsHtml}
      </li>
    `;
  }

  function renderTree(menus) {
    const mount = document.querySelector("[data-menu-admin-tree]");
    if (!mount) return;
    if (!Array.isArray(menus) || !menus.length) {
      mount.innerHTML = `<p class="menu-admin-empty">등록된 메뉴가 없습니다.</p>`;
      return;
    }
    mount.innerHTML = `<ul class="menu-admin-roots" role="tree">${menus
      .map((node) => renderNode(node, 0))
      .join("")}</ul>`;
  }

  async function loadTree() {
    const mount = document.querySelector("[data-menu-admin-tree]");
    if (mount) mount.innerHTML = `<p class="menu-admin-empty">불러오는 중…</p>`;
    const res = await fetch(restUrl("admin/menu/list"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.error || `list ${res.status}`);
    }
    const data = await res.json();
    renderTree(Array.isArray(data.menus) ? data.menus : []);
  }

  async function onToggleChange(event) {
    const input = event.target.closest("[data-menu-admin-active]");
    if (!input) return;
    const id = Number(input.getAttribute("data-id"));
    const next = !!input.checked;
    const row = input.closest(".menu-admin-node");
    const text = row && row.querySelector(".menu-admin-switch-text");
    input.disabled = true;
    try {
      const res = await fetch(restUrl("admin/menu/active"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isActive: next }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || `active ${res.status}`);
      }
      if (row) row.classList.toggle("is-inactive", !next);
      if (text) text.textContent = next ? "활성" : "비활성";
    } catch (err) {
      console.error("menu active toggle:", err);
      input.checked = !next;
      alert(err.message || "활성 상태 변경에 실패했습니다.");
    } finally {
      input.disabled = false;
    }
  }

  function onYoutubeInput(event) {
    const input = event.target.closest("[data-menu-admin-youtube]");
    if (!input) return;
    syncOpenButton(input.closest(".menu-admin-youtube"));
  }

  function onYoutubeKeydown(event) {
    const input = event.target.closest("[data-menu-admin-youtube]");
    if (!input) return;
    if (event.key !== "Enter") return;
    event.preventDefault();
    input.blur();
  }

  async function saveYoutube(input) {
    if (!input || input.dataset.saving === "1") return;
    const id = Number(input.getAttribute("data-id"));
    const next = String(input.value || "").trim();
    const saved = String(input.getAttribute("data-saved") || "");
    if (next === saved) {
      syncOpenButton(input.closest(".menu-admin-youtube"));
      return;
    }
    input.dataset.saving = "1";
    input.disabled = true;
    try {
      const res = await fetch(restUrl("admin/menu/youtube"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, youtubeUrl: next }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || `youtube ${res.status}`);
      }
      const data = await res.json().catch(() => ({}));
      const stored = data && typeof data.youtubeUrl === "string" ? data.youtubeUrl : next;
      input.value = stored;
      input.setAttribute("data-saved", stored);
      syncOpenButton(input.closest(".menu-admin-youtube"));
    } catch (err) {
      console.error("menu youtube save:", err);
      input.value = saved;
      syncOpenButton(input.closest(".menu-admin-youtube"));
      alert(err.message || "영상보기 URL 저장에 실패했습니다.");
    } finally {
      input.disabled = false;
      delete input.dataset.saving;
    }
  }

  function onYoutubeBlur(event) {
    const input = event.target.closest("[data-menu-admin-youtube]");
    if (!input) return;
    // 같은 youtube 행의 '열기' 버튼으로 포커스가 이동한 경우는 저장만 하고 열기는 click에서 처리
    saveYoutube(input);
  }

  async function open() {
    const modal = ensureModal();
    setOpen(modal, true);
    try {
      await loadTree();
    } catch (err) {
      console.error("menu admin load:", err);
      const mount = document.querySelector("[data-menu-admin-tree]");
      if (mount) {
        mount.innerHTML = `<p class="menu-admin-empty">${escapeHtml(err.message || "메뉴를 불러오지 못했습니다.")}</p>`;
      }
    }
  }

  window.TripEnterMenuAdmin = { open };
})();
