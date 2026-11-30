/**
 * Background fish school with varied species silhouettes.
 * - Move: flee pointer trail
 * - Click: gather at point for 1–3s, then scatter
 */

const STATES = {
  SWIMMING: "SWIMMING",
  ESCAPING: "ESCAPING",
  GATHERING: "GATHERING",
  SCATTERING: "SCATTERING",
  ENTERING: "ENTERING",
  EXITING: "EXITING",
};

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/** Stylized East-sea-inspired species (illustrative, not photo-traced). */
const SPECIES = [
  {
    id: "mackerel",
    weight: 2.2,
    size: [14, 24],
    body: 0.38,
    colors: ["#3d7ea6", "#5fa8c9", "#d8eef7"],
    belly: "#e8f4fa",
    pattern: "bars",
    fins: "fork",
  },
  {
    id: "snapper",
    weight: 1.6,
    size: [16, 26],
    body: 0.5,
    colors: ["#c45c4a", "#e07a5f", "#f0b7a4"],
    belly: "#f7e6dc",
    pattern: "blush",
    fins: "fan",
  },
  {
    id: "yellowtail",
    weight: 1.8,
    size: [18, 30],
    body: 0.34,
    colors: ["#2f6b6a", "#4f9a88", "#d4c45a"],
    belly: "#f2ecbf",
    pattern: "stripe",
    fins: "fork",
  },
  {
    id: "flat",
    weight: 1.1,
    size: [18, 28],
    body: 0.62,
    colors: ["#8a7a55", "#b8a678", "#d9cba2"],
    belly: "#efe6cf",
    pattern: "spots",
    fins: "round",
  },
  {
    id: "angel",
    weight: 1.2,
    size: [12, 20],
    body: 0.78,
    colors: ["#f2f0e4", "#f7d56a", "#2b2b2b"],
    belly: "#fff8e8",
    pattern: "bands",
    fins: "tall",
  },
  {
    id: "needle",
    weight: 1.3,
    size: [16, 28],
    body: 0.22,
    colors: ["#5f8f7a", "#8fbfa6", "#cfe8da"],
    belly: "#e7f5ee",
    pattern: "none",
    fins: "slim",
  },
  {
    id: "grouper",
    weight: 1.4,
    size: [20, 32],
    body: 0.55,
    colors: ["#4a5d4e", "#6f856f", "#a3b89a"],
    belly: "#d7e0cf",
    pattern: "blotches",
    fins: "fan",
  },
  {
    id: "damsel",
    weight: 1.5,
    size: [10, 16],
    body: 0.55,
    colors: ["#2f5db3", "#4f7fd6", "#f2f5ff"],
    belly: "#dce7ff",
    pattern: "none",
    fins: "round",
  },
];

function pickSpecies(preferIds = null) {
  let pool = SPECIES;
  if (preferIds && preferIds.length) {
    const filtered = SPECIES.filter((sp) => preferIds.includes(sp.id));
    if (filtered.length) pool = filtered;
  }
  const total = pool.reduce((s, sp) => s + sp.weight, 0);
  let r = Math.random() * total;
  for (const sp of pool) {
    r -= sp.weight;
    if (r <= 0) return sp;
  }
  return pool[0];
}

function lerpColor(a, b, t) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  const r = Math.round(pa.r + (pb.r - pa.r) * t);
  const g = Math.round(pa.g + (pb.g - pa.g) * t);
  const bl = Math.round(pa.b + (pb.b - pa.b) * t);
  return `rgb(${r},${g},${bl})`;
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export class FishEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ reducedMotion?: boolean, count?: number }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reducedMotion = Boolean(options.reducedMotion);
    // Depth 0%: 5–10 fish (reduced-motion: fewer)
    this.baseCount = this.reducedMotion ? randInt(5, 7) : randInt(5, 10);
    /** @type {number[]} wave size unlocked at each 5% depth tier (index 1 = 5%) */
    this.waveCounts = [this.baseCount];
    this.unlockedTier = 0;

    this.fishes = [];
    this.pointer = { x: 0, y: 0, speed: 0, active: false };
    this.gatherUntil = 0;
    this.gatherTarget = null;
    this.raf = 0;
    this.running = false;
    this._last = 0;
    /** @type {{ x: number, y: number }} */
    this.zoneDrift = { x: 0, y: 0 };
    /** @type {string[] | null} preferred species ids for current zone */
    this.zoneSpecies = null;

    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
    this.resize();
    this.spawn();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this.update(dt, now);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  destroy() {
    this.stop();
    window.removeEventListener("resize", this.resize);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(cssW * dpr));
    this.canvas.height = Math.max(1, Math.floor(cssH * dpr));
  }

  spawn() {
    this.fishes = [];
    this.waveCounts = [this.baseCount];
    this.unlockedTier = 0;
    for (let i = 0; i < this.baseCount; i += 1) {
      this.fishes.push(this.createFish({ wave: 0, mode: "inside" }));
    }
  }

  /**
   * @param {{ wave?: number, mode?: "inside" | "enter" | "exit" }} [opts]
   */
  setZoneDrift(x, y) {
    this.zoneDrift.x = x;
    this.zoneDrift.y = y;
  }

  setZoneSpecies(ids) {
    this.zoneSpecies = Array.isArray(ids) && ids.length ? ids : null;
  }

  /**
   * Nearest fish within radius (canvas px), or null.
   */
  pickNear(x, y, radius = 48) {
    let best = null;
    let bestD = radius * radius;
    for (const f of this.fishes) {
      if (f.alpha < 0.35 || f.state === STATES.EXITING) continue;
      const d = (f.x - x) ** 2 + (f.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  createFish(opts = {}) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const species = pickSpecies(this.zoneSpecies);
    const size =
      (species.size[0] + Math.random() * (species.size[1] - species.size[0])) * 1.2;
    const speed = 35 + Math.random() * 75;
    const mode = opts.mode || "inside";
    const wave = opts.wave ?? 0;

    let x;
    let y;
    let vx;
    let vy;
    let state = STATES.SWIMMING;

    if (mode === "inside") {
      const angle = Math.random() * Math.PI * 2;
      x = Math.random() * w;
      y = Math.random() * h;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
    } else {
      // Spawn just outside a random edge; cruise inward at normal swim speed
      const edge = Math.floor(Math.random() * 4);
      const margin = 24 + Math.random() * 48;
      const cruise = 40 + Math.random() * 70; // same band as on-screen fish
      const drift = (Math.random() - 0.5) * 28;
      if (edge === 0) {
        x = -margin;
        y = Math.random() * h;
        vx = cruise;
        vy = drift;
      } else if (edge === 1) {
        x = w + margin;
        y = Math.random() * h;
        vx = -cruise;
        vy = drift;
      } else if (edge === 2) {
        x = Math.random() * w;
        y = -margin;
        vx = drift;
        vy = cruise;
      } else {
        x = Math.random() * w;
        y = h + margin;
        vx = drift;
        vy = -cruise;
      }
      state = mode === "exit" ? STATES.EXITING : STATES.ENTERING;
    }

    return {
      x,
      y,
      vx,
      vy,
      size,
      phase: Math.random() * Math.PI * 2,
      wagAmp: 0.18 + Math.random() * 0.16,
      alpha: 0.72 + Math.random() * 0.22,
      species,
      shade: Math.random(),
      state,
      wave,
      scatterVx: 0,
      scatterVy: 0,
      enterTimer: mode === "enter" ? 2.5 + Math.random() * 2.5 : 0,
      outlineUntil: 0,
    };
  }

  /**
   * Sonar ring expansion: fish crossing the ring get a brief cyan outline.
   * @param {{ x: number, y: number, r: number, prevR: number }[]} sonars
   */
  applySonar(sonars) {
    if (!sonars?.length) return;
    const now = performance.now();
    for (const s of sonars) {
      for (const f of this.fishes) {
        if (f.state === STATES.EXITING) continue;
        const dist = Math.hypot(f.x - s.x, f.y - s.y);
        if (dist >= s.prevR && dist <= s.r + f.size * 0.6) {
          f.outlineUntil = now + 700 + Math.random() * 400;
        }
      }
    }
  }

  /**
   * Sync school size to UI depth 0..1.
   * Every +5% unlocks 7–12 fish entering from off-screen.
   */
  syncDepth(depth01) {
    const pct = Math.max(0, Math.min(100, Math.round(depth01 * 100)));
    const tiers = Math.floor(pct / 5); // 0 at 0–4%, 20 at 100%

    while (this.unlockedTier < tiers) {
      this.unlockedTier += 1;
      const n = this.reducedMotion ? randInt(4, 6) : randInt(4, 8);
      this.waveCounts[this.unlockedTier] = n;
      for (let i = 0; i < n; i += 1) {
        this.fishes.push(this.createFish({ wave: this.unlockedTier, mode: "enter" }));
      }
    }

    while (this.unlockedTier > tiers) {
      const wave = this.unlockedTier;
      const n = this.waveCounts[wave] || 0;
      let marked = 0;
      for (let i = this.fishes.length - 1; i >= 0 && marked < n; i -= 1) {
        const f = this.fishes[i];
        if (f.wave !== wave || f.state === STATES.EXITING) continue;
        this.beginExit(f);
        marked += 1;
      }
      this.waveCounts[wave] = 0;
      this.unlockedTier -= 1;
    }
  }

  beginExit(f) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const edge = Math.floor(Math.random() * 4);
    let tx;
    let ty;
    if (edge === 0) {
      tx = -80;
      ty = f.y;
    } else if (edge === 1) {
      tx = w + 80;
      ty = f.y;
    } else if (edge === 2) {
      tx = f.x;
      ty = -80;
    } else {
      tx = f.x;
      ty = h + 80;
    }
    const dx = tx - f.x;
    const dy = ty - f.y;
    const dist = Math.hypot(dx, dy) || 1;
    const spd = 45 + Math.random() * 65; // match normal cruise, not a rush
    f.vx = (dx / dist) * spd;
    f.vy = (dy / dist) * spd;
    f.state = STATES.EXITING;
  }

  setPointer(x, y, speed, active = true) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.speed = speed;
    this.pointer.active = active;
  }

  clearPointer() {
    this.pointer.active = false;
    this.pointer.speed = 0;
  }

  gatherAt(x, y) {
    const holdMs = 1000 + Math.random() * 2000;
    this.gatherTarget = { x, y };
    this.gatherUntil = performance.now() + holdMs;
    this.fishes.forEach((f) => {
      f.state = STATES.GATHERING;
    });
  }

  update(dt, now) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const gathering = this.gatherTarget && now < this.gatherUntil;

    if (this.gatherTarget && now >= this.gatherUntil) {
      this.fishes.forEach((f) => {
        const angle = Math.random() * Math.PI * 2;
        const burst = 180 + Math.random() * 220;
        f.scatterVx = Math.cos(angle) * burst;
        f.scatterVy = Math.sin(angle) * burst;
        f.vx = f.scatterVx;
        f.vy = f.scatterVy;
        f.state = STATES.SCATTERING;
      });
      this.gatherTarget = null;
      this.gatherUntil = 0;
    }

    const fleeRadius = 120 + this.pointer.speed * 2;
    const fleeRadius2 = fleeRadius * fleeRadius;

    for (let i = this.fishes.length - 1; i >= 0; i -= 1) {
      const f = this.fishes[i];
      f.phase += dt * 8;

      if (f.state === STATES.EXITING) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        const m = 100;
        if (f.x < -m || f.x > w + m || f.y < -m || f.y > h + m) {
          this.fishes.splice(i, 1);
        }
        continue;
      }

      if (f.state === STATES.ENTERING) {
        f.enterTimer -= dt;
        // Keep cruise speed like regular swim (no rush toward center)
        f.vx += (Math.sin(f.phase * 0.7) * 18 - f.vx * 0.04) * dt;
        f.vy += (Math.cos(f.phase * 0.55) * 14 - f.vy * 0.04) * dt;
        const spd = Math.hypot(f.vx, f.vy) || 1;
        const target = 45 + Math.min(50, Math.abs(Math.sin(f.phase)) * 40);
        f.vx = (f.vx / spd) * target;
        f.vy = (f.vy / spd) * target;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (
          f.enterTimer <= 0 &&
          f.x > 48 &&
          f.x < w - 48 &&
          f.y > 48 &&
          f.y < h - 48
        ) {
          f.state = STATES.SWIMMING;
        }
        continue;
      }

      if (gathering && this.gatherTarget) {
        f.state = STATES.GATHERING;
        const dx = this.gatherTarget.x - f.x;
        const dy = this.gatherTarget.y - f.y;
        const dist = Math.hypot(dx, dy) || 1;
        const desired = Math.min(220, 40 + dist * 1.2);
        const jitter = Math.sin(f.phase + dist * 0.02) * 28;
        f.vx += ((dx / dist) * desired - f.vx) * 2.4 * dt;
        f.vy += ((dy / dist) * desired - f.vy) * 2.4 * dt;
        f.vx += (-dy / dist) * jitter * dt;
        f.vy += (dx / dist) * jitter * dt;
      } else if (f.state === STATES.SCATTERING) {
        f.vx *= 1 - 1.6 * dt;
        f.vy *= 1 - 1.6 * dt;
        if (Math.hypot(f.vx, f.vy) < 55) f.state = STATES.SWIMMING;
      } else {
        f.vx += (Math.sin(f.phase * 0.7) * 35 - f.vx * 0.08) * dt;
        f.vy += (Math.cos(f.phase * 0.55) * 28 - f.vy * 0.08) * dt;

        if (this.pointer.active) {
          const dx = f.x - this.pointer.x;
          const dy = f.y - this.pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < fleeRadius2 && d2 > 1) {
            f.state = STATES.ESCAPING;
            const dist = Math.sqrt(d2);
            const force = (1 - dist / fleeRadius) * (140 + this.pointer.speed * 8);
            f.vx += (dx / dist) * force * dt * 3.2;
            f.vy += (dy / dist) * force * dt * 3.2;
          } else if (f.state === STATES.ESCAPING) {
            f.state = STATES.SWIMMING;
          }
        } else if (f.state === STATES.ESCAPING) {
          f.state = STATES.SWIMMING;
        }

        const spd = Math.hypot(f.vx, f.vy);
        const max = f.state === STATES.ESCAPING ? 320 : 140;
        const min = 35;
        if (spd > max) {
          f.vx = (f.vx / spd) * max;
          f.vy = (f.vy / spd) * max;
        } else if (spd < min && f.state === STATES.SWIMMING) {
          const a = Math.atan2(f.vy, f.vx);
          f.vx = Math.cos(a) * min;
          f.vy = Math.sin(a) * min;
        }
      }

      // Zone current / ambient drift (stronger while swimming)
      const driftMul =
        f.state === STATES.GATHERING || f.state === STATES.ESCAPING ? 0.25 : 1;
      f.x += (f.vx + this.zoneDrift.x * driftMul) * dt;
      f.y += (f.vy + this.zoneDrift.y * driftMul) * dt;

      const m = 40;
      if (f.x < -m) f.x = w + m;
      if (f.x > w + m) f.x = -m;
      if (f.y < -m) f.y = h + m;
      if (f.y > h + m) f.y = -m;
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // Draw far (smaller/dimmer conceptually already via size) — just paint all
    this.fishes.forEach((f) => this.drawFish(ctx, f));
  }

  drawFish(ctx, f) {
    const sp = f.species;
    const s = f.size;
    const bodyH = s * sp.body;
    const wag = Math.sin(f.phase) * f.wagAmp;
    const tailWag = Math.sin(f.phase * 1.6) * 0.35;
    // Side-view: flip horizontally when going left so belly (+Y) stays downward
    const facing = f.vx >= 0 ? 1 : -1;
    const tilt = Math.atan2(f.vy, Math.abs(f.vx) + 12) * 0.28;

    const c0 = sp.colors[0];
    const c1 = sp.colors[1];
    const c2 = sp.colors[2] || c1;
    const mid = lerpColor(c0, c1, 0.35 + f.shade * 0.3);

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(facing, 1);
    ctx.rotate(tilt + wag * 0.2);
    ctx.globalAlpha = f.alpha;

    // Sonar silhouette flash
    if (f.outlineUntil && performance.now() < f.outlineUntil) {
      const pulse = 0.45 + Math.sin(performance.now() * 0.02) * 0.2;
      ctx.save();
      ctx.strokeStyle = `rgba(140, 230, 245, ${pulse})`;
      ctx.lineWidth = Math.max(1.5, s * 0.08);
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.95, bodyH * 1.05, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tail
    this.drawTail(ctx, sp.fins, s, bodyH, c0, c1, tailWag);

    // Dorsal / anal / pelvic
    this.drawFins(ctx, sp.fins, s, bodyH, c1, c2, f.phase);

    // Body gradient fill
    const grad = ctx.createLinearGradient(0, -bodyH, 0, bodyH);
    grad.addColorStop(0, c1);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, sp.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (sp.id === "angel") {
      ctx.moveTo(s * 0.55, 0);
      ctx.quadraticCurveTo(s * 0.2, -bodyH * 1.15, -s * 0.55, -bodyH * 0.85);
      ctx.quadraticCurveTo(-s * 0.85, 0, -s * 0.55, bodyH * 0.85);
      ctx.quadraticCurveTo(s * 0.2, bodyH * 1.15, s * 0.55, 0);
    } else if (sp.id === "needle") {
      ctx.moveTo(s * 1.05, 0);
      ctx.quadraticCurveTo(s * 0.2, -bodyH, -s * 0.7, -bodyH * 0.7);
      ctx.quadraticCurveTo(-s * 0.95, 0, -s * 0.7, bodyH * 0.7);
      ctx.quadraticCurveTo(s * 0.2, bodyH, s * 1.05, 0);
    } else {
      ctx.moveTo(s * 0.75, 0);
      ctx.bezierCurveTo(s * 0.45, -bodyH, -s * 0.15, -bodyH * 1.05, -s * 0.65, -bodyH * 0.55);
      ctx.quadraticCurveTo(-s * 0.85, 0, -s * 0.65, bodyH * 0.55);
      ctx.bezierCurveTo(-s * 0.15, bodyH * 1.05, s * 0.45, bodyH, s * 0.75, 0);
    }
    ctx.closePath();
    ctx.fill();

    // Patterns
    this.drawPattern(ctx, sp.pattern, s, bodyH, c0, c2, f.shade);

    // Head highlight
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.ellipse(s * 0.25, -bodyH * 0.25, s * 0.28, bodyH * 0.22, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Gill hint
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = Math.max(1, s * 0.04);
    ctx.beginPath();
    ctx.arc(s * 0.12, 0, bodyH * 0.55, -1.1, 1.1);
    ctx.stroke();

    // Eye
    const ex = s * (sp.id === "needle" ? 0.72 : 0.42);
    const ey = -bodyH * 0.12;
    const er = Math.max(1.8, s * 0.09);
    ctx.fillStyle = "#f5f8ff";
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#14222b";
    ctx.beginPath();
    ctx.arc(ex + er * 0.15, ey, er * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.arc(ex - er * 0.2, ey - er * 0.25, er * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Mouth
    ctx.strokeStyle = "rgba(40,20,20,0.35)";
    ctx.lineWidth = Math.max(1, s * 0.035);
    ctx.beginPath();
    ctx.arc(s * (sp.id === "needle" ? 0.98 : 0.7), bodyH * 0.08, s * 0.08, 0.2, 1.1);
    ctx.stroke();

    ctx.restore();
  }

  drawTail(ctx, style, s, bodyH, c0, c1, wag) {
    ctx.save();
    ctx.translate(-s * 0.72, 0);
    ctx.rotate(wag);
    const grad = ctx.createLinearGradient(0, 0, -s * 0.7, 0);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c0);
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (style === "fork") {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-s * 0.15, -bodyH * 0.9, -s * 0.75, -bodyH * 1.05);
      ctx.quadraticCurveTo(-s * 0.35, 0, -s * 0.75, bodyH * 1.05);
      ctx.quadraticCurveTo(-s * 0.15, bodyH * 0.9, 0, 0);
    } else if (style === "tall") {
      ctx.moveTo(0, 0);
      ctx.lineTo(-s * 0.2, -bodyH * 1.3);
      ctx.quadraticCurveTo(-s * 0.55, -bodyH * 0.2, -s * 0.25, 0);
      ctx.quadraticCurveTo(-s * 0.55, bodyH * 0.2, -s * 0.2, bodyH * 1.3);
      ctx.closePath();
    } else if (style === "slim") {
      ctx.moveTo(0, 0);
      ctx.lineTo(-s * 0.55, -bodyH * 0.55);
      ctx.lineTo(-s * 0.35, 0);
      ctx.lineTo(-s * 0.55, bodyH * 0.55);
      ctx.closePath();
    } else {
      // fan / round
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-s * 0.2, -bodyH * 0.95, -s * 0.65, -bodyH * 0.7);
      ctx.quadraticCurveTo(-s * 0.4, 0, -s * 0.65, bodyH * 0.7);
      ctx.quadraticCurveTo(-s * 0.2, bodyH * 0.95, 0, 0);
    }
    ctx.fill();
    ctx.restore();
  }

  drawFins(ctx, style, s, bodyH, c1, c2, phase) {
    const flap = Math.sin(phase * 1.3) * 0.2;
    ctx.fillStyle = c1;

    // Dorsal
    ctx.beginPath();
    if (style === "tall") {
      ctx.moveTo(-s * 0.1, -bodyH * 0.7);
      ctx.quadraticCurveTo(s * 0.05, -bodyH * 1.7, s * 0.25, -bodyH * 0.75);
      ctx.quadraticCurveTo(s * 0.05, -bodyH * 0.95, -s * 0.1, -bodyH * 0.7);
    } else {
      ctx.moveTo(-s * 0.2, -bodyH * 0.55);
      ctx.quadraticCurveTo(s * 0.05, -bodyH * (style === "slim" ? 0.85 : 1.15), s * 0.35, -bodyH * 0.45);
      ctx.quadraticCurveTo(s * 0.05, -bodyH * 0.7, -s * 0.2, -bodyH * 0.55);
    }
    ctx.fill();

    // Anal
    ctx.beginPath();
    ctx.moveTo(-s * 0.15, bodyH * 0.5);
    ctx.quadraticCurveTo(s * 0.05, bodyH * 0.95, s * 0.28, bodyH * 0.4);
    ctx.quadraticCurveTo(s * 0.05, bodyH * 0.65, -s * 0.15, bodyH * 0.5);
    ctx.fill();

    // Pectoral
    ctx.save();
    ctx.translate(s * 0.05, bodyH * 0.1);
    ctx.rotate(0.5 + flap);
    ctx.fillStyle = c2;
    ctx.globalAlpha *= 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.28, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawPattern(ctx, pattern, s, bodyH, c0, c2, shade) {
    ctx.save();
    if (pattern === "bars") {
      ctx.strokeStyle = "rgba(20,40,60,0.28)";
      ctx.lineWidth = Math.max(1, s * 0.045);
      for (let i = 0; i < 5; i += 1) {
        const x = -s * 0.45 + i * s * 0.18;
        ctx.beginPath();
        ctx.moveTo(x, -bodyH * 0.7);
        ctx.quadraticCurveTo(x + s * 0.04, 0, x, bodyH * 0.7);
        ctx.stroke();
      }
    } else if (pattern === "stripe") {
      ctx.strokeStyle = c2;
      ctx.globalAlpha *= 0.85;
      ctx.lineWidth = Math.max(1.5, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, bodyH * 0.15);
      ctx.quadraticCurveTo(0, bodyH * 0.05, s * 0.55, bodyH * 0.1);
      ctx.stroke();
    } else if (pattern === "spots" || pattern === "blotches") {
      ctx.fillStyle = "rgba(40,35,20,0.28)";
      const n = pattern === "blotches" ? 7 : 10;
      for (let i = 0; i < n; i += 1) {
        const px = -s * 0.4 + ((i * 47 + shade * 30) % 80) * 0.01 * s;
        const py = -bodyH * 0.45 + ((i * 31) % 70) * 0.013 * bodyH;
        const r = (pattern === "blotches" ? 0.12 : 0.07) * s * (0.6 + (i % 3) * 0.2);
        ctx.beginPath();
        ctx.ellipse(px, py, r, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pattern === "bands") {
      ctx.fillStyle = c0;
      ctx.globalAlpha *= 0.55;
      for (let i = 0; i < 3; i += 1) {
        const x = -s * 0.35 + i * s * 0.28;
        ctx.fillRect(x, -bodyH * 0.95, s * 0.1, bodyH * 1.9);
      }
    } else if (pattern === "blush") {
      ctx.fillStyle = "rgba(255,120,100,0.25)";
      ctx.beginPath();
      ctx.ellipse(s * 0.15, bodyH * 0.05, s * 0.25, bodyH * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
