/**
 * 앱 공개 경로 prefix.
 * 운영(https://pm6.co.kr/trip/…)에서는 "/trip", 로컬(:8888 루트)에서는 "".
 * API는 `${base}/rest/...` (운영: /trip/rest/..., 로컬: /rest/...).
 */
(() => {
  const PROD_BASE = "/trip";

  function normalize(base) {
    const raw = String(base || "").trim();
    if (!raw || raw === "/") return "";
    const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
    return withSlash.replace(/\/+$/, "");
  }

  function isLocalHost(host) {
    const h = String(host || "").toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  }

  function detectBase() {
    if (typeof window.__TRIP_ENTER_BASE__ === "string") {
      return normalize(window.__TRIP_ENTER_BASE__);
    }
    const path = window.location.pathname || "";
    if (path === PROD_BASE || path.startsWith(`${PROD_BASE}/`)) return PROD_BASE;
    const host = (window.location.hostname || "").toLowerCase();
    // 로컬 개발(:8888)만 루트, 그 외(pm6 등)는 항상 /trip
    if (isLocalHost(host)) return "";
    return PROD_BASE;
  }

  function path(input) {
    const raw = String(input == null ? "" : input);
    if (!raw || raw === "#") return raw;
    if (/^(https?:|mailto:|tel:|javascript:)/i.test(raw)) return raw;
    const base = detectBase();
    const cleaned = raw.replace(/^\/+/, "");
    if (!cleaned) return base ? `${base}/` : "/";
    return `${base}/${cleaned}`.replace(/\/{2,}/g, "/");
  }

  /** /rest/... API 경로 (운영에서는 /trip/rest/...) */
  function rest(input) {
    let cleaned = String(input == null ? "" : input).replace(/^\/+/, "");
    if (cleaned.startsWith("rest/")) cleaned = cleaned.slice(5);
    cleaned = cleaned.replace(/^\/+/, "");
    const base = detectBase();
    if (!cleaned) return base ? `${base}/rest/` : "/rest/";
    return `${base}/rest/${cleaned}`.replace(/\/{2,}/g, "/");
  }

  function strip(pathname) {
    const base = detectBase();
    const p = String(pathname || "");
    if (!base) return p || "/";
    if (p === base) return "/";
    if (p.startsWith(`${base}/`)) {
      const restPart = p.slice(base.length);
      return restPart || "/";
    }
    return p || "/";
  }

  window.TripEnterBase = {
    get: detectBase,
    path,
    rest,
    strip,
  };
})();