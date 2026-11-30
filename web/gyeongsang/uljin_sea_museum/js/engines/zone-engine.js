/**
 * Depth-based ocean ecosystem zones (UI depth 0..1).
 * Visuals: light shafts, kelp/reef, current particles, jellyfish,
 * bioluminescence, marine snow, hydrothermal vents.
 * Species notes lean East Sea–plausible; speculative deep features are labeled as 연출.
 */

export const ZONES = [
  {
    id: "surface",
    index: 1,
    key: "OCEAN SURFACE",
    title: "수면 · 햇살",
    from: 0,
    to: 0.16,
    blurb: "밝은 햇살과 수면에서 내려오는 빛줄기, 작은 물고기 무리와 기포.",
    species: ["mackerel", "needle", "damsel", "yellowtail"],
    particle: "bubble",
  },
  {
    id: "shallow",
    index: 2,
    key: "SHALLOW SEA",
    title: "연안 · 해조·암초",
    from: 0.16,
    to: 0.32,
    blurb: "동해 연안에서 볼 수 있는 해조류·암초와 어류 군집. 물고기 클릭 시 정보가 표시됩니다.",
    species: ["grouper", "flat", "snapper", "angel", "mackerel"],
    particle: "silt",
  },
  {
    id: "current",
    index: 3,
    key: "OCEAN CURRENT",
    title: "해류 · 소용돌이",
    from: 0.32,
    to: 0.48,
    blurb: "해류 입자와 소용돌이. 마우스로 흐름 방향을 바꾸고, 물고기가 해류를 따릅니다.",
    species: ["mackerel", "yellowtail", "needle", "damsel"],
    particle: "current",
  },
  {
    id: "twilight",
    index: 4,
    key: "TWILIGHT ZONE",
    title: "황혼대 · 중층",
    from: 0.48,
    to: 0.62,
    blurb: "빛이 줄어드는 중층. 해파리·두족류 무리와 푸른 생물발광 연출, 마우스에 반응하는 미립자.",
    species: ["needle", "damsel", "angel"],
    particle: "glow",
  },
  {
    id: "deep",
    index: 5,
    key: "DEEP SEA",
    title: "심해 · 탐사",
    from: 0.62,
    to: 0.8,
    blurb: "어두운 심해. 탐사 잠수정·탐조등, 해저 지형과 발광 생물 연출이 나타납니다.",
    species: ["flat", "grouper", "needle"],
    particle: "snow",
  },
  {
    id: "vent",
    index: 6,
    key: "DEEP SEA ECOSYSTEM",
    title: "열수분출공 생태계",
    from: 0.8,
    to: 1.01,
    blurb: "열수분출공·관벌레 등 화학합성 생태계와 마린스노우 연출. 교육용 심해 탐험 기록입니다.",
    species: ["flat", "grouper"],
    particle: "vent",
    disclaimer: "",
  },
];

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function zoneAt(depth) {
  const d = clamp(depth, 0, 1);
  for (const z of ZONES) {
    if (d >= z.from && d < z.to) return z;
  }
  return ZONES[ZONES.length - 1];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class ZoneEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ reducedMotion?: boolean, hudEl?: HTMLElement }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.reducedMotion = Boolean(options.reducedMotion);
    this.hudEl = options.hudEl || null;
    this.depth = 0;
    this.zone = ZONES[0];
    this.t = 0;
    this.raf = 0;
    this.running = false;
    this.pointer = { x: 0, y: 0, active: false };
    this.currentAngle = 0;
    this.vortex = null; // {x,y,life,spin}
    this.particles = [];
    this.jellyfish = [];
    this.squids = [];
    this.kelp = [];
    this.rocks = [];
    this.vents = [];
    this.worms = [];
    this.sparkles = [];
    this.lightShafts = [];
    this.drift = { x: 0, y: 0 };
    this.logShown = false;
    /** Rising ambient bubbles (bottom → top) */
    this.bubbles = [];
    /** Mouse micro-bubbles */
    this.mouseBubbles = [];
    /** Dust-like floating silt (depth-tinted) */
    this.silt = [];
    /** Sonar rings {x,y,r,prevR,max,life,age} */
    this.sonars = [];
    /** Large fauna crossing {x,y,vx,kind,alpha,scale,bob} */
    this.megas = [];
    this._megaCooldown = 4;
    this._pointerSpeed = 0;
    this._lastPtr = { x: 0, y: 0 };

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
    this._seedStatic();
    this._seedParticles(true);
    this._seedBubblesAndSilt(true);
  }

  _seedBubblesAndSilt(force = false) {
    const bn = this.reducedMotion ? 28 : 55;
    const sn = this.reducedMotion ? 50 : 110;
    if (force || this.bubbles.length !== bn) {
      this.bubbles = [];
      for (let i = 0; i < bn; i += 1) {
        this.bubbles.push(this._newBubble(true));
      }
    }
    if (force || this.silt.length !== sn) {
      this.silt = [];
      for (let i = 0; i < sn; i += 1) {
        this.silt.push(this._newSilt());
      }
    }
  }

  _newBubble(scatterY = false) {
    return {
      x: Math.random() * this.w,
      y: scatterY ? Math.random() * this.h : this.h + Math.random() * 40,
      r: 1.2 + Math.random() * 5.5,
      speed: 18 + Math.random() * 55,
      wobble: 0.4 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      a: 0.2 + Math.random() * 0.45,
    };
  }

  _newSilt() {
    return {
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      r: 0.6 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.5) * 10,
      phase: Math.random() * Math.PI * 2,
      a: 0.12 + Math.random() * 0.35,
    };
  }

  _seedStatic() {
    const { w, h } = this;
    const n = this.reducedMotion ? 5 : 9;
    this.kelp = [];
    for (let i = 0; i < n; i += 1) {
      this.kelp.push({
        x: (w * (i + 0.4)) / n + (Math.random() - 0.5) * w * 0.04,
        base: h * (0.62 + Math.random() * 0.28),
        h: h * (0.18 + Math.random() * 0.28),
        phase: Math.random() * Math.PI * 2,
        w: 6 + Math.random() * 10,
      });
    }
    this.rocks = [];
    for (let i = 0; i < 7; i += 1) {
      this.rocks.push({
        x: w * (0.08 + Math.random() * 0.84),
        y: h * (0.78 + Math.random() * 0.16),
        r: h * (0.03 + Math.random() * 0.05),
      });
    }
    this.lightShafts = [];
    for (let i = 0; i < (this.reducedMotion ? 3 : 6); i += 1) {
      this.lightShafts.push({
        x: w * (0.1 + Math.random() * 0.8),
        w: w * (0.04 + Math.random() * 0.06),
        phase: Math.random() * Math.PI * 2,
        a: 0.08 + Math.random() * 0.1,
      });
    }
    this.vents = [
      { x: w * 0.35, y: h * 0.88, s: 1 },
      { x: w * 0.62, y: h * 0.9, s: 0.85 },
    ];
    this.worms = [];
    for (const v of this.vents) {
      for (let i = 0; i < 8; i += 1) {
        this.worms.push({
          vx: v.x + (Math.random() - 0.5) * 40 * v.s,
          vy: v.y - 8,
          h: 18 + Math.random() * 36,
          phase: Math.random() * Math.PI * 2,
          vent: v,
        });
      }
    }
  }

  _seedParticles(force = false) {
    const count = this.reducedMotion ? 40 : 90;
    if (!force && this.particles.length === count) return;
    this.particles = [];
    for (let i = 0; i < count; i += 1) {
      this.particles.push(this._newParticle());
    }
    // Jellyfish / squid are spawned & dismissed by depth in _syncTwilightFauna
    this.jellyfish = [];
    this.squids = [];
    this._jellyTarget = 0;
    this._squidTarget = 0;
    this.sparkles = [];
    for (let i = 0; i < (this.reducedMotion ? 20 : 48); i += 1) {
      this.sparkles.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 1 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  _newParticle() {
    return {
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      r: 1 + Math.random() * 2.8,
      vy: 8 + Math.random() * 40,
      vx: (Math.random() - 0.5) * 20,
      a: 0.15 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
    };
  }

  setDepth(depth01) {
    this.depth = clamp(depth01, 0, 1);
    const next = zoneAt(this.depth);
    if (next.id !== this.zone.id) {
      this.zone = next;
      this._updateHud();
      if (next.id === "vent") this.logShown = true;
    } else {
      this.zone = next;
      this._updateHud();
    }
  }

  setPointer(x, y, active = true) {
    if (active) {
      const dx = x - this._lastPtr.x;
      const dy = y - this._lastPtr.y;
      this._pointerSpeed = Math.hypot(dx, dy);
      this._lastPtr.x = x;
      this._lastPtr.y = y;
      // Micro-bubbles near moving pointer
      if (this._pointerSpeed > 2 && this.mouseBubbles.length < 40) {
        const n = this.reducedMotion ? 1 : 2;
        for (let i = 0; i < n; i += 1) {
          this.mouseBubbles.push({
            x: x + (Math.random() - 0.5) * 18,
            y: y + (Math.random() - 0.5) * 18,
            r: 0.8 + Math.random() * 2.2,
            speed: 25 + Math.random() * 35,
            life: 0.6 + Math.random() * 0.7,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    }
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
    if (active && this.zone.id === "current") {
      const dx = x - this.w * 0.5;
      const dy = y - this.h * 0.5;
      this.currentAngle = Math.atan2(dy, dx);
    }
  }

  clearPointer() {
    this.pointer.active = false;
    this._pointerSpeed = 0;
  }

  /**
   * Click: sonar ping + optional current vortex.
   * @returns {{ x: number, y: number, r: number }[]} active sonar rings (for fish outline)
   */
  pulseAt(x, y) {
    if (this.zone.id === "current") {
      this.vortex = { x, y, life: 2.8, spin: 1 };
    }
    const max = Math.min(this.w, this.h) * (this.reducedMotion ? 0.35 : 0.48);
    this.sonars.push({
      x,
      y,
      r: 8,
      prevR: 0,
      max,
      life: 1,
      age: 0,
    });
    // Burst of bubbles at click
    for (let i = 0; i < (this.reducedMotion ? 4 : 10); i += 1) {
      this.mouseBubbles.push({
        x: x + (Math.random() - 0.5) * 30,
        y: y + (Math.random() - 0.5) * 20,
        r: 1 + Math.random() * 3,
        speed: 30 + Math.random() * 50,
        life: 0.8 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Sonar rings for fish outline sync */
  getSonars() {
    return this.sonars;
  }

  getDrift() {
    return this.drift;
  }

  getZone() {
    return this.zone;
  }

  _updateHud() {
    if (!this.hudEl) return;
    const z = this.zone;
    const title = this.hudEl.querySelector("[data-zone-title]");
    const key = this.hudEl.querySelector("[data-zone-key]");
    const blurb = this.hudEl.querySelector("[data-zone-blurb]");
    const note = this.hudEl.querySelector("[data-zone-note]");
    if (title) title.textContent = `ZONE 0${z.index} · ${z.title}`;
    if (key) key.textContent = z.key;
    if (blurb) blurb.textContent = z.blurb;
    if (note) {
      if (z.disclaimer) {
        note.hidden = false;
        note.textContent = z.disclaimer;
      } else {
        note.hidden = true;
        note.textContent = "";
      }
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._updateHud();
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
    this.t += dt;
    const z = this.zone;
    const motion = this.reducedMotion ? 0.4 : 1;

    // Drift for fish — tied to active zone (works when ascending or descending)
    if (z.id === "current") {
      const spd = 55 * motion;
      this.drift.x = Math.cos(this.currentAngle) * spd;
      this.drift.y = Math.sin(this.currentAngle) * spd * 0.65;
      if (this.vortex) {
        this.vortex.life -= dt;
        if (this.vortex.life <= 0) this.vortex = null;
      }
    } else {
      // Leave current zone (incl. scrolling up) → clear vortex
      this.vortex = null;
      if (z.id === "surface") {
        this.drift.x = Math.sin(this.t * 0.4) * 12;
        this.drift.y = Math.cos(this.t * 0.3) * 6;
      } else if (z.id === "twilight") {
        this.drift.x = Math.sin(this.t * 0.25) * 18;
        this.drift.y = -8;
      } else {
        this.drift.x *= 1 - dt * 2;
        this.drift.y *= 1 - dt * 2;
      }
    }

    // Particles
    for (const p of this.particles) {
      if (z.particle === "current") {
        let vx = Math.cos(this.currentAngle) * (40 + p.r * 10);
        let vy = Math.sin(this.currentAngle) * (28 + p.r * 8);
        if (this.vortex && this.vortex.life > 0) {
          const dx = p.x - this.vortex.x;
          const dy = p.y - this.vortex.y;
          const d = Math.hypot(dx, dy) || 1;
          const force = clamp(180 / d, 0, 120) * this.vortex.life;
          vx += (-dy / d) * force;
          vy += (dx / d) * force;
        }
        p.x += vx * dt * motion;
        p.y += vy * dt * motion;
      } else if (z.particle === "bubble") {
        p.y -= (20 + p.r * 18) * dt * motion;
        p.x += Math.sin(this.t * 2 + p.phase) * 18 * dt;
      } else if (z.particle === "snow" || z.particle === "vent") {
        p.y += (12 + p.r * 10) * dt * motion;
        p.x += Math.sin(this.t + p.phase) * 10 * dt;
      } else if (z.particle === "glow") {
        p.x += Math.sin(this.t * 1.2 + p.phase) * 30 * dt;
        p.y += Math.cos(this.t * 0.9 + p.phase) * 22 * dt;
        if (this.pointer.active) {
          const dx = this.pointer.x - p.x;
          const dy = this.pointer.y - p.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 140 * 140) {
            p.x += dx * 0.4 * dt;
            p.y += dy * 0.4 * dt;
          }
        }
      } else {
        p.y += p.vy * 0.35 * dt;
        p.x += p.vx * 0.2 * dt;
      }

      if (p.x < -10) p.x = this.w + 10;
      if (p.x > this.w + 10) p.x = -10;
      if (p.y < -10) p.y = this.h + 10;
      if (p.y > this.h + 10) p.y = -10;
    }

    this._syncTwilightFauna();
    this._stepJellyfish(dt, motion);
    this._stepSquids(dt, motion);

    for (const sp of this.sparkles) {
      sp.phase += dt * 3;
      if (this.pointer.active && (z.id === "twilight" || z.id === "deep")) {
        const dx = this.pointer.x - sp.x;
        const dy = this.pointer.y - sp.y;
        if (dx * dx + dy * dy < 100 * 100) {
          sp.x += dx * 0.5 * dt;
          sp.y += dy * 0.5 * dt;
        }
      }
    }

    this._stepBubbles(dt, motion);
    this._stepSilt(dt, motion);
    this._stepSonars(dt);
    this._stepMegas(dt, motion);
  }

  /** Twilight zone range only: spawn when inside, exit off-screen when leaving (both up/down). */
  _syncTwilightFauna() {
    const tw = ZONES.find((z) => z.id === "twilight");
    const inBand = this.depth >= tw.from && this.depth < tw.to;
    const jWant = inBand ? (this.reducedMotion ? 3 : 6) : 0;
    const sWant = inBand ? (this.reducedMotion ? 2 : 4) : 0;
    this._jellyTarget = jWant;
    this._squidTarget = sWant;

    if (inBand) {
      while (this.jellyfish.filter((j) => j.state !== "exit").length < jWant) {
        this.jellyfish.push(this._spawnJelly("enter"));
      }
      while (this.squids.filter((s) => s.state !== "exit").length < sWant) {
        this.squids.push(this._spawnSquid("enter"));
      }
    } else {
      for (const j of this.jellyfish) {
        if (j.state !== "exit") this._beginJellyExit(j);
      }
      for (const s of this.squids) {
        if (s.state !== "exit") this._beginSquidExit(s);
      }
    }
  }

  _spawnJelly(mode = "enter") {
    const r = 14 + Math.random() * 22;
    const edge = Math.floor(Math.random() * 4);
    let x;
    let y;
    if (edge === 0) {
      x = -r * 2;
      y = this.h * (0.15 + Math.random() * 0.55);
    } else if (edge === 1) {
      x = this.w + r * 2;
      y = this.h * (0.15 + Math.random() * 0.55);
    } else if (edge === 2) {
      x = this.w * Math.random();
      y = -r * 2;
    } else {
      x = this.w * Math.random();
      y = this.h + r * 2;
    }
    if (mode === "inside") {
      x = Math.random() * this.w;
      y = this.h * (0.2 + Math.random() * 0.5);
    }
    const tx = this.w * (0.15 + Math.random() * 0.7);
    const ty = this.h * (0.2 + Math.random() * 0.5);
    return {
      x,
      y,
      r,
      phase: Math.random() * Math.PI * 2,
      glow: 0.4 + Math.random() * 0.4,
      pulseRate: 1.6 + Math.random() * 1.2,
      vx: 0,
      vy: 0,
      state: mode === "enter" ? "enter" : "swim",
      tx,
      ty,
      alpha: 1,
    };
  }

  _beginJellyExit(j) {
    j.state = "exit";
    const edge = Math.floor(Math.random() * 4);
    if (edge === 0) {
      j.tx = -j.r * 4;
      j.ty = j.y + (Math.random() - 0.5) * 80;
    } else if (edge === 1) {
      j.tx = this.w + j.r * 4;
      j.ty = j.y + (Math.random() - 0.5) * 80;
    } else if (edge === 2) {
      j.tx = j.x + (Math.random() - 0.5) * 80;
      j.ty = -j.r * 4;
    } else {
      j.tx = j.x + (Math.random() - 0.5) * 80;
      j.ty = this.h + j.r * 4;
    }
  }

  _stepJellyfish(dt, motion) {
    for (let i = this.jellyfish.length - 1; i >= 0; i -= 1) {
      const j = this.jellyfish[i];
      j.phase += dt * j.pulseRate;
      // Bell contract → jet burst while sin(phase) > 0
      const pulse = Math.sin(j.phase);
      const contract = pulse > 0 ? pulse : 0;
      const jet = (90 + contract * 160) * motion;

      if (j.state === "exit") {
        const dx = j.tx - j.x;
        const dy = j.ty - j.y;
        const dist = Math.hypot(dx, dy) || 1;
        // Steady exit swim toward off-screen target
        const exitSpd = 90 + contract * 70;
        j.vx = (dx / dist) * exitSpd;
        j.vy = (dy / dist) * exitSpd;
        j.x += j.vx * dt;
        j.y += j.vy * dt;
        const m = j.r * 3;
        if (j.x < -m || j.x > this.w + m || j.y < -m || j.y > this.h + m) {
          this.jellyfish.splice(i, 1);
        }
        continue;
      }

      if (j.state === "enter") {
        const dx = j.tx - j.x;
        const dy = j.ty - j.y;
        const dist = Math.hypot(dx, dy) || 1;
        const enterSpd = 70 + contract * 50;
        j.vx = (dx / dist) * enterSpd;
        j.vy = (dy / dist) * enterSpd;
        j.x += j.vx * dt;
        j.y += j.vy * dt;
        if (dist < 48) j.state = "swim";
        continue;
      }

      // Swim: pulsed jet with wander heading
      if (!j.heading) j.heading = Math.random() * Math.PI * 2;
      j.heading += Math.sin(j.phase * 0.4) * 0.9 * dt + (Math.random() - 0.5) * 0.4 * dt;
      if (contract > 0.15) {
        j.vx += Math.cos(j.heading) * jet * dt * 3.2;
        j.vy += Math.sin(j.heading) * jet * dt * 3.2 - 12 * dt;
      } else {
        j.vx *= 1 - 1.8 * dt;
        j.vy *= 1 - 1.8 * dt;
        j.vy -= 6 * dt; // gentle float between pulses
      }
      const spd = Math.hypot(j.vx, j.vy);
      if (spd > 160) {
        j.vx = (j.vx / spd) * 160;
        j.vy = (j.vy / spd) * 160;
      }
      j.x += j.vx * dt;
      j.y += j.vy * dt;

      // Soft wrap while swimming in band
      if (j.x < -j.r) j.x = this.w + j.r;
      if (j.x > this.w + j.r) j.x = -j.r;
      if (j.y < j.r) {
        j.y = j.r;
        j.vy = Math.abs(j.vy) * 0.4;
      }
      if (j.y > this.h * 0.85) {
        j.y = this.h * 0.85;
        j.vy = -Math.abs(j.vy) * 0.5;
      }
    }
  }

  _spawnSquid(mode = "enter") {
    const facing = Math.random() < 0.5 ? 1 : -1;
    const s = 10 + Math.random() * 14;
    return {
      x: facing > 0 ? -40 : this.w + 40,
      y: this.h * (0.25 + Math.random() * 0.45),
      s,
      phase: Math.random() * Math.PI * 2,
      facing,
      state: mode === "enter" ? "enter" : "swim",
      life: 0,
    };
  }

  _beginSquidExit(s) {
    s.state = "exit";
    s.facing = s.x < this.w * 0.5 ? -1 : 1;
  }

  _stepSquids(dt, motion) {
    for (let i = this.squids.length - 1; i >= 0; i -= 1) {
      const s = this.squids[i];
      s.phase += dt * 2.4;
      const pulse = 50 + Math.sin(s.phase) * 60;
      if (s.state === "exit") {
        s.x += s.facing * pulse * 1.4 * dt * motion;
        s.y += Math.sin(s.phase * 0.5) * 25 * dt;
        if (s.x < -60 || s.x > this.w + 60) this.squids.splice(i, 1);
        continue;
      }
      s.x += s.facing * pulse * dt * motion;
      s.y += Math.sin(s.phase * 0.5) * 22 * dt;
      s.life += dt;
      if (s.state === "enter" && s.x > 40 && s.x < this.w - 40) s.state = "swim";
      if (s.state === "swim") {
        if (s.x > this.w + 40) {
          s.x = this.w + 40;
          s.facing = -1;
        } else if (s.x < -40) {
          s.x = -40;
          s.facing = 1;
        }
      }
    }
  }

  _stepBubbles(dt, motion) {
    // Density higher near surface
    const dens = 1.2 - this.depth * 0.7;
    for (const b of this.bubbles) {
      b.phase += dt * b.wobble;
      b.y -= b.speed * dt * motion * (0.7 + dens * 0.4);
      b.x += Math.sin(b.phase) * b.r * 8 * dt;
      if (b.y < -20) {
        Object.assign(b, this._newBubble(false));
        // thin out deep: sometimes skip respawn by parking offscreen longer
        if (Math.random() > dens) b.y = this.h + 80 + Math.random() * 120;
      }
    }
    for (let i = this.mouseBubbles.length - 1; i >= 0; i -= 1) {
      const b = this.mouseBubbles[i];
      b.life -= dt;
      b.phase += dt * 3;
      b.y -= b.speed * dt;
      b.x += Math.sin(b.phase) * 12 * dt;
      if (b.life <= 0) this.mouseBubbles.splice(i, 1);
    }
  }

  _stepSilt(dt, motion) {
    const depth = this.depth;
    for (const s of this.silt) {
      s.phase += dt;
      s.x += (s.vx + Math.sin(s.phase) * 6) * dt * motion;
      s.y += (s.vy + Math.cos(s.phase * 0.7) * 4) * dt * motion;
      if (this.pointer.active) {
        const dx = s.x - this.pointer.x;
        const dy = s.y - this.pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 130 * 130 && d2 > 1) {
          const d = Math.sqrt(d2);
          const push = (1 - d / 130) * (40 + this._pointerSpeed * 2);
          s.x += (dx / d) * push * dt;
          s.y += (dy / d) * push * dt;
        }
      }
      // Slow settle deeper
      s.y += depth * 8 * dt;
      if (s.x < -8) s.x = this.w + 8;
      if (s.x > this.w + 8) s.x = -8;
      if (s.y < -8) s.y = this.h + 8;
      if (s.y > this.h + 8) s.y = -8;
    }
  }

  _stepSonars(dt) {
    for (let i = this.sonars.length - 1; i >= 0; i -= 1) {
      const s = this.sonars[i];
      s.prevR = s.r;
      s.age += dt;
      s.r += (this.reducedMotion ? 280 : 420) * dt;
      s.life = 1 - s.r / s.max;
      if (s.r >= s.max || s.life <= 0) this.sonars.splice(i, 1);
    }
  }

  _stepMegas(dt, motion) {
    this._megaCooldown -= dt;
    const megaBand = this.depth >= 0.48 && this.depth < 0.8;
    // Leave band (scroll up/down) → push megas off-screen
    if (!megaBand) {
      for (const m of this.megas) {
        m.life = Math.min(m.life, 0.6);
        m.vx = (m.vx >= 0 ? 1 : -1) * Math.max(Math.abs(m.vx), 90);
      }
    }
    // Twilight–deep: occasional large silhouette crossing
    if (
      megaBand &&
      this._megaCooldown <= 0 &&
      this.megas.length < (this.reducedMotion ? 1 : 2)
    ) {
      this._megaCooldown = 9 + Math.random() * 14;
      const facing = Math.random() < 0.5 ? 1 : -1;
      const kind = this.depth > 0.65 ? "deepfish" : "whale";
      const scale =
        kind === "whale"
          ? Math.min(this.w, this.h) * (0.045 + Math.random() * 0.02)
          : Math.min(this.w, this.h) * (0.03 + Math.random() * 0.015);
      this.megas.push({
        kind,
        x: facing > 0 ? -scale * 6 : this.w + scale * 6,
        y: this.h * (0.28 + Math.random() * 0.4),
        vx: facing * (35 + Math.random() * 45),
        scale,
        bob: Math.random() * Math.PI * 2,
        alpha: 0,
        life: 14,
      });
    }

    for (let i = this.megas.length - 1; i >= 0; i -= 1) {
      const m = this.megas[i];
      m.bob += dt * 1.2;
      m.x += m.vx * dt * motion;
      m.y += Math.sin(m.bob) * 6 * dt;
      m.life -= dt;
      // Fade in/out — never full-screen opaque
      const edge = Math.min(m.x / (this.w * 0.15), (this.w - m.x) / (this.w * 0.15), 1);
      m.alpha = clamp(edge, 0, 1) * 0.55;
      if (m.life <= 0 || m.x < -m.scale * 10 || m.x > this.w + m.scale * 10) {
        this.megas.splice(i, 1);
      }
    }
  }

  /**
   * Range-based weight (bidirectional): full inside [from,to), short feather at edges.
   * Scrolling up or down both restore the matching zone visuals.
   */
  _weight(z) {
    const d = this.depth;
    const from = z.from;
    const to = Math.min(z.to, 1);
    const feather = 0.035;
    if (d < from - feather || d >= to + feather) return 0;
    if (d < from) return clamp(1 - (from - d) / feather, 0, 1);
    if (d >= to) return clamp(1 - (d - to) / feather, 0, 1);
    return 1;
  }

  render() {
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);

    // Soft ambient veil per depth (on top of water canvas)
    this._drawAmbientVeil(ctx);

    const ws = this._weight(ZONES[0]);
    const wSh = this._weight(ZONES[1]);
    const wC = this._weight(ZONES[2]);
    const wT = this._weight(ZONES[3]);
    const wD = this._weight(ZONES[4]);
    const wV = this._weight(ZONES[5]);

    if (ws > 0.05) this._drawSurface(ctx, ws);
    if (wSh > 0.05) this._drawShallow(ctx, wSh);
    if (wC > 0.05) this._drawCurrent(ctx, wC);
    if (wT > 0.05) this._drawTwilight(ctx, wT);
    if (wD > 0.05) this._drawDeepExtras(ctx, wD);
    if (wV > 0.05) this._drawVent(ctx, wV);
    // Draw jelly/squid by own lifecycle (stay visible while exiting even if zone faded)
    this._drawJelliesAndSquids(ctx);

    this._drawMegas(ctx);
    this._drawParticles(ctx);
    this._drawSilt(ctx);
    this._drawBubbles(ctx);
    this._drawSonars(ctx);
  }

  _drawAmbientVeil(ctx) {
    const d = this.depth;
    // Surface: bright wash / Mid: weak blue / Deep: near-black (spotlight elsewhere)
    if (d < 0.28) {
      const a = (1 - d / 0.28) * 0.12;
      ctx.fillStyle = `rgba(255, 248, 220, ${a})`;
      ctx.fillRect(0, 0, this.w, this.h);
    } else if (d < 0.55) {
      const t = (d - 0.28) / 0.27;
      ctx.fillStyle = `rgba(10, 50, 90, ${0.12 + t * 0.28})`;
      ctx.fillRect(0, 0, this.w, this.h);
    } else {
      const t = clamp((d - 0.55) / 0.45, 0, 1);
      ctx.fillStyle = `rgba(0, 4, 12, ${0.35 + t * 0.5})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  _drawSurface(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a;
    for (const shaft of this.lightShafts) {
      const sway = Math.sin(this.t * 0.7 + shaft.phase) * this.w * 0.02;
      const x = shaft.x + sway;
      const g = ctx.createLinearGradient(x, 0, x, this.h * 0.7);
      g.addColorStop(0, `rgba(255, 250, 220, ${shaft.a * 1.4})`);
      g.addColorStop(0.5, `rgba(200, 230, 240, ${shaft.a * 0.35})`);
      g.addColorStop(1, "rgba(200, 230, 240, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - shaft.w * 0.2, 0);
      ctx.lineTo(x + shaft.w * 0.2, 0);
      ctx.lineTo(x + shaft.w, this.h * 0.75);
      ctx.lineTo(x - shaft.w, this.h * 0.75);
      ctx.closePath();
      ctx.fill();
    }
    // Surface shimmer band
    ctx.fillStyle = `rgba(220, 245, 255, ${0.08 * a})`;
    ctx.fillRect(0, 0, this.w, this.h * 0.12);
    ctx.restore();
  }

  _drawShallow(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a;
    // Rocks
    for (const rock of this.rocks) {
      ctx.fillStyle = "rgba(55, 62, 58, 0.75)";
      ctx.beginPath();
      ctx.ellipse(rock.x, rock.y, rock.r * 1.5, rock.r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(80, 90, 78, 0.55)";
      ctx.beginPath();
      ctx.moveTo(rock.x - rock.r, rock.y);
      ctx.lineTo(rock.x - rock.r * 0.2, rock.y - rock.r * 1.3);
      ctx.lineTo(rock.x + rock.r, rock.y);
      ctx.closePath();
      ctx.fill();
    }
    // Kelp
    for (const k of this.kelp) {
      const sway = Math.sin(this.t * 1.1 + k.phase) * 18;
      ctx.strokeStyle = "rgba(40, 110, 70, 0.75)";
      ctx.lineWidth = k.w * 0.35;
      ctx.beginPath();
      ctx.moveTo(k.x, k.base);
      ctx.quadraticCurveTo(k.x + sway, k.base - k.h * 0.5, k.x + sway * 0.4, k.base - k.h);
      ctx.stroke();
      ctx.strokeStyle = "rgba(70, 150, 90, 0.45)";
      ctx.lineWidth = k.w;
      ctx.beginPath();
      ctx.moveTo(k.x, k.base);
      ctx.quadraticCurveTo(k.x + sway * 1.1, k.base - k.h * 0.55, k.x + sway * 0.5, k.base - k.h);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawCurrent(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a * 0.85;
    if (this.vortex && this.vortex.life > 0) {
      const v = this.vortex;
      ctx.strokeStyle = `rgba(180, 220, 235, ${0.25 * v.life})`;
      ctx.lineWidth = 2;
      for (let i = 1; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.arc(v.x, v.y, 20 * i + (1 - v.life) * 30, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Flow chevrons
    const ang = this.currentAngle;
    ctx.strokeStyle = "rgba(190, 230, 245, 0.2)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i += 1) {
      const x = ((i * 97 + this.t * 40) % this.w);
      const y = ((i * 53 + this.t * 20) % this.h);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * 28, y + Math.sin(ang) * 28);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawTwilight(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a;
    for (const sp of this.sparkles) {
      const tw = 0.2 + Math.abs(Math.sin(sp.phase)) * 0.7;
      ctx.fillStyle = `rgba(160, 230, 255, ${tw * 0.55 * a})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawJelliesAndSquids(ctx) {
    for (const j of this.jellyfish) {
      const pulse = 0.65 + Math.max(0, Math.sin(j.phase)) * 0.4;
      const tentacleWave = Math.sin(j.phase * 1.3);
      ctx.save();
      ctx.globalAlpha = j.alpha ?? 1;
      const g = ctx.createRadialGradient(j.x, j.y, 0, j.x, j.y, j.r * 1.9);
      g.addColorStop(0, `rgba(160, 230, 255, ${0.6 * j.glow * pulse})`);
      g.addColorStop(0.5, `rgba(80, 160, 220, ${0.28 * j.glow})`);
      g.addColorStop(1, "rgba(40, 80, 120, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(j.x, j.y, j.r * pulse, j.r * (0.42 + pulse * 0.18), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(180, 230, 250, ${0.35 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(j.x, j.y, j.r * pulse, j.r * (0.42 + pulse * 0.18), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(140, 210, 240, ${0.4 * pulse})`;
      ctx.lineWidth = 1.2;
      for (let t = -2; t <= 2; t += 1) {
        const sway = tentacleWave * (6 + Math.abs(t) * 2);
        ctx.beginPath();
        ctx.moveTo(j.x + t * 5, j.y + j.r * 0.25 * pulse);
        ctx.quadraticCurveTo(
          j.x + t * 7 + sway,
          j.y + j.r * (1.1 + (1 - pulse) * 0.4),
          j.x + t * 4 + sway * 0.5,
          j.y + j.r * (2.0 + (1 - pulse) * 0.5)
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const s of this.squids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.facing, 1);
      ctx.fillStyle = "rgba(90, 140, 170, 0.7)";
      ctx.beginPath();
      ctx.ellipse(0, 0, s.s * 1.2, s.s * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(120, 200, 230, ${0.35 + Math.sin(s.phase) * 0.2})`;
      ctx.beginPath();
      ctx.arc(s.s * 0.6, 0, s.s * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(150, 210, 230, 0.45)";
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-s.s * 0.8, (i - 1.5) * 3);
        ctx.quadraticCurveTo(-s.s * 1.6, (i - 1.5) * 8, -s.s * 2.2, (i - 1.5) * 4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawDeepExtras(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a;
    // sparse bioluminescent dots
    for (const sp of this.sparkles) {
      const tw = Math.abs(Math.sin(sp.phase * 0.7 + this.t));
      if (tw < 0.4) continue;
      ctx.fillStyle = `rgba(100, 220, 180, ${tw * 0.45 * a})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // soft seafloor hint (explore engine also draws; keep subtle)
    ctx.fillStyle = "rgba(6, 12, 16, 0.35)";
    ctx.beginPath();
    ctx.moveTo(0, this.h * 0.9);
    ctx.lineTo(this.w, this.h * 0.88);
    ctx.lineTo(this.w, this.h);
    ctx.lineTo(0, this.h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawVent(ctx, a) {
    ctx.save();
    ctx.globalAlpha = a;
    for (const v of this.vents) {
      // Chimney
      ctx.fillStyle = "rgba(40, 36, 32, 0.9)";
      ctx.beginPath();
      ctx.moveTo(v.x - 14 * v.s, v.y);
      ctx.lineTo(v.x - 8 * v.s, v.y - 70 * v.s);
      ctx.lineTo(v.x + 10 * v.s, v.y - 68 * v.s);
      ctx.lineTo(v.x + 16 * v.s, v.y);
      ctx.closePath();
      ctx.fill();

      // Black smoker plume
      for (let i = 0; i < 5; i += 1) {
        const py = v.y - 70 * v.s - i * 18 - (this.t * 30 + i * 10) % 40;
        const px = v.x + Math.sin(this.t * 2 + i) * 8;
        const pr = (10 + i * 4) * v.s;
        const g = ctx.createRadialGradient(px, py, 0, px, py, pr);
        g.addColorStop(0, `rgba(60, 50, 45, ${0.45 - i * 0.05})`);
        g.addColorStop(1, "rgba(20, 20, 20, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm glow
      const warm = ctx.createRadialGradient(v.x, v.y - 20, 0, v.x, v.y - 20, 80 * v.s);
      warm.addColorStop(0, "rgba(255, 120, 40, 0.22)");
      warm.addColorStop(0.5, "rgba(200, 60, 20, 0.08)");
      warm.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(v.x, v.y - 20, 80 * v.s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tube worms (관벌레 연출)
    for (const w of this.worms) {
      const sway = Math.sin(this.t * 1.5 + w.phase) * 4;
      ctx.strokeStyle = "rgba(180, 70, 50, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w.vx, w.vy);
      ctx.quadraticCurveTo(w.vx + sway, w.vy - w.h * 0.5, w.vx + sway * 0.3, w.vy - w.h);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 200, 120, 0.85)";
      ctx.beginPath();
      ctx.arc(w.vx + sway * 0.3, w.vy - w.h, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.logShown && a > 0.5) {
      // subtle record stamp in corner of canvas (HUD also shows disclaimer)
      ctx.fillStyle = "rgba(230, 180, 34, 0.35)";
      ctx.font = `${Math.max(11, this.h * 0.018)}px sans-serif`;
      ctx.fillText("DEEP EXPLORATION LOG · ZONE 06", this.w * 0.02, this.h * 0.97);
    }
    ctx.restore();
  }

  _drawMegas(ctx) {
    for (const m of this.megas) {
      if (m.alpha < 0.02) continue;
      ctx.save();
      ctx.globalAlpha = m.alpha;
      ctx.translate(m.x, m.y);
      ctx.scale(m.vx >= 0 ? 1 : -1, 1);
      const s = m.scale;
      if (m.kind === "whale") {
        // Stylized mysticeti silhouette (연출) — modest size, not full-bleed
        ctx.fillStyle = "rgba(30, 45, 58, 0.85)";
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 4.2, s * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * 3.2, -s * 0.2);
        ctx.quadraticCurveTo(s * 5.2, -s * 1.8, s * 4.6, s * 0.4);
        ctx.quadraticCurveTo(s * 3.8, s * 0.3, s * 3.2, 0);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-s * 3.2, s * 0.15, s * 0.9, s * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(180, 210, 230, 0.25)";
        ctx.beginPath();
        ctx.arc(s * 2.6, -s * 0.15, s * 0.12, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Deep elongated silhouette
        ctx.fillStyle = "rgba(20, 40, 48, 0.8)";
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 3.2, s * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(80, 200, 160, 0.35)";
        ctx.beginPath();
        ctx.arc(s * 2.4, -s * 0.1, s * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-s * 1.2, s * 0.15, s * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawSilt(ctx) {
    const d = this.depth;
    // Color & density by depth: bright fine dust → blue haze → dim marine snow
    let rgb = [200, 220, 230];
    let dens = 1;
    if (d < 0.3) {
      rgb = [210, 230, 235];
      dens = 0.85;
    } else if (d < 0.55) {
      rgb = [120, 170, 200];
      dens = 1;
    } else {
      rgb = [160, 175, 185];
      dens = 1.15;
    }
    const n = Math.min(this.silt.length, Math.floor(this.silt.length * dens));
    ctx.save();
    for (let i = 0; i < n; i += 1) {
      const s = this.silt[i];
      if (!s) continue;
      ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${s.a * (0.7 + d * 0.3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawBubbles(ctx) {
    const fade = 1 - this.depth * 0.55;
    ctx.save();
    for (const b of this.bubbles) {
      ctx.globalAlpha = b.a * fade;
      ctx.strokeStyle = "rgba(220, 245, 255, 0.75)";
      ctx.lineWidth = Math.max(0.8, b.r * 0.15);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(200, 235, 255, 0.12)";
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const b of this.mouseBubbles) {
      ctx.globalAlpha = clamp(b.life, 0, 1) * 0.7;
      ctx.strokeStyle = "rgba(230, 250, 255, 0.85)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSonars(ctx) {
    for (const s of this.sonars) {
      const a = clamp(s.life, 0, 1);
      ctx.save();
      // Soft cyan ping — underwater sonar cue (not radar sweep)
      ctx.strokeStyle = `rgba(120, 220, 230, ${0.55 * a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(180, 240, 250, ${0.25 * a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(0, s.r - 10), 0, Math.PI * 2);
      ctx.stroke();
      const g = ctx.createRadialGradient(s.x, s.y, s.r * 0.7, s.x, s.y, s.r);
      g.addColorStop(0, "rgba(100, 200, 220, 0)");
      g.addColorStop(1, `rgba(100, 210, 230, ${0.12 * a})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    const z = this.zone;
    const type = z.particle;
    ctx.save();
    for (const p of this.particles) {
      if (type === "bubble") {
        ctx.strokeStyle = `rgba(220, 245, 255, ${p.a * 0.7})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 1.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(200, 235, 255, ${p.a * 0.25})`;
        ctx.fill();
      } else if (type === "current") {
        ctx.fillStyle = `rgba(190, 230, 245, ${p.a * 0.55})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r * 2.2, p.r * 0.6, this.currentAngle, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === "glow") {
        ctx.fillStyle = `rgba(140, 220, 255, ${p.a * 0.5})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === "snow" || type === "vent") {
        ctx.fillStyle = `rgba(210, 220, 230, ${p.a * 0.4})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(180, 200, 190, ${p.a * 0.35})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

export { zoneAt };
