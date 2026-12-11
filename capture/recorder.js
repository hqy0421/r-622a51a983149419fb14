
import { inspectAnimations, readCompositorStyles } from '../transition/pseudos.js';
import { measureLayout } from './geometry.js';
import { takeScreenshot } from './screenshot.js';

export class Recorder {
  #viewport;
  #origin;
  #plateId;
  #phase = 'preparing';
  #raf;
  #timer;
  #exposure = null;
  #running = false;
  #frames = [];
  #images = {};
  #events = [];
  #notes = [];
  #lastFrame = null;
  #earlyAt = null;

  constructor(viewport, id, plateId = null, start = performance.now()) {
    this.#viewport = viewport;
    this.id = id;
    this.#plateId = plateId;
    this.#origin = start;
  }

  elapsed(at = performance.now()) {
    return Math.max(0, Math.round((at - this.#origin) * 100) / 100);
  }

  phase(value) {
    this.#phase = value;
    this.#events.push({ phase: value, at: this.elapsed() });
  }

  note(key, detail) {
    this.#notes.push({ key, detail, at: this.elapsed() });
  }

  /**
   * Records the operator's active early-termination intent at its real time.
   * The frame sampling phase is left untouched so frames captured in the
   * final moments of the skipped animation keep their 'play' provenance.
   */
  markEarly(at = performance.now()) {
    if (this.#earlyAt !== null) {
      return this.#earlyAt;
    }
    this.#earlyAt = this.elapsed(at);
    this.#events.push({ phase: 'skip', at: this.#earlyAt });
    return this.#earlyAt;
  }

  get earlyAt() {
    return this.#earlyAt;
  }

  start() {
    if (this.#running) {
      return;
    }
    this.#running = true;
    const tick = at => {
      if (!this.#running) {
        return;
      }
      const timed = this.#phase === 'ready' || this.#phase === 'committed';
      const phase = timed ? 'play' : this.#phase;
      const layers = readCompositorStyles(document.documentElement, phase);
      const layout = measureLayout(this.#viewport, this.#plateId);
      const frame = {
        index: this.#frames.length,
        at: this.elapsed(at),
        gap: this.#lastFrame === null ? null : Math.round((at - this.#lastFrame) * 100) / 100,
        phase,
        layers,
        animations: Object.keys(layers).length ? inspectAnimations(document) : [],
        layout
      };
      this.#frames.push(frame);
      this.#lastFrame = at;
      this.#raf = requestAnimationFrame(tick);
    };
    this.#raf = requestAnimationFrame(tick);
  }

  async still(key) {
    const layout = measureLayout(this.#viewport, this.#plateId);
    const at = this.elapsed();
    try {
      const exposure = await takeScreenshot();
      this.#images[key] = {
        key,
        at,
        observedThrough: this.elapsed(exposure.t1),
        layout,
        media: exposure.media,
        error: exposure.error ?? null
      };
      if (exposure.error) {
        this.note('screenshot-' + key, exposure.error);
      }
    } catch (error) {
      this.note('screenshot-' + key, error.message);
    }
  }

  watchMiddle(ms) {
    this.#timer = setTimeout(() => {
      this.#exposure = this.still('middle');
    }, Math.round(ms * .42));
  }

  async waitForExposure() {
    clearTimeout(this.#timer);
    await this.#exposure;
  }

  stop() {
    this.#running = false;
    cancelAnimationFrame(this.#raf);
    clearTimeout(this.#timer);
    return {
      id: this.id,
      frames: this.#frames.slice(),
      images: { ...this.#images },
      events: this.#events.slice(),
      notes: this.#notes.slice(),
      elapsed: this.elapsed()
    };
  }
}
