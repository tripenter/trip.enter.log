import { InteractionManager } from "./core/interaction-manager.js";
import { WaterRippleEngine } from "./engines/water-ripple.js";
import { FishEngine } from "./engines/fish-engine.js";

function boot() {
  const waterCanvas = document.getElementById("water-canvas");
  const fishCanvas = document.getElementById("fish-canvas");
  if (!waterCanvas || !fishCanvas) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const water = new WaterRippleEngine(waterCanvas, { reducedMotion });
  const fish = new FishEngine(fishCanvas, { reducedMotion });
  const input = new InteractionManager(waterCanvas);

  // Map water-canvas coords → fish-canvas coords (same CSS box, may differ DPR briefly)
  const toFish = (x, y) => {
    const sx = fishCanvas.width / Math.max(waterCanvas.width, 1);
    const sy = fishCanvas.height / Math.max(waterCanvas.height, 1);
    return { x: x * sx, y: y * sy };
  };

  input.on("move", ({ x, y, speed }) => {
    water.trail(x, y, speed);
    const p = toFish(x, y);
    fish.setPointer(p.x, p.y, speed * Math.max(sxSafe(waterCanvas, fishCanvas), 1), true);
  });

  input.on("down", ({ x, y }) => {
    water.splash(x, y);
    const p = toFish(x, y);
    fish.gatherAt(p.x, p.y);
  });

  input.on("leave", () => {
    fish.clearPointer();
  });

  water.setDepth(0);
  fish.syncDepth(0);
  const fishLabel = document.querySelector("[data-fish-label]");
  const depthPct = document.querySelector("[data-depth-pct]");
  const depthGauge = document.querySelector("[data-depth-gauge]");
  const depthMarker = document.querySelector("[data-depth-marker]");
  const syncDepthUi = () => {
    const pct = Math.round(water.depth * 100);
    if (fishLabel) {
      fishLabel.textContent = `물고기 ${fish.fishes.length}마리`;
    }
    if (depthPct) {
      depthPct.textContent = `${pct}%`;
    }
    if (depthMarker) {
      // Tower-local: 30% at depth 0 → 90% at depth 1 (stop 10% above foot)
      depthMarker.style.top = `${30 + water.depth * 60}%`;
    }
    if (depthGauge) {
      depthGauge.style.setProperty("--depth-ui", String(water.depth));
      depthGauge.setAttribute("aria-valuenow", String(pct));
    }
    document.documentElement.style.setProperty("--depth-ui", String(water.depth));
    fish.syncDepth(water.depth);
  };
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

  water.start();
  fish.start();

  water.splash(waterCanvas.width * 0.5, waterCanvas.height * 0.45);

  window.__belowRipple = {
    water,
    fish,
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
