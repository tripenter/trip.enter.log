/**
 * Canvas 2D height-field Water Ripple Engine.
 * Two-buffer wave equation + refraction / specular highlight.
 */

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/** deep channel → surface = 70% brighter toward white; depth 0..1 blends back to deep. */
function toneChannel(deep, depth) {
  const surface = deep + (255 - deep) * 0.7;
  return surface + (deep - surface) * depth;
}

/** Attached swatch #24e4da mixed ~20% into current water tone. */
const WATER_TINT = [36, 228, 218];
const WATER_TINT_MIX = 0.2;

function withTint(r, g, b) {
  const m = WATER_TINT_MIX;
  const im = 1 - m;
  return [
    clampByte(r * im + WATER_TINT[0] * m),
    clampByte(g * im + WATER_TINT[1] * m),
    clampByte(b * im + WATER_TINT[2] * m),
  ];
}

function copyBase(pixels, baseMap, x, y, cols, depth) {
  const i = y * cols + x;
  const bi = i * 3;
  const pi = i * 4;
  const [r, g, b] = withTint(
    toneChannel(baseMap[bi], depth),
    toneChannel(baseMap[bi + 1], depth),
    toneChannel(baseMap[bi + 2], depth)
  );
  pixels[pi] = r;
  pixels[pi + 1] = g;
  pixels[pi + 2] = b;
  pixels[pi + 3] = 255;
}

export class WaterRippleEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ reducedMotion?: boolean }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.off = document.createElement("canvas");
    this.offCtx = this.off.getContext("2d", { alpha: false });
    this.reducedMotion = Boolean(options.reducedMotion);
    this.damping = this.reducedMotion ? 0.9 : 0.985;
    this.refraction = this.reducedMotion ? 1.0 : 2.4;
    this.simScale = 2;
    this.cols = 0;
    this.rows = 0;
    this.current = null;
    this.previous = null;
    this.pixels = null;
    this.imageData = null;
    this.baseMap = null;
    /** UI 0..1. Tone uses visualDepth (0%→old 40%, 100%→deepest). */
    this.depth = 0;
    this.visualDepth = 0.4;
    this.raf = 0;
    this.running = false;
    this._lastMoveDrop = 0;

    this.resize = this.resize.bind(this);
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  /**
   * UI depth 0..1. Visual tone starts at former 40% (not full surface bright).
   * @param {number} value 0..1
   */
  setDepth(value) {
    this.depth = Math.max(0, Math.min(1, value));
    // 0% UI → old 40% tone; 100% UI → deepest (original)
    this.visualDepth = 0.4 + this.depth * 0.6;
    document.documentElement.style.setProperty("--water-depth", String(this.visualDepth));
  }

  /** Remapped 0.4..1 tone used when sampling water color. */
  getToneDepth() {
    return this.visualDepth ?? 0.4 + this.depth * 0.6;
  }

  /**
   * Mouse wheel → dive deeper / rise. Returns current depth.
   * @param {number} deltaY
   */
  scrollDepth(deltaY) {
    const step = this.reducedMotion ? 0.035 : 0.055;
    this.setDepth(this.depth + Math.sign(deltaY) * Math.min(1, Math.abs(deltaY) / 120) * step);
    return this.depth;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => {
      this.step();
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

    const mobile = cssW < 720;
    this.simScale = mobile ? 3 : 2;
    if (this.reducedMotion) this.simScale = Math.max(this.simScale, 3);

    this.cols = Math.max(32, Math.ceil(this.canvas.width / this.simScale));
    this.rows = Math.max(32, Math.ceil(this.canvas.height / this.simScale));
    const n = this.cols * this.rows;
    this.current = new Float32Array(n);
    this.previous = new Float32Array(n);
    this.imageData = this.offCtx.createImageData(this.cols, this.rows);
    this.pixels = this.imageData.data;
    this.off.width = this.cols;
    this.off.height = this.rows;
    this._buildBaseMap();
  }

  _buildBaseMap() {
    const { cols, rows } = this;
    const map = new Uint8ClampedArray(cols * rows * 3);
    for (let y = 0; y < rows; y += 1) {
      const v = y / Math.max(rows - 1, 1);
      const r0 = 4 + v * 8;
      const g0 = 22 + (1 - v) * 48;
      const b0 = 36 + (1 - v) * 70;
      for (let x = 0; x < cols; x += 1) {
        const u = x / Math.max(cols - 1, 1);
        const wave =
          Math.sin(u * 18 + v * 7) * 6 +
          Math.sin(u * 41 - v * 13) * 3 +
          Math.cos((u + v) * 27) * 4;
        const i = (y * cols + x) * 3;
        map[i] = clampByte(r0 + wave * 0.15 + u * 10);
        map[i + 1] = clampByte(g0 + wave * 0.55);
        map[i + 2] = clampByte(b0 + wave * 0.8 + (1 - u) * 12);
      }
    }
    this.baseMap = map;
  }

  /**
   * @param {number} canvasX
   * @param {number} canvasY
   * @param {number} radius
   * @param {number} strength
   */
  disturb(canvasX, canvasY, radius, strength) {
    if (!this.current) return;
    const cx = (canvasX / this.canvas.width) * this.cols;
    const cy = (canvasY / this.canvas.height) * this.rows;
    const r = Math.max(1, radius / this.simScale);
    const r2 = r * r;
    const { cols, rows, current } = this;
    const x0 = Math.max(1, Math.floor(cx - r));
    const x1 = Math.min(cols - 2, Math.ceil(cx + r));
    const y0 = Math.max(1, Math.floor(cy - r));
    const y1 = Math.min(rows - 2, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const falloff = 1 - d2 / r2;
        current[y * cols + x] += strength * falloff * falloff;
      }
    }
  }

  trail(canvasX, canvasY, speed) {
    const now = performance.now();
    if (now - this._lastMoveDrop < 12) return;
    this._lastMoveDrop = now;
    const amp = this.reducedMotion ? 0.35 : 1;
    const strength = Math.min(2.8, 0.12 + speed * 0.045) * amp;
    const radius = Math.min(28, 6 + speed * 0.35);
    if (strength < 0.08) return;
    this.disturb(canvasX, canvasY, radius, strength);
  }

  splash(canvasX, canvasY) {
    const amp = this.reducedMotion ? 0.55 : 1;
    this.disturb(canvasX, canvasY, 56, 14 * amp);
    this.disturb(canvasX, canvasY, 24, -5.5 * amp);
    this.disturb(canvasX, canvasY, 90, 2.2 * amp);
  }

  /** Peak absolute height — used by lab verification. */
  energy() {
    if (!this.current) return 0;
    let max = 0;
    for (let i = 0; i < this.current.length; i += 1) {
      const a = Math.abs(this.current[i]);
      if (a > max) max = a;
    }
    return max;
  }

  step() {
    const { cols, rows, damping } = this;
    const passes = this.reducedMotion ? 1 : 2;
    for (let p = 0; p < passes; p += 1) {
      const current = this.current;
      const previous = this.previous;
      for (let y = 1; y < rows - 1; y += 1) {
        const row = y * cols;
        for (let x = 1; x < cols - 1; x += 1) {
          const i = row + x;
          const sum =
            current[i - 1] + current[i + 1] + current[i - cols] + current[i + cols];
          previous[i] = (sum / 2 - previous[i]) * damping;
        }
      }
      this.current = previous;
      this.previous = current;
    }
  }

  render() {
    const { cols, rows, current, pixels, baseMap, refraction } = this;
    const depth = this.getToneDepth();
    const lightX = 0.35;
    const lightY = -0.55;
    const lightZ = 0.75;
    const invLen = 1 / Math.hypot(lightX, lightY, lightZ);
    const lx = lightX * invLen;
    const ly = lightY * invLen;
    const lz = lightZ * invLen;
    // Deeper water: slightly less specular, more muted foam
    const specMul = 1.15 - depth * 0.45;
    const foamMul = 1.1 - depth * 0.35;

    for (let y = 1; y < rows - 1; y += 1) {
      for (let x = 1; x < cols - 1; x += 1) {
        const i = y * cols + x;
        const nx = (current[i - 1] - current[i + 1]) * 0.5;
        const ny = (current[i - cols] - current[i + cols]) * 0.5;

        let sx = Math.round(x + nx * refraction * 12);
        let sy = Math.round(y + ny * refraction * 12);
        if (sx < 0) sx = 0;
        else if (sx >= cols) sx = cols - 1;
        if (sy < 0) sy = 0;
        else if (sy >= rows) sy = rows - 1;
        const bi = (sy * cols + sx) * 3;

        const nz = 1;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const ndotl = Math.max(
          0,
          (nx / nLen) * lx + (ny / nLen) * ly + (nz / nLen) * lz
        );
        const spec = Math.pow(ndotl, 22) * 95 * specMul;
        const slope = Math.min(1, Math.hypot(nx, ny) * 2.2);
        const foam = Math.max(0, Math.min(70, (Math.abs(current[i]) * 7 + slope * 28) * foamMul));

        const [br, bg, bb] = withTint(
          toneChannel(baseMap[bi], depth),
          toneChannel(baseMap[bi + 1], depth),
          toneChannel(baseMap[bi + 2], depth)
        );

        const pi = i * 4;
        pixels[pi] = clampByte(br + spec * 0.9 + foam * 0.55);
        pixels[pi + 1] = clampByte(bg + spec + foam * 0.75);
        pixels[pi + 2] = clampByte(bb + spec * 1.05 + foam);
        pixels[pi + 3] = 255;
      }
    }

    for (let x = 0; x < cols; x += 1) {
      copyBase(pixels, baseMap, x, 0, cols, depth);
      copyBase(pixels, baseMap, x, rows - 1, cols, depth);
    }
    for (let y = 0; y < rows; y += 1) {
      copyBase(pixels, baseMap, 0, y, cols, depth);
      copyBase(pixels, baseMap, cols - 1, y, cols, depth);
    }

    this.offCtx.putImageData(this.imageData, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(this.off, 0, 0, this.canvas.width, this.canvas.height);
  }
}
