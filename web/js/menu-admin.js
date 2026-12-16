/**
 * 메뉴관리: 트리 + 활성 토글 + 하위메뉴 ... 편집 다이얼로그 (UA_Level < 100)
 */
(() => {
  if (window.TripEnterMenuAdmin) return;

  /** @type {Map<number, any>} */
  const nodeById = new Map();
  /** @type {Array<{id:number,name:string,map_code:string}>} */
  let regionOptions = [];
  let regionsLoaded = false;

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

  function setListOpen(modal, open) {
    if (!modal) return;
    const wasOpen = !modal.hidden;
    modal.hidden = !open;
    document.body.classList.toggle("is-menu-admin-open", open);
    if (wasOpen && !open) {
      setEditOpen(false);
      document.dispatchEvent(new CustomEvent("tripenter:menus-changed"));
    }
  }

  function setEditOpen(open) {
    const edit = document.querySelector("[data-menu-edit-modal]");
    if (!edit) return;
    edit.hidden = !open;
    document.body.classList.toggle("is-menu-edit-open", open);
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
        <p class="menu-admin-copy">활성 여부를 바꾸고, 하위 메뉴의 ··· 버튼으로 상세를 편집할 수 있습니다.</p>
        <div class="menu-admin-tree" data-menu-admin-tree aria-live="polite">
          <p class="menu-admin-empty">불러오는 중…</p>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-menu-admin-close]")) setListOpen(modal, false);
      const moreBtn = event.target.closest("[data-menu-admin-more]");
      if (moreBtn) {
        event.preventDefault();
        const id = Number(moreBtn.getAttribute("data-id"));
        openEditDialog(id);
      }
    });
    modal.addEventListener("change", onToggleChange);
    return modal;
  }

  function ensureEditModal() {
    let edit = document.querySelector("[data-menu-edit-modal]");
    if (edit) return edit;

    edit = document.createElement("div");
    edit.className = "menu-edit-modal";
    edit.setAttribute("data-menu-edit-modal", "");
    edit.setAttribute("role", "dialog");
    edit.setAttribute("aria-modal", "true");
    edit.setAttribute("aria-labelledby", "menu-edit-title");
    edit.hidden = true;
    edit.innerHTML = `
      <div class="menu-edit-backdrop" data-menu-edit-close tabindex="-1"></div>
      <div class="menu-edit-panel">
        <div class="menu-edit-head">
          <h2 class="menu-edit-title font-display" id="menu-edit-title">메뉴 편집</h2>
          <button type="button" class="menu-edit-close" data-menu-edit-close aria-label="닫기">×</button>
        </div>
        <form class="menu-edit-form" data-menu-edit-form>
          <input type="hidden" name="id" data-menu-edit-id />
          <label class="menu-edit-field">
            <span>제목</span>
            <input type="text" name="title" data-menu-edit-title maxlength="200" required />
          </label>
          <label class="menu-edit-field">
            <span>장소</span>
            <input type="text" name="place" data-menu-edit-place maxlength="200" required />
          </label>
          <label class="menu-edit-field">
            <span>부제</span>
            <input type="text" name="subtitle" data-menu-edit-subtitle maxlength="200" />
          </label>
          <label class="menu-edit-field">
            <span>지역</span>
            <select name="regionId" data-menu-edit-region>
              <option value="">선택 안 함</option>
            </select>
          </label>
          <div class="menu-edit-field menu-edit-youtube-field">
            <span>영상보기 URL</span>
            <div class="menu-edit-youtube-row">
              <input type="url" name="youtubeUrl" data-menu-edit-youtube placeholder="https://youtu.be/…" autocomplete="off" spellcheck="false" />
              <button type="button" class="menu-edit-youtube-open" data-menu-edit-open-yt disabled>열기</button>
            </div>
          </div>
          <div class="menu-edit-actions">
            <button type="button" class="menu-edit-cancel" data-menu-edit-close>취소</button>
            <button type="submit" class="menu-edit-save">저장</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(edit);

    edit.addEventListener("click", (event) => {
      if (event.target.closest("[data-menu-edit-close]")) {
        setEditOpen(false);
        return;
      }
      if (event.target.closest("[data-menu-edit-open-yt]")) {
        event.preventDefault();
        const input = edit.querySelector("[data-menu-edit-youtube]");
        const url = input ? String(input.value || "").trim() : "";
        if (!url) return;
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });
    edit.addEventListener("input", (event) => {
      if (!event.target.closest("[data-menu-edit-youtube]")) return;
      syncEditOpenButton();
    });
    const form = edit.querySelector("[data-menu-edit-form]");
    if (form) form.addEventListener("submit", onEditSubmit);

    return edit;
  }

  function syncEditOpenButton() {
    const edit = document.querySelector("[data-menu-edit-modal]");
    if (!edit) return;
    const input = edit.querySelector("[data-menu-edit-youtube]");
    const btn = edit.querySelector("[data-menu-edit-open-yt]");
    if (!input || !btn) return;
    btn.disabled = !String(input.value || "").trim();
  }

  function labelFor(node) {
    const title = String(node.title || "").trim();
    const place = String(node.place || "").trim();
    if (node.parentId == null) return title || place || `메뉴 #${node.id}`;
    if (place && place !== title) return place;
    return title || place || `메뉴 #${node.id}`;
  }

  function rememberNodes(menus) {
    nodeById.clear();
    const stack = Array.isArray(menus) ? menus.slice() : [];
    while (stack.length) {
      const node = stack.shift();
      if (!node) continue;
      nodeById.set(Number(node.id), node);
      if (Array.isArray(node.children) && node.children.length) {
        stack.push(...node.children);
      }
    }
  }

  function renderNode(node, depth) {
    const children = Array.isArray(node.children) ? node.children : [];
    const hasKids = children.length > 0;
    const subtitle = node.subtitle ? String(node.subtitle).trim() : "";
    const folder = node.folder ? String(node.folder).trim() : "";
    const meta = [subtitle, folder].filter(Boolean).join(" · ");
    const checked = node.isActive ? " checked" : "";
    const inactiveClass = node.isActive ? "" : " is-inactive";
    const isRoot = node.parentId == null;
    const moreHtml = isRoot
      ? ""
      : `<button type="button" class="menu-admin-more" data-menu-admin-more data-id="${Number(node.id)}" aria-label="메뉴 편집">···</button>`;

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
          <div class="menu-admin-row-actions">
            <label class="menu-admin-switch">
              <input type="checkbox" data-menu-admin-active data-id="${Number(node.id)}"${checked} />
              <span class="menu-admin-switch-ui" aria-hidden="true"></span>
              <span class="menu-admin-switch-text">${node.isActive ? "활성" : "비활성"}</span>
            </label>
            ${moreHtml}
          </div>
        </div>
        ${kidsHtml}
      </li>
    `;
  }

  function renderTree(menus) {
    const mount = document.querySelector("[data-menu-admin-tree]");
    if (!mount) return;
    rememberNodes(menus);
    if (!Array.isArray(menus) || !menus.length) {
      mount.innerHTML = `<p class="menu-admin-empty">등록된 메뉴가 없습니다.</p>`;
      return;
    }
    mount.innerHTML = `<ul class="menu-admin-roots" role="tree">${menus
      .map((node) => renderNode(node, 0))
      .join("")}</ul>`;
  }

  async function loadRegions() {
    if (regionsLoaded && regionOptions.length) return regionOptions;
    const res = await fetch(restUrl("admin/menu/regions"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.error || `regions ${res.status}`);
    }
    const data = await res.json();
    regionOptions = Array.isArray(data.regions) ? data.regions : [];
    regionsLoaded = true;
    return regionOptions;
  }

  function fillRegionSelect(select, selectedId) {
    if (!select) return;
    const selected = selectedId == null || selectedId === "" ? "" : String(selectedId);
    const options = [`<option value="">선택 안 함</option>`].concat(
      regionOptions.map((r) => {
        const id = Number(r.id);
        const name = String(r.name || "").trim();
        const code = String(r.map_code || "").trim();
        const label = code ? `${name} (${code})` : name;
        const sel = String(id) === selected ? " selected" : "";
        return `<option value="${id}"${sel}>${escapeHtml(label)}</option>`;
      })
    );
    select.innerHTML = options.join("");
  }

  async function openEditDialog(id) {
    const node = nodeById.get(Number(id));
    if (!node || node.parentId == null) return;
    const edit = ensureEditModal();
    try {
      await loadRegions();
    } catch (err) {
      console.error("regions load:", err);
      alert(err.message || "지역 목록을 불러오지 못했습니다.");
      return;
    }

    const idInput = edit.querySelector("[data-menu-edit-id]");
    const titleInput = edit.querySelector("[data-menu-edit-title]");
    const placeInput = edit.querySelector("[data-menu-edit-place]");
    const subtitleInput = edit.querySelector("[data-menu-edit-subtitle]");
    const regionSelect = edit.querySelector("[data-menu-edit-region]");
    const youtubeInput = edit.querySelector("[data-menu-edit-youtube]");

    if (idInput) idInput.value = String(node.id);
    if (titleInput) titleInput.value = String(node.title || "");
    if (placeInput) placeInput.value = String(node.place || "");
    if (subtitleInput) subtitleInput.value = node.subtitle ? String(node.subtitle) : "";
    fillRegionSelect(regionSelect, node.regionId == null ? "" : node.regionId);
    if (youtubeInput) youtubeInput.value = node.youtubeUrl ? String(node.youtubeUrl) : "";
    syncEditOpenButton();
    setEditOpen(true);
    if (titleInput) titleInput.focus();
  }

  async function onEditSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const id = Number(form.querySelector("[data-menu-edit-id]")?.value);
    const title = String(form.querySelector("[data-menu-edit-title]")?.value || "").trim();
    const place = String(form.querySelector("[data-menu-edit-place]")?.value || "").trim();
    const subtitle = String(form.querySelector("[data-menu-edit-subtitle]")?.value || "").trim();
    const regionRaw = String(form.querySelector("[data-menu-edit-region]")?.value || "").trim();
    const youtubeUrl = String(form.querySelector("[data-menu-edit-youtube]")?.value || "").trim();
    if (!id || !title || !place) {
      alert("제목과 장소는 필수입니다.");
      return;
    }
    const body = {
      id,
      title,
      place,
      subtitle,
      youtubeUrl,
      regionId: regionRaw ? Number(regionRaw) : null,
    };
    const saveBtn = form.querySelector(".menu-edit-save");
    if (saveBtn) saveBtn.disabled = true;
    try {
      const res = await fetch(restUrl("admin/menu/update"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.error || `update ${res.status}`);
      }
      setEditOpen(false);
      await loadTree();
    } catch (err) {
      console.error("menu update:", err);
      alert(err.message || "메뉴 저장에 실패했습니다.");
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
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
      const node = nodeById.get(id);
      if (node) node.isActive = next;
    } catch (err) {
      console.error("menu active toggle:", err);
      input.checked = !next;
      alert(err.message || "활성 상태 변경에 실패했습니다.");
    } finally {
      input.disabled = false;
    }
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const edit = document.querySelector("[data-menu-edit-modal]");
    if (edit && !edit.hidden) {
      setEditOpen(false);
      return;
    }
    const modal = document.querySelector("[data-menu-admin-modal]");
    if (modal && !modal.hidden) setListOpen(modal, false);
  });

  async function open() {
    const modal = ensureModal();
    ensureEditModal();
    setListOpen(modal, true);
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
