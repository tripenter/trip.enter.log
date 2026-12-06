import { InteractionManager } from "./core/interaction-manager.js";
import { WaterRippleEngine } from "./engines/water-ripple.js";
import { FishEngine } from "./engines/fish-engine.js";
import { ExploreEngine } from "./engines/explore-engine.js";
import { ZoneEngine } from "./engines/zone-engine.js";

const CLICK_FISH_INFO = {
  mackerel: { title: "고등어 무리", body: "동해 표층~중층에서 무리지어 헤엄치는 대표 어종입니다." },
  snapper: { title: "도미류", body: "따뜻한 연안암초 부근에서 자주 관찰됩니다." },
  yellowtail: { title: "방어·부시리 무리", body: "유영력이 강한 중대형 어류로 빠른 움직임이 특징입니다." },
  flat: { title: "가자미류", body: "해저 바닥에 몸을 밀착시키는 저서성 어류입니다." },
  angel: { title: "자리돔류", body: "암초 주변에 머무르며 작은 몸집으로 민첩하게 움직입니다." },
  needle: { title: "학공치류", body: "가늘고 긴 몸체로 표층 근처를 빠르게 가로지릅니다." },
  grouper: { title: "우럭·농어류", body: "바위틈과 해조류 지대에 잘 어울리는 연안 어류입니다." },
  damsel: { title: "자리돔·나비고기류", body: "밝은 무늬로 암초 주변을 맴도는 소형 어류입니다." },
};

function boot() {
  const waterCanvas = document.getElementById("water-canvas");
  const zoneCanvas = document.getElementById("zone-canvas");
  const fishCanvas = document.getElementById("fish-canvas");
  const exploreCanvas = document.getElementById("explore-canvas");
  if (!waterCanvas || !zoneCanvas || !fishCanvas || !exploreCanvas) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const water = new WaterRippleEngine(waterCanvas, { reducedMotion });
  const fish = new FishEngine(fishCanvas, { reducedMotion });
  const zone = new ZoneEngine(zoneCanvas, {
    reducedMotion,
    hudEl: document.querySelector("[data-zone-hud]"),
  });
  const discoverCard = document.querySelector("[data-discover-card]");
  const explore = new ExploreEngine(exploreCanvas, {
    reducedMotion,
    fishEngine: fish,
    infoEl: discoverCard,
    trashCountEl: document.querySelector("[data-trash-count]"),
  });
  const input = new InteractionManager(waterCanvas);

  const mapTo = (target, x, y) => {
    const sx = target.width / Math.max(waterCanvas.width, 1);
    const sy = target.height / Math.max(waterCanvas.height, 1);
    return { x: x * sx, y: y * sy };
  };

  const isPortraitViewport = () => window.innerWidth < window.innerHeight;

  const showDiscover = (label, info, key) => {
    if (!discoverCard || !info) return;
    if (isPortraitViewport()) {
      discoverCard.hidden = true;
      return;
    }
    discoverCard.hidden = false;
    discoverCard.setAttribute("data-key", key || info.title);
    const lab = discoverCard.querySelector("[data-discover-label]");
    const title = discoverCard.querySelector("[data-discover-title]");
    const body = discoverCard.querySelector("[data-discover-body]");
    if (lab) lab.textContent = label;
    if (title) title.textContent = info.title;
    if (body) body.textContent = info.body;
  };

  input.on("move", ({ x, y, speed }) => {
    water.trail(x, y, speed);
    const pf = mapTo(fishCanvas, x, y);
    fish.setPointer(pf.x, pf.y, speed * Math.max(sxSafe(waterCanvas, fishCanvas), 1), true);
    const pz = mapTo(zoneCanvas, x, y);
    zone.setPointer(pz.x, pz.y, true);
    const pe = mapTo(exploreCanvas, x, y);
    explore.setPointer(pe.x, pe.y, true);
  });

  input.on("down", ({ x, y }) => {
    water.splash(x, y);
    const pf = mapTo(fishCanvas, x, y);
    // Haemire on stage: click steers the ROV only (no fish gather)
    if (!explore.isHaemirePresent()) {
      fish.gatherAt(pf.x, pf.y);
    }
    const pz = mapTo(zoneCanvas, x, y);
    zone.pulseAt(pz.x, pz.y);
    // Depth 0–60%: whale passes through the tap point
    if (zone.depth <= 0.6) {
      zone.summonWhaleAt(pz.x, pz.y);
    }
    const pe = mapTo(exploreCanvas, x, y);
    explore.goTo(pe.x, pe.y);

    // ZONE 02: click fish for info
    const z = zone.getZone();
    if (z.id === "shallow" || z.id === "surface") {
      const near = fish.pickNear(pf.x, pf.y, 56);
      if (near?.species) {
        const info = CLICK_FISH_INFO[near.species.id] || {
          title: "해양 생물",
          body: "동해 연안·중층에서 관찰될 수 있는 어류 무리입니다.",
        };
        showDiscover("생물 정보", info, `click-${near.species.id}`);
      }
    }
  });

  input.on("leave", () => {
    fish.clearPointer();
    zone.clearPointer();
    explore.clearPointer();
  });

  water.setDepth(0);
  fish.syncDepth(0);
  zone.setDepth(0);
  explore.setDepth(0);
  const depthPct = document.querySelector("[data-depth-pct]");
  const depthGauge = document.querySelector("[data-depth-gauge]");
  const depthRail = document.querySelector("[data-depth-rail]");
  const depthMarker = document.querySelector("[data-depth-marker]");
  const zoneHud = document.querySelector("[data-zone-hud]");

  const syncZoneHudPosition = () => {
    if (!zoneHud) return;
    if (isPortraitViewport()) {
      zoneHud.style.left = "";
      zoneHud.style.top = "";
      zoneHud.style.transform = "";
      return;
    }
    if (!depthMarker) return;
    const badge = depthMarker.querySelector(".depth-marker__badge") || depthMarker;
    const rect = badge.getBoundingClientRect();
    const gap = 8;
    const hudW = zoneHud.offsetWidth || 0;
    zoneHud.style.left = `${Math.max(8, rect.left - hudW - gap)}px`;
    zoneHud.style.top = `${rect.top + rect.height / 2}px`;
    zoneHud.style.transform = "translateY(-50%)";
  };

  const syncDepthUi = () => {
    const pct = Math.round(water.depth * 100);
    if (depthPct) {
      depthPct.textContent = `${pct}%`;
    }
    if (depthMarker) {
      depthMarker.style.top = `${30 + water.depth * 60}%`;
    }
    if (depthGauge) {
      depthGauge.style.setProperty("--depth-ui", String(water.depth));
      depthGauge.setAttribute("aria-valuenow", String(pct));
      depthGauge.setAttribute("aria-valuetext", `수심 ${pct}%`);
    }
    document.documentElement.style.setProperty("--depth-ui", String(water.depth));
    fish.syncDepth(water.depth);
    zone.setDepth(water.depth);
    explore.setDepth(water.depth);
    const z = zone.getZone();
    fish.setZoneSpecies(z.species);
    syncZoneHudPosition();
  };

  const depthFromClientY = (clientY) => {
    const rail = depthRail || depthGauge;
    if (!rail) return water.depth;
    const rect = rail.getBoundingClientRect();
    if (rect.height <= 0) return water.depth;
    const pct = ((clientY - rect.top) / rect.height) * 100;
    // marker top = 30% + depth*60% → depth 0 at 30%, 1 at 90%
    return Math.max(0, Math.min(1, (pct - 30) / 60));
  };

  const applyDepthFromPointer = (clientY) => {
    water.setDepth(depthFromClientY(clientY));
    syncDepthUi();
  };

  const clickHint = document.querySelector("[data-lab-click-hint]");
  let lastClickHintHaemire = null;
  const syncClickHint = () => {
    if (!clickHint) return;
    const haemireOn = explore.isHaemirePresent();
    if (haemireOn === lastClickHintHaemire) return;
    lastClickHintHaemire = haemireOn;
    clickHint.textContent = haemireOn ? "탐사정을 조종해요." : "물고기를 불러보세요.";
  };

  // Zone drift + sonar outline sync
  const bridge = () => {
    const d = zone.getDrift();
    fish.setZoneDrift(d.x, d.y);
    fish.applySonar(zone.getSonars());
    syncClickHint();
    if (!isPortraitViewport()) syncZoneHudPosition();
    requestAnimationFrame(bridge);
  };
  requestAnimationFrame(bridge);

  syncDepthUi();

  window.addEventListener("resize", () => {
    if (discoverCard && isPortraitViewport()) {
      discoverCard.hidden = true;
    }
    syncZoneHudPosition();
  });

  waterCanvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      water.scrollDepth(event.deltaY);
      syncDepthUi();
    },
    { passive: false }
  );

  // Depth changes only by swiping the depth marker (not by tapping the tower)
  const depthHandle = depthMarker || depthGauge;
  if (depthHandle && depthGauge) {
    let depthDragging = false;
    let depthArmed = false;
    let depthPointerId = null;
    let depthStartY = 0;
    const DEPTH_DRAG_THRESHOLD_PX = 8;

    const endDepthDrag = (event) => {
      if (depthPointerId != null && event.pointerId !== depthPointerId) return;
      depthDragging = false;
      depthArmed = false;
      depthPointerId = null;
      depthGauge.classList.remove("is-dragging");
      try {
        if (event.pointerId != null) depthHandle.releasePointerCapture(event.pointerId);
      } catch (_) {
        /* already released */
      }
    };

    depthHandle.addEventListener("pointerdown", (event) => {
      if (event.button != null && event.button !== 0) return;
      // Only the marker handle — ignore tower body clicks
      if (!event.target || !event.target.closest || !event.target.closest("[data-depth-marker]")) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      depthArmed = true;
      depthDragging = false;
      depthPointerId = event.pointerId;
      depthStartY = event.clientY;
      try {
        depthHandle.setPointerCapture(event.pointerId);
      } catch (_) {
        /* ignore */
      }
    });

    depthHandle.addEventListener("pointermove", (event) => {
      if (!depthArmed || event.pointerId !== depthPointerId) return;
      event.preventDefault();
      if (!depthDragging) {
        if (Math.abs(event.clientY - depthStartY) < DEPTH_DRAG_THRESHOLD_PX) return;
        depthDragging = true;
        depthGauge.classList.add("is-dragging");
      }
      applyDepthFromPointer(event.clientY);
    });

    depthHandle.addEventListener("pointerup", endDepthDrag);
    depthHandle.addEventListener("pointercancel", endDepthDrag);

    depthGauge.addEventListener("keydown", (event) => {
      let next = null;
      if (event.key === "ArrowDown" || event.key === "PageDown") next = water.depth + 0.05;
      else if (event.key === "ArrowUp" || event.key === "PageUp") next = water.depth - 0.05;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = 1;
      if (next == null) return;
      event.preventDefault();
      water.setDepth(next);
      syncDepthUi();
    });
  }

  water.start();
  zone.start();
  fish.start();
  explore.start();

  water.splash(waterCanvas.width * 0.5, waterCanvas.height * 0.45);

  window.__belowRipple = {
    water,
    fish,
    zone,
    explore,
    input,
    splash: (nx = 0.5, ny = 0.5) => {
      water.splash(waterCanvas.width * nx, waterCanvas.height * ny);
    },
    gather: (nx = 0.5, ny = 0.5) => {
      fish.gatherAt(fishCanvas.width * nx, fishCanvas.height * ny);
    },
    energy: () => water.energy(),
    setDepth: (v) => {
      water.setDepth(v);
      syncDepthUi();
    },
  };
}

function sxSafe(a, b) {
  return b.width / Math.max(a.width, 1);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
