/**
 * Pointer state for Water Engine (and later Fish Engine).
 * Tracks canvas-space position + velocity.
 */
export class InteractionManager {
  /**
   * @param {HTMLElement} target
   */
  constructor(target) {
    this.target = target;
    this.x = 0;
    this.y = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.inside = false;
    this.down = false;
    this._listeners = { move: new Set(), down: new Set(), up: new Set(), leave: new Set() };
    this._onPointer = this._onPointer.bind(this);
    this._onLeave = this._onLeave.bind(this);

    target.addEventListener("pointermove", this._onPointer, { passive: true });
    target.addEventListener("pointerdown", this._onPointer, { passive: true });
    target.addEventListener("pointerup", this._onPointer, { passive: true });
    target.addEventListener("pointerleave", this._onLeave, { passive: true });
    target.addEventListener("pointercancel", this._onLeave, { passive: true });
  }

  on(event, fn) {
    this._listeners[event]?.add(fn);
    return () => this._listeners[event]?.delete(fn);
  }

  destroy() {
    this.target.removeEventListener("pointermove", this._onPointer);
    this.target.removeEventListener("pointerdown", this._onPointer);
    this.target.removeEventListener("pointerup", this._onPointer);
    this.target.removeEventListener("pointerleave", this._onLeave);
    this.target.removeEventListener("pointercancel", this._onLeave);
  }

  _emit(event, payload) {
    this._listeners[event]?.forEach((fn) => fn(payload));
  }

  _coords(event) {
    const rect = this.target.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * this.target.width;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * this.target.height;
    return { x, y, rect };
  }

  _onPointer(event) {
    const { x, y } = this._coords(event);
    this.prevX = this.x;
    this.prevY = this.y;
    this.x = x;
    this.y = y;
    this.vx = x - this.prevX;
    this.vy = y - this.prevY;
    this.speed = Math.hypot(this.vx, this.vy);
    this.inside = true;

    const payload = {
      x,
      y,
      vx: this.vx,
      vy: this.vy,
      speed: this.speed,
      pointerType: event.pointerType,
      buttons: event.buttons,
    };

    if (event.type === "pointerdown") {
      this.down = true;
      this._emit("down", payload);
    } else if (event.type === "pointerup") {
      this.down = false;
      this._emit("up", payload);
    } else {
      this._emit("move", payload);
    }
  }

  _onLeave() {
    this.inside = false;
    this.down = false;
    this.speed = 0;
    this.vx = 0;
    this.vy = 0;
    this._emit("leave", { x: this.x, y: this.y });
  }
}
