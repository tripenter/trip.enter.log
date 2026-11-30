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

  const showDiscover = (label, info, key) => {
    if (!discoverCard || !info) return;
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

  // Zone drift + sonar outline sync
  const bridge = () => {
    const d = zone.getDrift();
    fish.setZoneDrift(d.x, d.y);
    fish.applySonar(zone.getSonars());
    requestAnimationFrame(bridge);
  };
  requestAnimationFrame(bridge);

  syncDepthUi();

  waterCanvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      water.scrollDepth(event.deltaY);
      syncDepthUi();
    },
    { passive: false }
  );

  // Touch / drag on the depth tower (PC wheel still works on the canvas)
  if (depthGauge) {
    let depthDragging = false;
    let depthPointerId = null;

    const endDepthDrag = (event) => {
      if (!depthDragging) return;
      if (depthPointerId != null && event.pointerId !== depthPointerId) return;
      depthDragging = false;
      depthPointerId = null;
      depthGauge.classList.remove("is-dragging");
      try {
        if (event.pointerId != null) depthGauge.releasePointerCapture(event.pointerId);
      } catch (_) {
        /* already released */
      }
    };

    depthGauge.addEventListener("pointerdown", (event) => {
      if (event.button != null && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      depthDragging = true;
      depthPointerId = event.pointerId;
      depthGauge.classList.add("is-dragging");
      try {
        depthGauge.setPointerCapture(event.pointerId);
      } catch (_) {
        /* ignore */
      }
      applyDepthFromPointer(event.clientY);
    });

    depthGauge.addEventListener("pointermove", (event) => {
      if (!depthDragging || event.pointerId !== depthPointerId) return;
      event.preventDefault();
      applyDepthFromPointer(event.clientY);
    });

    depthGauge.addEventListener("pointerup", endDepthDrag);
    depthGauge.addEventListener("pointercancel", endDepthDrag);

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

    depthGauge.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        water.scrollDepth(event.deltaY);
        syncDepthUi();
      },
      { passive: false }
    );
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
