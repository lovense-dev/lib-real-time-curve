/*!
 * lib-real-time-curve v1.0.0
 * https://github.com/lovense-dev/lib-real-time-curve
 * MIT License
 */
(function (global, factory) {
  typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports) :
  typeof define === 'function' && define.amd ? define(['exports'], factory) :
  (global = typeof globalThis !== 'undefined' ? globalThis : global || self, factory(global.RealTimeCurve = {}));
})(this, (function (exports) { 'use strict';

  /*!
   * lib-real-time-curve
   * A frontend JavaScript library for real-time curve visualization
   * https://github.com/lovense-dev/lib-real-time-curve
   * MIT License
   */

  /**
   * Extra fraction of `duration` kept in the data buffer beyond the visible window
   * so that the leftmost visible segment is never clipped abruptly.
   */
  const PRUNE_BUFFER = 1.05;

  /** @type {RealTimeCurveOptions} */
  const DEFAULTS = {
    /** Minimum y-axis value */
    min: 0,
    /** Maximum y-axis value */
    max: 20,
    /** Visible time window in milliseconds */
    duration: 5000,
    /** Curve / line colour (hex or CSS colour string) */
    lineColor: '#00d4aa',
    /** Line stroke width in pixels */
    lineWidth: 2,
    /** Canvas background colour */
    bgColor: '#0d1117',
    /** Grid line colour */
    gridColor: 'rgba(255,255,255,0.08)',
    /** Axis label colour */
    labelColor: 'rgba(255,255,255,0.5)',
    /** Use Bézier-curve smoothing between data points */
    smooth: true,
    /** Draw background grid lines */
    showGrid: true,
    /** Draw y / x axis labels */
    showLabels: true,
    /** Inner drawing-area padding in pixels */
    padding: { top: 20, right: 10, bottom: 30, left: 45 },
    /**
     * Per-curve configuration for multi-curve mode.
     * Each entry may specify `lineColor` and/or `lineWidth`; omitted properties
     * fall back to the top-level `lineColor` / `lineWidth` options.
     * When omitted the instance operates in single-curve mode (backward-compatible).
     * @type {Array<{lineColor?: string, lineWidth?: number}>|null}
     */
    curves: null,
  };

  /**
   * RealTimeCurve – draws an auto-scrolling real-time curve on a `<canvas>`.
   *
   * @example
   * const curve = new RealTimeCurve('#myCanvas', { min: 0, max: 20 });
   * setInterval(() => curve.push(Math.random() * 20), 100);
   */
  class RealTimeCurve {
    /**
     * @param {HTMLCanvasElement|string} canvas  A `<canvas>` element or a CSS selector for one.
     * @param {Partial<RealTimeCurveOptions>} [options]
     */
    constructor(canvas, options = {}) {
      if (typeof canvas === 'string') {
        canvas = document.querySelector(canvas);
      }
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error('RealTimeCurve: first argument must be a <canvas> element or a CSS selector for one');
      }

      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.options = {
        ...DEFAULTS,
        ...options,
        padding: { ...DEFAULTS.padding, ...(options.padding || {}) },
      };

      // Build the internal curves array.
      // Each entry holds per-curve rendering config and its own data buffer.
      const curvesConfig = Array.isArray(options.curves) && options.curves.length > 0
        ? options.curves
        : null;

      /** @type {Array<{lineColor: string, lineWidth: number, _data: Array<{value:number, time:number}>}>} */
      this._curves = curvesConfig
        ? curvesConfig.map((c) => ({
            lineColor: c.lineColor !== undefined ? c.lineColor : this.options.lineColor,
            lineWidth: c.lineWidth !== undefined ? c.lineWidth : this.options.lineWidth,
            _data: [],
          }))
        : [{ lineColor: this.options.lineColor, lineWidth: this.options.lineWidth, _data: [] }];

      /**
       * Legacy alias for the first curve's data buffer (backward-compatible).
       * @type {Array<{value: number, time: number}>}
       */
      this._data = this._curves[0]._data;

      this._running = false;
      this._rafId = null;

      this._setupCanvas();

      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => {
          this._setupCanvas();
          if (!this._running) this._draw(performance.now());
        });
        this._ro.observe(canvas);
      }

      this._draw(performance.now());
    }

    // ── Public API ─────────────────────────────────────────────────────────────

    /**
     * Push a new value onto the specified curve.
     * Starts the render loop automatically if it is not already running.
     *
     * @param {number} value        The data value to record at the current instant.
     * @param {number} [curveIndex=0]  Zero-based index of the curve to push to (default: 0).
     */
    push(value, curveIndex = 0) {
      if (curveIndex < 0 || curveIndex >= this._curves.length) {
        throw new RangeError(
          `RealTimeCurve: curveIndex ${curveIndex} is out of bounds (0–${this._curves.length - 1})`
        );
      }
      this._curves[curveIndex]._data.push({ value: +value, time: performance.now() });
      if (!this._running) this.start();
    }

    /** Start (or resume) the 60 fps render loop. */
    start() {
      if (this._running) return;
      this._running = true;
      const tick = () => {
        if (!this._running) return;
        const now = performance.now();
        this._prune(now);
        this._draw(now);
        this._rafId = requestAnimationFrame(tick);
      };
      this._rafId = requestAnimationFrame(tick);
    }

    /** Pause the render loop.  The last drawn frame stays visible. */
    stop() {
      this._running = false;
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    /** Remove all stored data points and redraw an empty canvas. */
    clear() {
      for (const curve of this._curves) {
        curve._data.length = 0;
      }
      this.stop();
      this._draw(performance.now());
    }

    /** Stop the render loop, disconnect the ResizeObserver, and release resources. */
    destroy() {
      this.stop();
      if (this._ro) this._ro.disconnect();
    }

    // ── Private helpers ────────────────────────────────────────────────────────

    _setupCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const w = this.canvas.clientWidth || 600;
      const h = this.canvas.clientHeight || 250;
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._w = w;
      this._h = h;
    }

    /** Remove data points that have scrolled completely off the left edge. */
    _prune(now) {
      const cutoff = now - this.options.duration * PRUNE_BUFFER;
      for (const curve of this._curves) {
        let i = 0;
        while (i < curve._data.length && curve._data[i].time < cutoff) i++;
        if (i > 0) curve._data.splice(0, i);
      }
    }

    _draw(now) {
      const { ctx, options, _w: W, _h: H } = this;
      const {
        padding: P, bgColor, gridColor, labelColor,
        min, max, duration, smooth,
        showGrid, showLabels,
      } = options;

      const DW = W - P.left - P.right;
      const DH = H - P.top - P.bottom;

      // ── background ──────────────────────────────────────────────────────────
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, W, H);

      // ── grid lines ──────────────────────────────────────────────────────────
      if (showGrid) {
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;

        for (let i = 1; i < 5; i++) {
          const y = P.top + DH * (i / 5);
          ctx.beginPath();
          ctx.moveTo(P.left, y);
          ctx.lineTo(P.left + DW, y);
          ctx.stroke();
        }
        for (let i = 1; i < 5; i++) {
          const x = P.left + DW * (i / 5);
          ctx.beginPath();
          ctx.moveTo(x, P.top);
          ctx.lineTo(x, P.top + DH);
          ctx.stroke();
        }
      }

      // ── border ──────────────────────────────────────────────────────────────
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(P.left, P.top, DW, DH);

      // ── axis labels ─────────────────────────────────────────────────────────
      if (showLabels) {
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = labelColor;

        // Y-axis (value scale)
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 4; i++) {
          const v = max - (max - min) * (i / 4);
          ctx.fillText(v.toFixed(0), P.left - 6, P.top + DH * (i / 4));
        }

        // X-axis (time, right = "now")
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let i = 0; i <= 5; i++) {
          const ms = duration * (i / 5);
          const x = P.left + DW * (1 - i / 5);
          ctx.fillText(i === 0 ? 'now' : `-${(ms / 1000).toFixed(1)}s`, x, P.top + DH + 5);
        }
      }

      if (this._curves.every((c) => c._data.length < 2)) return;

      // ── map data to canvas coordinates ──────────────────────────────────────
      const range = max - min || 1; // guard against division by zero when min === max
      const toX = (t) => P.left + DW * (1 - (now - t) / duration);
      const toY = (v) => P.top + DH * (1 - Math.min(1, Math.max(0, (v - min) / range)));

      // ── clip to drawing area ─────────────────────────────────────────────────
      ctx.save();
      ctx.beginPath();
      ctx.rect(P.left, P.top, DW, DH);
      ctx.clip();

      for (const curve of this._curves) {
        if (curve._data.length < 2) continue;

        const pts = curve._data.map((d) => ({ x: toX(d.time), y: toY(d.value) }));
        const curveColor = curve.lineColor;
        const curveWidth = curve.lineWidth;

        // gradient fill under the curve
        const grad = ctx.createLinearGradient(0, P.top, 0, P.top + DH);
        grad.addColorStop(0, colorWithAlpha(curveColor, 0.35));
        grad.addColorStop(1, colorWithAlpha(curveColor, 0.02));

        ctx.beginPath();
        curvePath(ctx, pts, smooth);
        ctx.lineTo(pts[pts.length - 1].x, P.top + DH);
        ctx.lineTo(pts[0].x, P.top + DH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // curve line
        ctx.beginPath();
        curvePath(ctx, pts, smooth);
        ctx.strokeStyle = curveColor;
        ctx.lineWidth = curveWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        // dot at the most-recent data point
        const lp = pts[pts.length - 1];
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, curveWidth * 2.5, 0, Math.PI * 2);
        ctx.fillStyle = curveColor;
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // ── Module-level helpers ───────────────────────────────────────────────────────

  /**
   * Build a smooth (Bézier) or linear canvas path through the given points.
   * @param {CanvasRenderingContext2D} ctx
   * @param {Array<{x:number,y:number}>} pts
   * @param {boolean} smooth
   */
  function curvePath(ctx, pts, smooth) {
    ctx.moveTo(pts[0].x, pts[0].y);
    if (smooth) {
      for (let i = 0; i < pts.length - 1; i++) {
        const cx = (pts[i].x + pts[i + 1].x) / 2;
        ctx.bezierCurveTo(cx, pts[i].y, cx, pts[i + 1].y, pts[i + 1].x, pts[i + 1].y);
      }
    } else {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    }
  }

  /**
   * Return a CSS `rgba()` string derived from a 6-digit hex colour with a given alpha.
   * Falls back to returning the original colour string for non-hex inputs.
   * @param {string} color
   * @param {number} alpha  0–1
   * @returns {string}
   */
  function colorWithAlpha(color, alpha) {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      return `rgba(${r},${g},${b},${alpha})`;
    }
    return color;
  }

  exports.RealTimeCurve = RealTimeCurve;
  exports.colorWithAlpha = colorWithAlpha;
  exports.curvePath = curvePath;
  exports.default = RealTimeCurve;

  Object.defineProperty(exports, '__esModule', { value: true });

}));
