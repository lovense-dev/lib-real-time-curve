# lib-real-time-curve

A lightweight frontend JavaScript library for **real-time curve visualization**.  
Draws an auto-scrolling, animated curve on a `<canvas>` element as dynamic values arrive — ideal for visualizing sensor readings, device intensity, audio levels, or any continuously-changing metric.

---

## ✨ Demo

Open **[demo/index.html](./demo/index.html)** in your browser (or deploy the repo to GitHub Pages with the root as the serving directory).

The demo visualizes the vibration-intensity sequence `0 2 4 6 6 6 8 12 18 8 6 0` from a device that reports a value every **100 ms**.

---

## Installation

```bash
npm install lib-real-time-curve
```

Or load the pre-built UMD bundle directly in a `<script>` tag:

```html
<script src="dist/lib-real-time-curve.umd.js"></script>
```

---

## Quick Start

```js
import RealTimeCurve from 'lib-real-time-curve';

// Attach to a <canvas> element
const curve = new RealTimeCurve('#myCanvas', {
  min: 0,       // y-axis minimum
  max: 20,      // y-axis maximum
  duration: 5000,  // visible time window in ms
  lineColor: '#00d4aa',
});

// Push a value whenever your device / sensor reports one
const values = [0, 2, 4, 6, 6, 6, 8, 12, 18, 8, 6, 0];
let i = 0;
setInterval(() => curve.push(values[i++ % values.length]), 100);
```

```html
<canvas id="myCanvas" style="width:600px;height:250px;"></canvas>
```

---

## API

### `new RealTimeCurve(canvas, options?)`

| Parameter | Type | Description |
|-----------|------|-------------|
| `canvas` | `HTMLCanvasElement \| string` | Canvas element or CSS selector |
| `options` | `object` | See **Options** below |

### Instance methods

| Method | Description |
|--------|-------------|
| `push(value, curveIndex?)` | Record a new data point at the current timestamp; `curveIndex` selects which curve (default `0`); starts the render loop automatically |
| `start()` | Start / resume the 60 fps render loop |
| `stop()` | Pause rendering; the last frame stays visible |
| `clear()` | Remove all stored data and redraw an empty canvas |
| `destroy()` | Stop rendering and disconnect the ResizeObserver |

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `min` | `number` | `0` | Y-axis minimum value |
| `max` | `number` | `20` | Y-axis maximum value |
| `duration` | `number` | `5000` | Visible time window in ms |
| `lineColor` | `string` | `'#00d4aa'` | Curve colour (hex or any CSS colour) |
| `lineWidth` | `number` | `2` | Stroke width in px |
| `bgColor` | `string` | `'#0d1117'` | Canvas background colour |
| `gridColor` | `string` | `'rgba(255,255,255,0.08)'` | Grid line colour |
| `labelColor` | `string` | `'rgba(255,255,255,0.5)'` | Axis label colour |
| `smooth` | `boolean` | `true` | Bézier-curve smoothing between points |
| `showGrid` | `boolean` | `true` | Draw background grid lines |
| `showLabels` | `boolean` | `true` | Draw y/x axis labels |
| `padding` | `object` | `{top:20,right:10,bottom:30,left:45}` | Inner drawing-area padding in px |
| `curves` | `array` | `null` | Per-curve config objects `[{ lineColor?, lineWidth? }, …]` — enables multi-curve mode (see below) |

---

## Multiple curves on one canvas

Pass a `curves` array to display several data series simultaneously on a single `<canvas>`.  
Each entry may override `lineColor` and/or `lineWidth`; omitted properties fall back to the top-level option values.

```js
const chart = new RealTimeCurve('#myCanvas', {
  min: 0,
  max: 20,
  duration: 5000,
  curves: [
    { lineColor: '#00d4aa' }, // curve 0 – e.g. vibration
    { lineColor: '#ff7b54' }, // curve 1 – e.g. rotation
  ],
});

// Push values to each curve by zero-based index
chart.push(vibrationValue);       // index 0 (default)
chart.push(rotationValue, 1);     // index 1
```

All curves share the same y-axis scale (`min` / `max`) and time window (`duration`), making it easy to compare the intensity of multiple device modes side-by-side.

> **Backward-compatible:** existing code that creates `new RealTimeCurve(canvas, options)` without `curves` continues to work exactly as before. `push(value)` still addresses the single curve (index 0).

---

## Build from source

```bash
npm install
npm run build   # outputs dist/
```

---

## Browser support

All modern browsers that support `<canvas>` and `requestAnimationFrame`.  
`ResizeObserver` is used for responsive sizing when available.

---

## License

MIT
