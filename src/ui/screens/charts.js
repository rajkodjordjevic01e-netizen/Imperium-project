// Minimal SVG line chart (no dependencies).
import { h } from '../dom.js';
import { fmtNum } from '../../core/util.js';
export function lineChart(points, opts = {}) {
  const W = opts.w || 420, H = opts.h || 120, pad = 28;
  const svg = h('svg:svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: { maxWidth: W + 'px' } });
  if (points.length < 2) return svg;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(...ys) || 1;
  const X = (x) => pad + (x - x0) / Math.max(1, x1 - x0) * (W - pad - 6), Y = (y) => H - 16 - (y - y0) / Math.max(1e-9, y1 - y0) * (H - 24);
  svg.append(h('svg:line', { x1: pad, y1: H - 16, x2: W - 6, y2: H - 16, stroke: '#6b5636' }));
  svg.append(h('svg:path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(''), fill: 'none', stroke: opts.color || '#d4a94a', 'stroke-width': 2 }));
  const t1 = h('svg:text', { x: 2, y: 12, fill: '#a8977a', 'font-size': 10 }); t1.textContent = fmtNum(y1); svg.append(t1);
  const t2 = h('svg:text', { x: pad, y: H - 3, fill: '#a8977a', 'font-size': 10 }); t2.textContent = 'year ' + x0; svg.append(t2);
  const t3 = h('svg:text', { x: W - 50, y: H - 3, fill: '#a8977a', 'font-size': 10 }); t3.textContent = 'year ' + x1; svg.append(t3);
  return svg;
}
