/**
 * Deep-sea exploration gear (depth ≥ 60%).
 * - Haemire-inspired ROV: click-to-move, idle float at arrival, mouse-aimed searchlight
 * - Crabster-inspired walker: seafloor leg animation
 * - Illuminated targets (fish / gear / terrain) show discovery info
 */

/** Deep sea zone start (ZONE 05). Fade out again when scrolling back above this. */
const ACTIVATE_DEPTH = 0.62;
/** ZONE 06 vent — trash falls and Crabster cleans it. */
const VENT_DEPTH = 0.8;

const TRASH_KINDS = ["can", "bottle", "toy", "bag", "cup"];

const FISH_INFO = {
  mackerel: { title: "고등어 무리", body: "동해 표층~중층에서 무리지어 헤엄치는 대표 어종입니다." },
  snapper: { title: "도미류", body: "따뜻한 연안암초 부근에서 자주 관찰됩니다." },
  yellowtail: { title: "방어·부시리 무리", body: "유영력이 강한 중대형 어류로 빠른 움직임이 특징입니다." },
  flat: { title: "가자미류", body: "해저 바닥에 몸을 밀착시키는 저서성 어류입니다." },
  angel: { title: "자리돔류", body: "암초 주변에 머무르며 작은 몸집으로 민첩하게 움직입니다." },
  needle: { title: "학공치류", body: "가늘고 긴 몸체로 표층 근처를 빠르게 가로지릅니다." },
  grouper: { title: "우럭·농어류", body: "바위틈과 해조류 지대에 잘 어울리는 연안 어류입니다." },
  damsel: { title: "자리돔·나비고기류", body: "밝은 무늬로 암초 주변을 맴도는 소형 어류입니다." },
};

const GEAR_INFO = {
  haemire: {
    title: "심해 탐사 잠수정",
    body: "노란 내압선체와 검정 보호 프레임, 전면 아크릴 돔·탐조등이 특징인 심해 관측용 잠수정입니다. 후방 추진기로 유영하며 해저를 비춥니다.",
  },
  crabster: {
    title: "크랩스터 CR200 (Crabster)",
    body: "KIOST 보행형 해저 로봇. 빨간·노란 갑각형 선체와 6족으로 해저를 걷으며, 조류가 센 환경에서도 탐사를 수행합니다.",
  },
  ridge: {
    title: "해저 암반 지형",
    body: "울진 연안 바닷속전망대 주변에서 볼 수 있는 암반·모래 경계 지대입니다.",
  },
  trash: {
    title: "해저 쓰레기 수거",
    body: "크랩스터가 가라앉은 빈 깡통·장난감 등 쓰레기를 잠시 멈춰 치우고 다시 걸어갑니다.",
  },
};

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class ExploreEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ reducedMotion?: boolean, fishEngine?: object, infoEl?: HTMLElement }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reducedMotion = Boolean(options.reducedMotion);
    this.fishEngine = options.fishEngine || null;
    this.infoEl = options.infoEl || null;
    this.depth = 0;
    this.visible = 0;
    this.pointer = { x: 0, y: 0, active: false };
    this.t = 0;
    this.raf = 0;
    this.running = false;
    this.activeTarget = null;
    this.targetHold = 0;

    // Haemire: out → enter (from off-screen) → active (idle/click) → exit (off-screen)
    this.rov = {
      x: 0,
      y: 0,
      homeX: 0,
      homeY: 0,
      targetX: null,
      targetY: null,
      moving: false,
      /** @type {"out"|"enter"|"active"|"exit"} */
      stage: "out",
      facing: 1,
      phase: 0,
      lightAngle: 0,
      cruiseSpeed: 0,
    };

    // Crabster (seafloor)
    this.crab = {
      x: 0,
      y: 0,
      facing: 1,
      gait: 0,
      speed: 28,
      /** Seconds left while cleaning trash (paused). */
      busy: 0,
    };

    /** @type {{ kind: string, x: number, y: number, vy: number, r: number, rot: number, spin: number, settled: boolean, cleaning: boolean, alpha: number }[]} */
    this.trash = [];
    this._trashSpawnCD = 1.5;

    // Seafloor ridge hotspots (canvas space, updated on resize)
    this.ridges = [];

    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(cssW * dpr));
    this.canvas.height = Math.max(1, Math.floor(cssH * dpr));
    this.w = this.canvas.width;
    this.h = this.canvas.height;

    const hx = this.w * 0.72;
    const hy = this.h * 0.38;
    if (this._prevW > 0 && this._prevH > 0) {
      const sx = this.w / this._prevW;
      const sy = this.h / this._prevH;
      this.rov.homeX *= sx;
      this.rov.homeY *= sy;
      this.rov.x *= sx;
      this.rov.y *= sy;
      if (this.rov.targetX != null) this.rov.targetX *= sx;
      if (this.rov.targetY != null) this.rov.targetY *= sy;
    } else {
      this.rov.homeX = hx;
      this.rov.homeY = hy;
      this.rov.x = hx;
      this.rov.y = hy;
    }
    this._prevW = this.w;
    this._prevH = this.h;

    this.crab.x = this.w * 0.28;
    this.crab.y = this.h * 0.9;

    this.ridges = [
      { x: this.w * 0.18, y: this.h * 0.88, r: this.h * 0.05, id: "ridge" },
      { x: this.w * 0.55, y: this.h * 0.91, r: this.h * 0.045, id: "ridge" },
      { x: this.w * 0.82, y: this.h * 0.87, r: this.h * 0.055, id: "ridge" },
    ];

    if (!this.pointer.active) {
      this.pointer.x = this.w * 0.45;
      this.pointer.y = this.h * 0.55;
    }
  }

  setDepth(depth01) {
    this.depth = clamp(depth01, 0, 1);
  }

  setPointer(x, y, active = true) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
  }

  clearPointer() {
    this.pointer.active = false;
  }

  /** True while Haemire is entering, active, or exiting (on-stage). */
  isHaemirePresent() {
    return this.rov.stage !== "out";
  }

  /**
   * Send Haemire toward a canvas-space click. Arrives then idles/floats there.
   * @param {number} x
   * @param {number} y
   */
  goTo(x, y) {
    if (this.rov.stage !== "active") return;
    if (this.visible < 0.2 && this.depth < ACTIVATE_DEPTH) return;
    const marginX = this.w * 0.06;
    const marginTop = this.h * 0.12;
    const marginBot = this.h * 0.18;
    this.rov.targetX = clamp(x, marginX, this.w - marginX);
    this.rov.targetY = clamp(y, marginTop, this.h - marginBot);
    this.rov.moving = true;
    this.rov.cruiseSpeed = this._rovCruiseSpeed(
      Math.hypot(this.rov.targetX - this.rov.x, this.rov.targetY - this.rov.y)
    );
  }

  _rovCruiseSpeed(dist) {
    const base = Math.min(this.w, this.h);
    // 30% slower than initial click-cruise tuning
    return clamp(dist * 1.1, base * 0.22, base * 0.55) * 0.7;
  }

  _defaultRovHome() {
    return { x: this.w * 0.72, y: this.h * 0.38 };
  }

  /** Swim in from a side edge toward home (fish-like entrance). */
  _beginRovEnter() {
    const rov = this.rov;
    const def = this._defaultRovHome();
    if (!(rov.homeX > 0) || rov.stage === "out") {
      rov.homeX = def.x;
      rov.homeY = def.y;
    }
    const margin = Math.min(this.w, this.h) * 0.12;
    const fromLeft = Math.random() < 0.5;
    rov.x = fromLeft ? -margin : this.w + margin;
    rov.y = clamp(
      rov.homeY + (Math.random() - 0.5) * this.h * 0.12,
      this.h * 0.15,
      this.h * 0.7
    );
    rov.targetX = rov.homeX;
    rov.targetY = rov.homeY;
    rov.moving = true;
    rov.stage = "enter";
    rov.facing = fromLeft ? 1 : -1;
    rov.lightAngle = fromLeft ? 0 : Math.PI;
    rov.cruiseSpeed = this._rovCruiseSpeed(
      Math.hypot(rov.targetX - rov.x, rov.targetY - rov.y)
    );
  }

  /** Swim off the nearest/facing horizontal edge, then stage → out. */
  _beginRovExit() {
    const rov = this.rov;
    if (rov.stage === "out" || rov.stage === "exit") return;
    const margin = Math.min(this.w, this.h) * 0.14;
    const goRight = rov.facing >= 0;
    rov.targetX = goRight ? this.w + margin : -margin;
    rov.targetY = clamp(rov.y, this.h * 0.12, this.h * 0.75);
    rov.moving = true;
    rov.stage = "exit";
    rov.cruiseSpeed = this._rovCruiseSpeed(
      Math.hypot(rov.targetX - rov.x, rov.targetY - rov.y)
    );
  }

  _finishRovArrival() {
    const rov = this.rov;
    if (rov.stage === "exit") {
      rov.stage = "out";
      rov.moving = false;
      rov.targetX = null;
      rov.targetY = null;
      return;
    }
    // enter or click-cruise
    rov.homeX = rov.targetX;
    rov.homeY = rov.targetY;
    rov.x = rov.homeX;
    rov.y = rov.homeY;
    rov.targetX = null;
    rov.targetY = null;
    rov.moving = false;
    if (rov.stage === "enter") rov.stage = "active";
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - (this._last || now)) / 1000);
      this._last = now;
      this.step(dt);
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

  step(dt) {
    const inDeep = this.depth >= ACTIVATE_DEPTH;
    const rov = this.rov;

    // Enter from off-screen when deep; exit off-screen when leaving
    if (inDeep) {
      if (rov.stage === "out") {
        this._beginRovEnter();
      } else if (rov.stage === "exit") {
        // Scroll back into deep mid-exit: turn around toward home (no teleport)
        rov.stage = "enter";
        rov.targetX = rov.homeX;
        rov.targetY = rov.homeY;
        rov.moving = true;
        rov.cruiseSpeed = this._rovCruiseSpeed(
          Math.hypot(rov.targetX - rov.x, rov.targetY - rov.y)
        );
      }
    } else if (rov.stage === "enter" || rov.stage === "active") {
      this._beginRovExit();
    }

    // Deep veil / crabster follow depth only — brightness matches zone even while Haemire exits
    const targetVis = inDeep ? 1 : 0;
    const fadeIn = this.reducedMotion ? 1.2 : 2.2;
    const fadeOut = this.reducedMotion ? 3.5 : 5.5;
    const fade = targetVis > this.visible ? fadeIn : fadeOut;
    this.visible += (targetVis - this.visible) * Math.min(1, dt * fade);
    if (this.visible < 0.01) {
      this.visible = 0;
      if (!inDeep) this._setInfo(null);
    }
    // Nothing left to simulate
    if (this.visible <= 0 && rov.stage === "out") {
      return;
    }

    this.t += dt;
    const motion = this.reducedMotion ? 0.35 : 1;

    // Haemire motion: enter / exit / click-cruise / idle float
    rov.phase += dt * 0.55 * motion;
    let travelAngle = null;
    if (rov.stage !== "out" && rov.moving && rov.targetX != null && rov.targetY != null) {
      const dx = rov.targetX - rov.x;
      const dy = rov.targetY - rov.y;
      const dist = Math.hypot(dx, dy);
      const arriveR =
        rov.stage === "exit"
          ? Math.min(this.w, this.h) * 0.01
          : Math.min(this.w, this.h) * 0.018;
      if (dist <= arriveR) {
        this._finishRovArrival();
      } else {
        const speed = (rov.cruiseSpeed || Math.min(this.w, this.h) * 0.245) * motion;
        const step = Math.min(dist, speed * dt);
        const nx = dx / dist;
        const ny = dy / dist;
        rov.x += nx * step;
        rov.y += ny * step;
        rov.y += Math.sin(rov.phase * 2.2) * this.h * 0.002 * motion;
        rov.facing = nx >= 0 ? 1 : -1;
        travelAngle = Math.atan2(ny, nx);
      }
    } else if (rov.stage === "active") {
      const driftX = Math.sin(rov.phase) * this.w * 0.08;
      const bobY = Math.sin(rov.phase * 1.7) * this.h * 0.018;
      rov.x = rov.homeX + driftX;
      rov.y = rov.homeY + bobY;
    }

    if (rov.stage !== "out") {
      // Moving (click / enter / exit): aim searchlight along travel; idle: aim at mouse
      const want =
        travelAngle != null
          ? travelAngle
          : Math.atan2(this.pointer.y - rov.y, this.pointer.x - rov.x);
      let diff = want - rov.lightAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = travelAngle != null
        ? this.reducedMotion ? 0.14 : 0.22
        : this.reducedMotion ? 0.08 : 0.12;
      rov.lightAngle += diff * turn;
      if (rov.stage === "active" && !rov.moving) {
        rov.facing = Math.cos(rov.lightAngle) >= 0 ? 1 : -1;
      }
    }

    // ZONE 06 trash + Crabster walk / clean
    this._updateTrashAndCrab(dt, motion);

    this._updateDiscovery(dt);
  }

  _floorY() {
    return this.h * 0.9;
  }

  _spawnTrash() {
    const kind = TRASH_KINDS[Math.floor(Math.random() * TRASH_KINDS.length)];
    const r = Math.min(this.w, this.h) * (0.018 + Math.random() * 0.014);
    this.trash.push({
      kind,
      x: this.w * (0.1 + Math.random() * 0.8),
      y: -r * 2 - Math.random() * this.h * 0.08,
      vy: this.h * (0.12 + Math.random() * 0.1),
      r,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.8,
      settled: false,
      cleaning: false,
      alpha: 1,
    });
  }

  _updateTrashAndCrab(dt, motion) {
    const inVent = this.depth >= VENT_DEPTH && this.visible > 0.2;
    const floor = this._floorY();
    const crab = this.crab;

    if (!inVent) {
      // Leave ZONE 06 → clear leftover trash quickly
      for (const t of this.trash) {
        t.alpha -= dt * 2.5;
        t.cleaning = true;
      }
      this.trash = this.trash.filter((t) => t.alpha > 0.05);
      crab.busy = 0;
    } else {
      this._trashSpawnCD -= dt;
      const maxTrash = this.reducedMotion ? 4 : 8;
      if (this._trashSpawnCD <= 0 && this.trash.length < maxTrash) {
        this._spawnTrash();
        this._trashSpawnCD = 2.2 + Math.random() * 2.8;
      }

      for (const t of this.trash) {
        if (t.cleaning) {
          // Fade across the 2–3s clean pause
          t.alpha -= dt / 2.4;
          continue;
        }
        if (!t.settled) {
          t.vy += this.h * 0.08 * dt;
          t.y += t.vy * dt;
          t.rot += t.spin * dt;
          t.x += Math.sin(this.t * 1.4 + t.rot) * 8 * dt;
          if (t.y + t.r * 0.4 >= floor) {
            t.y = floor - t.r * 0.35;
            t.vy = 0;
            t.settled = true;
            t.spin *= 0.15;
          }
        } else {
          t.rot += t.spin * dt * 0.2;
        }
      }
      this.trash = this.trash.filter((t) => t.alpha > 0.05);
    }

    // Cleaning pause
    if (crab.busy > 0) {
      crab.busy -= dt;
      if (crab.busy <= 0) {
        crab.busy = 0;
        for (const t of this.trash) {
          if (t.cleaning) t.alpha = 0;
        }
        this.trash = this.trash.filter((t) => t.alpha > 0.05);
      }
      crab.y = floor + Math.sin(this.t * 3) * 1.5;
      // Keep gait frozen while busy
      return;
    }

    // Walk when not cleaning
    if (this.visible > 0.05) {
      crab.gait += dt * 3.2 * motion;
      crab.x += crab.facing * crab.speed * dt * motion;
      const margin = this.w * 0.08;
      if (crab.x > this.w - margin) {
        crab.x = this.w - margin;
        crab.facing = -1;
      } else if (crab.x < margin) {
        crab.x = margin;
        crab.facing = 1;
      }
      crab.y = floor + Math.sin(crab.gait * 2) * 2;

      // Overlap settled trash → pause 2–3s and remove
      if (inVent) {
        const hitR = Math.min(this.w, this.h) * 0.055;
        for (const t of this.trash) {
          if (!t.settled || t.cleaning) continue;
          if (Math.hypot(crab.x - t.x, crab.y - t.y) < hitR + t.r) {
            t.cleaning = true;
            crab.busy = 2 + Math.random();
            this._setInfo({ key: "trash-clean", ...GEAR_INFO.trash });
            break;
          }
        }
      }
    }
  }

  _lightOrigin() {
    // Front spotlight housings on the black cage (ahead of the acrylic dome)
    const s = this._rovScale();
    const nose = s * 2.35;
    const side = this.rov.facing;
    const localX = nose;
    const localY = -s * 0.15;
    const ang = this.rov.lightAngle;
    // Light aims with mouse; housing sits on the forward cage
    return {
      x: this.rov.x + side * localX * 0.85 + Math.cos(ang) * s * 0.35,
      y: this.rov.y + localY + Math.sin(ang) * s * 0.2,
    };
  }

  _rovScale() {
    return Math.min(this.w, this.h) * 0.042;
  }

  _inSpotlight(px, py) {
    const origin = this._lightOrigin();
    const dx = px - origin.x;
    const dy = py - origin.y;
    const dist = Math.hypot(dx, dy);
    const maxR = Math.min(this.w, this.h) * 0.42;
    if (dist > maxR || dist < 1) return false;
    const ang = Math.atan2(dy, dx);
    let d = ang - this.rov.lightAngle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const halfCone = 0.38;
    const fall = 1 - dist / maxR;
    return Math.abs(d) < halfCone * (0.7 + 0.3 * fall);
  }

  _updateDiscovery(dt) {
    if (this.visible < 0.4) {
      this._setInfo(null);
      return;
    }

    let hit = null;

    if (this._inSpotlight(this.crab.x, this.crab.y - 10)) {
      hit = { key: "crabster", ...GEAR_INFO.crabster };
    }

    if (!hit && this.rov.stage === "active" && this._inSpotlight(this.rov.x, this.rov.y)) {
      hit = { key: "haemire", ...GEAR_INFO.haemire };
    }

    if (!hit) {
      for (const ridge of this.ridges) {
        if (this._inSpotlight(ridge.x, ridge.y)) {
          hit = { key: "ridge", ...GEAR_INFO.ridge };
          break;
        }
      }
    }

    if (!hit && this.fishEngine?.fishes) {
      const fishes = this.fishEngine.fishes;
      for (let i = 0; i < fishes.length; i += 1) {
        const f = fishes[i];
        if (f.alpha < 0.4) continue;
        if (this._inSpotlight(f.x, f.y)) {
          const sp = f.species || {};
          const info = FISH_INFO[sp.id] || {
            title: "해양 생물",
            body: "탐조등 아래 잠시 모습을 드러낸 심해·중층 생물입니다.",
          };
          hit = { key: `fish-${sp.id || i}`, ...info };
          break;
        }
      }
    }

    if (hit) {
      if (this.activeTarget?.key === hit.key) {
        this.targetHold += dt;
      } else {
        this.activeTarget = hit;
        this.targetHold = 0;
      }
      if (this.targetHold > 0.25) this._setInfo(hit);
    } else {
      this.targetHold -= dt;
      if (this.targetHold <= 0) {
        this.activeTarget = null;
        this._setInfo(null);
      }
    }
  }

  _setInfo(info) {
    if (!this.infoEl) return;
    if (!info) {
      this.infoEl.hidden = true;
      this.infoEl.removeAttribute("data-key");
      return;
    }
    if (this.infoEl.getAttribute("data-key") === info.key && !this.infoEl.hidden) return;
    this.infoEl.setAttribute("data-key", info.key);
    this.infoEl.hidden = false;
    const label = this.infoEl.querySelector("[data-discover-label]");
    const title = this.infoEl.querySelector("[data-discover-title]");
    const body = this.infoEl.querySelector("[data-discover-body]");
    if (label) label.textContent = "탐조등 발견";
    if (title) title.textContent = info.title;
    if (body) body.textContent = info.body;
  }

  render() {
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    const rovOn = this.rov.stage !== "out";
    if (this.visible <= 0.01 && !rovOn) return;

    // Deep seafloor + dark veil tied to depth (fades with zone when scrolling up)
    if (this.visible > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.visible;
      this._drawSeafloor(ctx);
      this._drawAllTrash(ctx);
      this._drawCrabster(ctx, this.crab);
      this._drawSpotlightVeil(ctx);
      ctx.restore();
    }

    // Haemire keeps swimming out/in at full opacity regardless of veil fade
    if (rovOn) {
      ctx.save();
      ctx.globalAlpha = 1;
      this._drawHaemire(ctx, this.rov);
      ctx.restore();
    }
  }

  _drawAllTrash(ctx) {
    for (const t of this.trash) {
      if (t.alpha <= 0.05) continue;
      ctx.save();
      ctx.globalAlpha *= t.alpha;
      ctx.translate(t.x, t.y);
      ctx.rotate(t.rot);
      this._drawTrashItem(ctx, t);
      ctx.restore();
    }
  }

  _drawTrashItem(ctx, t) {
    const r = t.r;
    switch (t.kind) {
      case "can": {
        ctx.fillStyle = "#9aa3aa";
        ctx.fillRect(-r * 0.7, -r * 0.95, r * 1.4, r * 1.9);
        ctx.fillStyle = "#c5ced4";
        ctx.fillRect(-r * 0.7, -r * 0.95, r * 1.4, r * 0.28);
        ctx.fillStyle = "#e85a3a";
        ctx.fillRect(-r * 0.55, -r * 0.2, r * 1.1, r * 0.55);
        break;
      }
      case "bottle": {
        ctx.fillStyle = "rgba(70, 160, 110, 0.85)";
        ctx.beginPath();
        ctx.roundRect(-r * 0.45, -r * 0.5, r * 0.9, r * 1.5, r * 0.2);
        ctx.fill();
        ctx.fillStyle = "rgba(90, 180, 130, 0.9)";
        ctx.fillRect(-r * 0.22, -r * 1.15, r * 0.44, r * 0.7);
        ctx.fillStyle = "#2a3036";
        ctx.fillRect(-r * 0.28, -r * 1.25, r * 0.56, r * 0.18);
        break;
      }
      case "toy": {
        // Simple rubber-duck silhouette
        ctx.fillStyle = "#f5c400";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.15, r * 0.85, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.45, -r * 0.35, r * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#e07020";
        ctx.beginPath();
        ctx.ellipse(r * 0.75, -r * 0.3, r * 0.22, r * 0.12, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1a1e22";
        ctx.beginPath();
        ctx.arc(r * 0.55, -r * 0.42, r * 0.07, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case "bag": {
        ctx.fillStyle = "rgba(230, 235, 240, 0.55)";
        ctx.beginPath();
        ctx.moveTo(-r * 0.7, -r * 0.3);
        ctx.quadraticCurveTo(-r * 0.9, r * 0.4, -r * 0.3, r * 0.9);
        ctx.quadraticCurveTo(0, r * 1.1, r * 0.35, r * 0.85);
        ctx.quadraticCurveTo(r * 0.95, r * 0.3, r * 0.65, -r * 0.25);
        ctx.quadraticCurveTo(r * 0.2, -r * 0.7, -r * 0.15, -r * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(180, 190, 200, 0.6)";
        ctx.lineWidth = 1;
        ctx.stroke();
        break;
      }
      case "cup":
      default: {
        ctx.fillStyle = "#f0e6d8";
        ctx.beginPath();
        ctx.moveTo(-r * 0.7, -r * 0.7);
        ctx.lineTo(r * 0.7, -r * 0.7);
        ctx.lineTo(r * 0.5, r * 0.95);
        ctx.lineTo(-r * 0.5, r * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#2a3036";
        ctx.fillRect(-r * 0.75, -r * 0.85, r * 1.5, r * 0.22);
        ctx.strokeStyle = "#c45a2a";
        ctx.lineWidth = Math.max(1.5, r * 0.12);
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, 0);
        ctx.lineTo(r * 0.55, 0);
        ctx.stroke();
        break;
      }
    }
  }

  _drawSeafloor(ctx) {
    const { w, h } = this;
    ctx.fillStyle = "rgba(8, 18, 22, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.86);
    for (let i = 0; i <= 12; i += 1) {
      const x = (w * i) / 12;
      const y = h * 0.86 + Math.sin(i * 0.9 + this.t * 0.2) * h * 0.012 + (i % 3) * h * 0.006;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    for (const ridge of this.ridges) {
      ctx.fillStyle = "rgba(30, 42, 48, 0.7)";
      ctx.beginPath();
      ctx.ellipse(ridge.x, ridge.y, ridge.r * 1.4, ridge.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(55, 70, 78, 0.5)";
      ctx.beginPath();
      ctx.moveTo(ridge.x - ridge.r, ridge.y);
      ctx.lineTo(ridge.x - ridge.r * 0.2, ridge.y - ridge.r * 1.1);
      ctx.lineTo(ridge.x + ridge.r * 0.9, ridge.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawSpotlightVeil(ctx) {
    const { w, h } = this;
    const origin = this._lightOrigin();
    const maxR = Math.min(w, h) * 0.42;
    const ang = this.rov.lightAngle;
    const half = 0.42;

    // Dark layer
    ctx.fillStyle = `rgba(0, 6, 12, ${0.55 * this.visible})`;
    ctx.fillRect(0, 0, w, h);

    // Punch light cone with soft gradient (destination-out + additive beam)
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    const grd = ctx.createRadialGradient(origin.x, origin.y, maxR * 0.05, origin.x, origin.y, maxR);
    grd.addColorStop(0, "rgba(0,0,0,0.95)");
    grd.addColorStop(0.45, "rgba(0,0,0,0.55)");
    grd.addColorStop(1, "rgba(0,0,0,0)");

    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.arc(origin.x, origin.y, maxR, ang - half, ang + half);
    ctx.closePath();
    ctx.fillStyle = grd;
    ctx.fill();

    // Soft circular bloom at hotspot
    const hx = origin.x + Math.cos(ang) * maxR * 0.55;
    const hy = origin.y + Math.sin(ang) * maxR * 0.55;
    const bloom = ctx.createRadialGradient(hx, hy, 0, hx, hy, maxR * 0.35);
    bloom.addColorStop(0, "rgba(0,0,0,0.5)");
    bloom.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(hx, hy, maxR * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Visible light wash (additive)
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.35 * this.visible;
    const beam = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, maxR);
    beam.addColorStop(0, "rgba(210, 240, 255, 0.85)");
    beam.addColorStop(0.35, "rgba(140, 210, 230, 0.35)");
    beam.addColorStop(1, "rgba(80, 160, 200, 0)");
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.arc(origin.x, origin.y, maxR, ang - half * 0.92, ang + half * 0.92);
    ctx.closePath();
    ctx.fillStyle = beam;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Side-view submersible inspired by the yellow hull + black cage reference
   * (아크릴 돔, 검정 프레임, 하부 부력통, 후방 추진기).
   */
  _drawHaemire(ctx, rov) {
    const s = this._rovScale();
    ctx.save();
    ctx.translate(rov.x, rov.y);
    ctx.scale(rov.facing, 1);

    // Umbilical / tether from rear cage
    ctx.strokeStyle = "rgba(40, 48, 54, 0.55)";
    ctx.lineWidth = Math.max(1.2, s * 0.08);
    ctx.beginPath();
    ctx.moveTo(-s * 2.1, -s * 0.15);
    ctx.quadraticCurveTo(-s * 3.2, -s * 1.6, -s * 4.2, -s * 3.2);
    ctx.stroke();

    // --- Lower yellow pontoons / ballast tubes ---
    const pontoonY = s * 0.72;
    for (let i = 0; i < 3; i += 1) {
      const px = -s * 1.15 + i * s * 0.95;
      const pg = ctx.createLinearGradient(0, pontoonY - s * 0.22, 0, pontoonY + s * 0.22);
      pg.addColorStop(0, "#ffe566");
      pg.addColorStop(0.45, "#f0c400");
      pg.addColorStop(1, "#c9a000");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.roundRect(px, pontoonY - s * 0.2, s * 0.85, s * 0.4, s * 0.18);
      ctx.fill();
      ctx.strokeStyle = "rgba(80, 60, 0, 0.25)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Skid bars under pontoons
    ctx.strokeStyle = "#1a1e22";
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.beginPath();
    ctx.moveTo(-s * 1.35, pontoonY + s * 0.28);
    ctx.lineTo(s * 1.55, pontoonY + s * 0.28);
    ctx.stroke();

    // --- Main yellow pressure hull (pill) ---
    const hullG = ctx.createLinearGradient(0, -s * 0.75, 0, s * 0.65);
    hullG.addColorStop(0, "#ffe14a");
    hullG.addColorStop(0.35, "#f5d000");
    hullG.addColorStop(0.7, "#e6b800");
    hullG.addColorStop(1, "#c99400");
    ctx.fillStyle = hullG;
    ctx.beginPath();
    ctx.roundRect(-s * 1.55, -s * 0.55, s * 3.05, s * 1.15, s * 0.55);
    ctx.fill();

    // Hull specular
    ctx.fillStyle = "rgba(255, 255, 240, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-s * 0.1, -s * 0.28, s * 1.1, s * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Marking text cue
    ctx.fillStyle = "rgba(70, 78, 86, 0.55)";
    ctx.font = `${Math.max(8, s * 0.28)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("해양 250", s * 0.05, -s * 0.08);

    // Top turret / hatch with portholes
    ctx.fillStyle = "#1c2126";
    ctx.beginPath();
    ctx.roundRect(-s * 0.35, -s * 0.95, s * 0.7, s * 0.42, s * 0.08);
    ctx.fill();
    ctx.fillStyle = "#2a3238";
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.95, s * 0.38, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = -1; i <= 1; i += 1) {
      ctx.fillStyle = "rgba(140, 190, 210, 0.55)";
      ctx.beginPath();
      ctx.arc(i * s * 0.18, -s * 0.78, s * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- Acrylic observation dome (front) ---
    const domeX = s * 1.55;
    const domeR = s * 0.62;
    const domeG = ctx.createRadialGradient(
      domeX - s * 0.15,
      -s * 0.1,
      s * 0.05,
      domeX,
      0,
      domeR
    );
    domeG.addColorStop(0, "rgba(210, 235, 245, 0.55)");
    domeG.addColorStop(0.45, "rgba(120, 170, 195, 0.4)");
    domeG.addColorStop(1, "rgba(40, 70, 90, 0.35)");
    ctx.fillStyle = domeG;
    ctx.beginPath();
    ctx.arc(domeX, 0, domeR, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.arc(domeX, 0, domeR, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.stroke();
    // Dome rim ring
    ctx.strokeStyle = "#1a1e22";
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.beginPath();
    ctx.arc(domeX - s * 0.02, 0, domeR * 0.92, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.stroke();

    // --- Rear thruster (white shroud + prop) ---
    ctx.fillStyle = "#e8eef2";
    ctx.beginPath();
    ctx.ellipse(-s * 1.85, 0, s * 0.38, s * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#9aa3aa";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#5a6570";
    ctx.beginPath();
    ctx.arc(-s * 1.85, 0, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3a4248";
    ctx.lineWidth = Math.max(1, s * 0.05);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + this.t * 6;
      ctx.beginPath();
      ctx.moveTo(-s * 1.85, 0);
      ctx.lineTo(-s * 1.85 + Math.cos(a) * s * 0.32, Math.sin(a) * s * 0.4);
      ctx.stroke();
    }

    // --- Black tubular cage / roll frame ---
    ctx.strokeStyle = "#14181c";
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Side longitudinal rails
    ctx.beginPath();
    ctx.moveTo(-s * 1.7, -s * 0.7);
    ctx.lineTo(s * 1.35, -s * 0.7);
    ctx.lineTo(s * 2.05, -s * 0.25);
    ctx.moveTo(-s * 1.7, s * 0.7);
    ctx.lineTo(s * 1.35, s * 0.7);
    ctx.lineTo(s * 2.05, s * 0.35);
    ctx.stroke();

    // Vertical ribs
    for (const x of [-s * 1.2, -s * 0.2, s * 0.85]) {
      ctx.beginPath();
      ctx.moveTo(x, -s * 0.7);
      ctx.lineTo(x, s * 0.7);
      ctx.stroke();
    }

    // Rear cage around thruster
    ctx.beginPath();
    ctx.moveTo(-s * 2.25, -s * 0.55);
    ctx.lineTo(-s * 1.7, -s * 0.7);
    ctx.moveTo(-s * 2.25, s * 0.55);
    ctx.lineTo(-s * 1.7, s * 0.7);
    ctx.moveTo(-s * 2.25, -s * 0.55);
    ctx.lineTo(-s * 2.25, s * 0.55);
    ctx.stroke();

    // Front cage around dome + light mounts
    ctx.beginPath();
    ctx.moveTo(s * 1.35, -s * 0.7);
    ctx.lineTo(s * 2.25, -s * 0.85);
    ctx.lineTo(s * 2.45, -s * 0.15);
    ctx.lineTo(s * 2.25, s * 0.55);
    ctx.lineTo(s * 1.35, s * 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 2.25, -s * 0.85);
    ctx.lineTo(s * 2.25, s * 0.55);
    ctx.stroke();

    // Cross brace on front
    ctx.lineWidth = Math.max(1.5, s * 0.1);
    ctx.beginPath();
    ctx.moveTo(s * 1.55, -s * 0.55);
    ctx.lineTo(s * 2.35, s * 0.2);
    ctx.moveTo(s * 1.55, s * 0.45);
    ctx.lineTo(s * 2.35, -s * 0.35);
    ctx.stroke();

    // Spotlight / sensor housings on front frame
    const lamps = [
      { x: s * 2.15, y: -s * 0.55 },
      { x: s * 2.35, y: -s * 0.05 },
      { x: s * 2.15, y: s * 0.35 },
    ];
    for (const lamp of lamps) {
      ctx.fillStyle = "#2c343c";
      ctx.beginPath();
      ctx.roundRect(lamp.x - s * 0.18, lamp.y - s * 0.14, s * 0.5, s * 0.28, s * 0.06);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 248, 210, 0.95)";
      ctx.beginPath();
      ctx.arc(lamp.x + s * 0.28, lamp.y, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 240, 160, 0.35)";
      ctx.beginPath();
      ctx.arc(lamp.x + s * 0.28, lamp.y, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Camera pod on upper front frame
    ctx.fillStyle = "#1a1e22";
    ctx.beginPath();
    ctx.ellipse(s * 1.9, -s * 0.95, s * 0.22, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(100, 180, 210, 0.5)";
    ctx.beginPath();
    ctx.arc(s * 1.95, -s * 0.95, s * 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Rounded trapezoid hull: front (right) full height, rear (left) 15% shorter.
   */
  _pathCrabsterHull(ctx, left, right, midY, hFront, hBack, r) {
    const ft = midY - hFront * 0.5;
    const fb = midY + hFront * 0.5;
    const bt = midY - hBack * 0.5;
    const bb = midY + hBack * 0.5;
    const rr = Math.min(r, hBack * 0.55, hFront * 0.55, (right - left) * 0.35);
    ctx.moveTo(left + rr, bt);
    ctx.lineTo(right - rr, ft);
    ctx.quadraticCurveTo(right, ft, right, ft + rr);
    ctx.lineTo(right, fb - rr);
    ctx.quadraticCurveTo(right, fb, right - rr, fb);
    ctx.lineTo(left + rr, bb);
    ctx.quadraticCurveTo(left, bb, left, bb - rr);
    ctx.lineTo(left, bt + rr);
    ctx.quadraticCurveTo(left, bt, left + rr, bt);
    ctx.closePath();
  }

  /**
   * Crabster CR200 — wide trapezoid hull (red top / yellow bottom), visor, mast, hexapod.
   */
  _drawCrabster(ctx, crab) {
    const s = Math.min(this.w, this.h) * 0.048;
    const bw = s * 2.73; // 3.9 * 0.7 — 30% narrower
    const hFront = s * 1.5;
    const hBack = hFront * 0.85; // rear 15% shorter → trapezoid
    const midY = s * 0.2;
    const left = -bw * 0.5;
    const right = bw * 0.5;
    const br = s * 0.51; // +40% again from 0.364
    const seamY = midY;
    const topAt = (x) => {
      const t = (x - left) / Math.max(bw, 1e-6);
      return midY - hBack * 0.5 + (hFront - hBack) * 0.5 * t;
    };
    const roofY = topAt(0);

    ctx.save();
    ctx.translate(crab.x, crab.y);
    ctx.scale(crab.facing, 1);

    // Soft ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
    ctx.beginPath();
    ctx.ellipse(0, s * 1.35, s * 1.5, s * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Far-side legs
    this._drawCrabsterLegs(ctx, crab, s, -1);

    // --- Yellow lower hull ---
    const yellow = ctx.createLinearGradient(0, seamY - s * 0.1, 0, midY + hFront * 0.5);
    yellow.addColorStop(0, "#ffe14a");
    yellow.addColorStop(0.5, "#f5c400");
    yellow.addColorStop(1, "#c88e00");
    ctx.fillStyle = yellow;
    ctx.beginPath();
    this._pathCrabsterHull(ctx, left, right, midY, hFront, hBack, br);
    ctx.fill();

    // --- Red upper half (clipped to trapezoid) ---
    const red = ctx.createLinearGradient(0, midY - hFront * 0.5, 0, seamY + s * 0.1);
    red.addColorStop(0, "#ff5c4c");
    red.addColorStop(0.45, "#e01820");
    red.addColorStop(1, "#a00c14");
    ctx.save();
    ctx.beginPath();
    this._pathCrabsterHull(ctx, left, right, midY, hFront, hBack, br);
    ctx.clip();
    ctx.fillStyle = red;
    ctx.fillRect(left, midY - hFront * 0.5, bw, seamY - (midY - hFront * 0.5) + s * 0.02);
    ctx.fillStyle = "rgba(255, 200, 180, 0.26)";
    ctx.fillRect(left + s * 0.25, roofY + s * 0.1, bw * 0.55, s * 0.16);
    ctx.restore();

    // Outer edge
    ctx.strokeStyle = "rgba(20, 24, 28, 0.35)";
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath();
    this._pathCrabsterHull(ctx, left, right, midY, hFront, hBack, br);
    ctx.stroke();

    // Horizontal seam + rivets
    ctx.strokeStyle = "rgba(20, 24, 28, 0.4)";
    ctx.lineWidth = Math.max(1, s * 0.04);
    ctx.beginPath();
    ctx.moveTo(left + br * 0.45, seamY);
    ctx.lineTo(right - br * 0.45, seamY);
    ctx.stroke();
    ctx.fillStyle = "#1a1e22";
    const rivetCount = 11;
    for (let i = 0; i < rivetCount; i += 1) {
      const t = i / (rivetCount - 1);
      const rx = left + br * 0.55 + t * (bw - br * 1.1);
      ctx.beginPath();
      ctx.arc(rx, seamY, s * 0.038, 0, Math.PI * 2);
      ctx.fill();
    }

    // Forward searchlight cone (from nose — no black visor rect)
    const beam = ctx.createLinearGradient(right, 0, right + s * 1.8, s * 1.2);
    beam.addColorStop(0, "rgba(255, 245, 210, 0.28)");
    beam.addColorStop(0.55, "rgba(210, 230, 255, 0.08)");
    beam.addColorStop(1, "rgba(210, 230, 255, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(right - s * 0.1, seamY - s * 0.15);
    ctx.lineTo(right + s * 1.7, s * 1.15);
    ctx.lineTo(right + s * 1.3, s * 1.4);
    ctx.lineTo(right - s * 0.15, seamY + s * 0.25);
    ctx.closePath();
    ctx.fill();

    // Vertical sensor mast on red roof
    ctx.fillStyle = "#101418";
    ctx.fillRect(-s * 0.1, roofY - s * 0.42, s * 0.2, s * 0.45);
    ctx.beginPath();
    ctx.arc(0, roofY - s * 0.45, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5ad4e4";
    ctx.beginPath();
    ctx.arc(0, roofY - s * 0.45, s * 0.055, 0, Math.PI * 2);
    ctx.fill();

    // Top recessed sensors
    for (const ox of [-s * 0.65, s * 0.55]) {
      const sy = topAt(ox) + s * 0.22;
      ctx.fillStyle = "#1c2228";
      ctx.beginPath();
      ctx.arc(ox, sy, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a444c";
      ctx.beginPath();
      ctx.arc(ox, sy, s * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }

    // CRABSTER on yellow flank
    ctx.fillStyle = "rgba(16, 20, 24, 0.8)";
    ctx.font = `bold ${Math.max(9, s * 0.3)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CRABSTER", -s * 0.05, seamY + s * 0.26);

    // Near-side legs in front
    this._drawCrabsterLegs(ctx, crab, s, 1);

    ctx.restore();
  }

  /** Three hydraulic legs on one lateral side (far = dimmer). */
  _drawCrabsterLegs(ctx, crab, s, lateral) {
    const far = lateral < 0;
    const stations = [-s * 0.74, 0.04 * s, s * 0.77];
    const phases = far
      ? [Math.PI, Math.PI * 0.33, Math.PI * 1.66]
      : [0, Math.PI * 1.33, Math.PI * 0.66];
    const alphaMul = far ? 0.5 : 1;

    ctx.save();
    ctx.globalAlpha *= alphaMul;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < 3; i += 1) {
      // Negate gait phase so swing matches travel direction (was reversed)
      const phase = -crab.gait * 1.15 + phases[i];
      const lift = Math.max(0, Math.sin(phase)) * s * (far ? 0.28 : 0.48);
      const swing = Math.cos(phase) * s * 0.34;
      const hipX = stations[i];
      // Hip sits on yellow hull (visible joint discs)
      const hipY = s * 0.42;
      const spread = far ? s * 0.3 : s * 0.85;
      const angBias = (i - 1) * 0.32;
      const kX = hipX + swing * 0.3 + Math.sin(angBias) * spread * 0.35;
      const kY = hipY + s * 0.5 - lift * 0.4;
      const fX = hipX + swing + Math.sin(angBias) * spread + (far ? -s * 0.1 : s * 0.28);
      const fY = s * 1.35 - lift;

      // Thick hydraulic tubes — white (+50% thickness)
      ctx.strokeStyle = far ? "rgba(220, 228, 235, 0.55)" : "#eef2f6";
      ctx.lineWidth = Math.max(4.5, s * (far ? 0.24 : 0.36));
      ctx.beginPath();
      ctx.moveTo(hipX, hipY);
      ctx.lineTo(kX, kY);
      ctx.stroke();
      ctx.strokeStyle = far ? "rgba(200, 210, 220, 0.5)" : "#dce4ec";
      ctx.lineWidth = Math.max(3.75, s * (far ? 0.21 : 0.3));
      ctx.beginPath();
      ctx.moveTo(kX, kY);
      ctx.quadraticCurveTo(kX + s * 0.18, (kY + fY) * 0.55, fX, fY);
      ctx.stroke();

      // Hip joint (on body) + knee joint
      ctx.fillStyle = far ? "rgba(230, 236, 242, 0.55)" : "#f4f7fa";
      ctx.beginPath();
      ctx.arc(hipX, hipY, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(kX, kY, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      if (!far) {
        ctx.strokeStyle = "#f0c400";
        ctx.lineWidth = Math.max(1.4, s * 0.06);
        ctx.beginPath();
        ctx.arc(hipX, hipY, s * 0.14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(kX, kY, s * 0.12, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}




export { ACTIVATE_DEPTH };
