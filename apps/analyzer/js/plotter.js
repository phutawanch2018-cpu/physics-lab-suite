/* =========================================================================
 * plotter.js - Publication-grade XML-safe SVG Plotter & PNG Exporter
 * Supports:
 *  - Interactive Single-Y plot (scatter/line, best-fit curve, shaded area [a,b])
 *  - Interactive Dual-Y plot (Left Blue Y1, Right Orange Y2)
 *  - Residual plot (y - y_hat vs x)
 *  - Numerical derivative plot (dy/dx vs x)
 *  - Electrical Power Triangle diagram (P, Q, S, phi)
 *  - Instantaneous Power waveform p(t) = y1 * y2
 *  - Clean standalone SVG exports & 2x PNG rasterizer
 * ========================================================================= */

import {
  FitModelType,
  evalModel,
  formatSig,
  formatFixed,
  formatModelEquation,
  getModelR2,
} from './analyzer.js';

export function escapeXml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function niceTicks(minVal, maxVal, count = 5) {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0, 1];
  if (Math.abs(maxVal - minVal) < 1e-18) {
    const d = Math.abs(minVal) || 1;
    return [minVal - d, minVal, minVal + d];
  }
  const ticks = [];
  for (let i = 0; i <= count; i++) {
    ticks.push(minVal + (i / count) * (maxVal - minVal));
  }
  return ticks;
}

function fmtTick(v) {
  if (Math.abs(v) < 1e-12) return '0';
  const a = Math.abs(v);
  if (a >= 1e4 || (a < 1e-2 && a > 0)) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

function getThemePalette(theme = 'light', standalone = false) {
  if (standalone || theme === 'light') {
    return {
      bg: '#ffffff',
      plotBg: '#fafcff',
      title: '#0f172a',
      subtitle: '#475569',
      axisText: '#334155',
      grid: '#e2e8f0',
      zeroLine: '#94a3b8',
      border: '#334155',
      y1: '#1d4ed8',
      y1Fill: 'rgba(29, 78, 216, 0.14)',
      y2: '#ea580c',
      y2Fill: 'rgba(234, 88, 12, 0.14)',
      fit: '#dc2626',
      areaFill: 'rgba(5, 150, 105, 0.22)',
      areaStroke: '#059669',
      deriv: '#7c3aed',
      derivFill: 'rgba(124, 58, 237, 0.14)',
      power: '#0d9488',
      powerFill: 'rgba(13, 148, 136, 0.16)',
      residPos: '#1d4ed8',
      residNeg: '#dc2626',
      dotStroke: '#ffffff',
    };
  }
  return {
    bg: '#111827',
    plotBg: '#0b1120',
    title: '#f1f5f9',
    subtitle: '#94a3b8',
    axisText: '#cbd5e1',
    grid: '#1e293b',
    zeroLine: '#475569',
    border: '#64748b',
    y1: '#38bdf8',
    y1Fill: 'rgba(56, 189, 248, 0.18)',
    y2: '#fb923c',
    y2Fill: 'rgba(251, 146, 60, 0.18)',
    fit: '#f87171',
    areaFill: 'rgba(52, 211, 153, 0.24)',
    areaStroke: '#34d399',
    deriv: '#a78bfa',
    derivFill: 'rgba(167, 139, 250, 0.18)',
    power: '#2dd4bf',
    powerFill: 'rgba(45, 212, 191, 0.18)',
    residPos: '#38bdf8',
    residNeg: '#f87171',
    dotStroke: '#0f172a',
  };
}

export function buildSingleYPlotSvg(ds, analysis, options = {}) {
  const {
    theme = 'light',
    standalone = false,
    showArea = false,
    connectPoints = false,
    showPointLabels = false,
    bounded = null,
    activeModel = analysis.activeModel,
  } = options;

  const pal = getThemePalette(theme, standalone);
  const { stats, quad, expf, sinef, gaussf } = analysis;

  // Compact vertical proportions so Title + Equation + Plot + X-Axis Label fit cleanly in a standard viewport
  const W = 900, H = 500;
  const padL = 82, padR = 28, padT = 64, padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const samples = activeModel === FitModelType.SINUSOIDAL ? 600 : 200;

  let minX = Math.min(...ds.x);
  let maxX = Math.max(...ds.x);
  const dataMinY = Math.min(...ds.y);
  let minY = dataMinY;
  let maxY = Math.max(...ds.y);

  if (showArea) {
    minY = Math.min(minY, 0);
    maxY = Math.max(maxY, 0);
  }

  for (let s = 0; s <= samples; s++) {
    const sx = minX + (s / samples) * (maxX - minX);
    const sy = evalModel(activeModel, sx, stats, quad, expf, sinef, gaussf);
    if (Number.isFinite(sy)) {
      const dataSpan = Math.max(Math.abs(stats.max_y - stats.min_y), 1);
      if (Math.abs(sy - stats.mean_y) < dataSpan * 8) {
        minY = Math.min(minY, sy);
        maxY = Math.max(maxY, sy);
      }
    }
  }

  const spanX = maxX - minX > 1e-18 ? maxX - minX : 1;
  const spanY = maxY - minY > 1e-18 ? maxY - minY : 1;
  minX -= 0.04 * spanX;
  maxX += 0.04 * spanX;

  // Clamp minY to 0 when all measured data are non-negative
  const nonNegativeData = dataMinY >= 0;
  if (nonNegativeData && minY >= -1e-12) {
    minY = 0;
  } else {
    minY -= 0.09 * spanY;
  }
  maxY += 0.09 * spanY;

  const toPx = (xv) => padL + ((xv - minX) / (maxX - minX)) * plotW;
  const toPy = (yv) => padT + plotH - ((yv - minY) / (maxY - minY)) * plotH;

  const modelTitleMap = {
    linear: 'Linear Fit',
    quadratic: 'Quadratic Fit',
    exponential: 'Exponential Fit',
    gaussian: 'Gaussian Fit',
    sinusoidal: 'Sinusoidal Fit',
  };
  const eq = formatModelEquation(activeModel, stats, quad, expf, sinef, gaussf);
  const r2 = getModelR2(activeModel, stats, quad, expf, sinef, gaussf);
  const subtitle = `${modelTitleMap[activeModel] || 'Fit'}: ${eq}   |   R² = ${formatFixed(r2, 5)}`;

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;margin:0 auto" data-plot="single-y" data-minx="${minX}" data-maxx="${maxX}" data-miny="${minY}" data-maxy="${maxY}" data-padl="${padL}" data-padt="${padT}" data-plotw="${plotW}" data-ploth="${plotH}">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="${standalone ? 0 : 12}"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<text x="${W / 2}" y="26" font-family="system-ui, -apple-system, sans-serif" font-size="15.5" font-weight="700" fill="${pal.title}" text-anchor="middle">${escapeXml(ds.meta.title)}</text>`,
    `<text x="${W / 2}" y="47" font-family="ui-monospace, Consolas, monospace" font-size="11" fill="${pal.subtitle}" text-anchor="middle">${escapeXml(subtitle)}</text>`
  );

  // Grid & Ticks
  const xTicks = niceTicks(minX, maxX, 5);
  const yTicks = niceTicks(minY, maxY, 5);
  for (const tx of xTicks) {
    const gx = toPx(tx);
    parts.push(
      `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${gx}" y="${padT + plotH + 18}" font-family="ui-monospace, monospace" font-size="11" fill="${pal.axisText}" text-anchor="middle">${escapeXml(fmtTick(tx))}</text>`
    );
  }
  for (const ty of yTicks) {
    const gy = toPy(ty);
    parts.push(
      `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${padL - 9}" y="${gy}" font-family="ui-monospace, monospace" font-size="11" fill="${pal.axisText}" text-anchor="end" dominant-baseline="middle">${escapeXml(fmtTick(ty))}</text>`
    );
  }

  // Zero reference lines if strictly inside plot
  if (minY < 0 && maxY > 0) {
    const y0 = toPy(0);
    parts.push(`<line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zeroLine}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  }
  if (minX < 0 && maxX > 0) {
    const x0 = toPx(0);
    parts.push(`<line x1="${x0}" y1="${padT}" x2="${x0}" y2="${padT + plotH}" stroke="${pal.zeroLine}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  }

  // Shaded Area Under Curve [a, b]
  if (showArea) {
    const yBase = toPy(Math.max(minY, Math.min(maxY, 0)));
    let pts = [];
    if (bounded && bounded.polygonPts && bounded.polygonPts.length >= 2) {
      pts = bounded.polygonPts;
    } else {
      pts = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i] })).sort((a, b) => a.x - b.x);
    }
    if (pts.length >= 2) {
      const poly = [
        `${toPx(pts[0].x).toFixed(2)},${yBase.toFixed(2)}`,
        ...pts.map((p) => `${toPx(p.x).toFixed(2)},${toPy(p.y).toFixed(2)}`),
        `${toPx(pts[pts.length - 1].x).toFixed(2)},${yBase.toFixed(2)}`,
      ].join(' ');
      parts.push(`<polygon points="${poly}" fill="${pal.areaFill}" stroke="${pal.areaStroke}" stroke-width="1" stroke-opacity="0.6"/>`);
    }
  }

  // Fitted Curve
  const fitPts = [];
  for (let s = 0; s <= samples; s++) {
    const sx = minX + (s / samples) * (maxX - minX);
    const sy = evalModel(activeModel, sx, stats, quad, expf, sinef, gaussf);
    if (!Number.isFinite(sy)) continue;
    const px = toPx(sx);
    const py = toPy(sy);
    if (py >= padT - 40 && py <= padT + plotH + 40) {
      fitPts.push(`${px.toFixed(2)},${py.toFixed(2)}`);
    }
  }
  if (fitPts.length >= 2) {
    parts.push(`<polyline fill="none" stroke="${pal.fit}" stroke-width="2.2" stroke-dasharray="7,4" points="${fitPts.join(' ')}"/>`);
  }

  // Connect Points Line (optional or auto for large datasets)
  const n = ds.x.length;
  const order = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i], idx: i })).sort((a, b) => a.x - b.x);
  if (connectPoints || n > 120) {
    const linePts = order.map((p) => `${toPx(p.x).toFixed(2)},${toPy(p.y).toFixed(2)}`).join(' ');
    parts.push(`<polyline fill="none" stroke="${pal.y1}" stroke-width="1.8" stroke-opacity="0.85" points="${linePts}"/>`);
  }

  // Measured Data Points
  if (n <= 250) {
    for (let i = 0; i < n; i++) {
      const px = toPx(ds.x[i]);
      const py = toPy(ds.y[i]);
      parts.push(
        `<circle class="plot-pt" data-idx="${i}" cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="4" fill="${pal.y1}" stroke="${pal.dotStroke}" stroke-width="1.3"/>`
      );
      if (showPointLabels && n <= 35) {
        parts.push(
          `<text x="${(px + 6).toFixed(2)}" y="${(py - 6).toFixed(2)}" font-family="ui-monospace, monospace" font-size="9.5" fill="${pal.axisText}">(${fmtTick(ds.x[i])}, ${fmtTick(ds.y[i])})</text>`
        );
      }
    }
  }

  // Outer Frame
  parts.push(`<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.5"/>`);

  // Legend
  const lx = padL + 14, ly = padT + 18;
  parts.push(
    `<g transform="translate(${lx},${ly})">`,
    `<circle cx="6" cy="0" r="3.8" fill="${pal.y1}"/>`,
    `<text x="16" y="4" font-family="system-ui, sans-serif" font-size="11" fill="${pal.axisText}">${escapeXml(ds.meta.ylabel)} (Measured)</text>`,
    `<line x1="0" y1="16" x2="14" y2="16" stroke="${pal.fit}" stroke-width="2" stroke-dasharray="5,3"/>`,
    `<text x="18" y="20" font-family="system-ui, sans-serif" font-size="11" fill="${pal.axisText}">${escapeXml(modelTitleMap[activeModel] || 'Fit')}</text>`,
    showArea ? `<rect x="0" y="28" width="12" height="9" fill="${pal.areaFill}" stroke="${pal.areaStroke}" stroke-width="1"/><text x="18" y="36" font-family="system-ui, sans-serif" font-size="11" fill="${pal.axisText}">Area ∫y dx</text>` : '',
    `</g>`
  );

  // Axis Labels
  parts.push(
    `<text x="${padL + plotW / 2}" y="${H - 14}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${pal.title}" text-anchor="middle">${escapeXml(ds.meta.xlabel)}</text>`,
    `<text x="22" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${pal.title}" text-anchor="middle" transform="rotate(-90 22 ${padT + plotH / 2})">${escapeXml(ds.meta.ylabel)}</text>`,
    `<g class="plot-crosshair" style="display:none;pointer-events:none">`,
    `<line class="ch-v" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="${pal.zeroLine}" stroke-width="1" stroke-dasharray="3,3"/>`,
    `<circle class="ch-dot" cx="0" cy="0" r="6" fill="none" stroke="${pal.fit}" stroke-width="2"/>`,
    `</g>`,
    `</svg>`
  );
  return parts.join('\n');
}

export function buildDualYPlotSvg(ds, options = {}) {
  const { theme = 'light', standalone = false } = options;
  const pal = getThemePalette(theme, standalone);

  const W = 940, H = 500;
  const padL = 86, padR = 94, padT = 64, padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  let minX = Math.min(...ds.x);
  let maxX = Math.max(...ds.x);
  let minY1 = Math.min(...ds.y);
  let maxY1 = Math.max(...ds.y);
  let minY2 = Math.min(...ds.y2);
  let maxY2 = Math.max(...ds.y2);

  const spanX = maxX - minX > 1e-18 ? maxX - minX : 1;
  const spanY1 = maxY1 - minY1 > 1e-18 ? maxY1 - minY1 : 1;
  const spanY2 = maxY2 - minY2 > 1e-18 ? maxY2 - minY2 : 1;

  minX -= 0.04 * spanX; maxX += 0.04 * spanX;
  minY1 -= 0.09 * spanY1; maxY1 += 0.09 * spanY1;
  minY2 -= 0.09 * spanY2; maxY2 += 0.09 * spanY2;

  const toPx = (xv) => padL + ((xv - minX) / (maxX - minX)) * plotW;
  const toPy1 = (yv) => padT + plotH - ((yv - minY1) / (maxY1 - minY1)) * plotH;
  const toPy2 = (yv) => padT + plotH - ((yv - minY2) / (maxY2 - minY2)) * plotH;

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;margin:0 auto" data-plot="dual-y" data-minx="${minX}" data-maxx="${maxX}" data-padl="${padL}" data-padt="${padT}" data-plotw="${plotW}" data-ploth="${plotH}">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="${standalone ? 0 : 12}"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<text x="${W / 2}" y="26" font-family="system-ui, sans-serif" font-size="15.5" font-weight="700" fill="${pal.title}" text-anchor="middle">${escapeXml(ds.meta.title)}</text>`,
    `<line x1="${W / 2 - 220}" y1="47" x2="${W / 2 - 190}" y2="47" stroke="${pal.y1}" stroke-width="2.6"/>`,
    `<text x="${W / 2 - 184}" y="51" font-family="system-ui, sans-serif" font-size="11.5" fill="${pal.y1}" font-weight="700">Left: ${escapeXml(ds.meta.ylabel)}</text>`,
    `<line x1="${W / 2 + 20}" y1="47" x2="${W / 2 + 50}" y2="47" stroke="${pal.y2}" stroke-width="2.6" stroke-dasharray="6,3"/>`,
    `<text x="${W / 2 + 56}" y="51" font-family="system-ui, sans-serif" font-size="11.5" fill="${pal.y2}" font-weight="700">Right: ${escapeXml(ds.meta.y2label)}</text>`
  );

  for (let g = 0; g <= 5; g++) {
    const frac = g / 5;
    const gx = padL + frac * plotW;
    const gy = padT + plotH - frac * plotH;
    const vx = minX + frac * (maxX - minX);
    const vy1 = minY1 + frac * (maxY1 - minY1);
    const vy2 = minY2 + frac * (maxY2 - minY2);
    parts.push(
      `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${gx}" y="${padT + plotH + 18}" font-family="ui-monospace, monospace" font-size="11" fill="${pal.axisText}" text-anchor="middle">${escapeXml(fmtTick(vx))}</text>`,
      `<text x="${padL - 8}" y="${gy}" font-family="ui-monospace, monospace" font-size="11" fill="${pal.y1}" text-anchor="end" dominant-baseline="middle">${escapeXml(fmtTick(vy1))}</text>`,
      `<text x="${padL + plotW + 8}" y="${gy}" font-family="ui-monospace, monospace" font-size="11" fill="${pal.y2}" text-anchor="start" dominant-baseline="middle">${escapeXml(fmtTick(vy2))}</text>`
    );
  }

  if (minY1 < 0 && maxY1 > 0) {
    const y0 = toPy1(0);
    parts.push(`<line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zeroLine}" stroke-width="1" stroke-dasharray="3,3"/>`);
  }

  const order = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i], y2: ds.y2[i], idx: i })).sort((a, b) => a.x - b.x);
  const p1 = order.map((p) => `${toPx(p.x).toFixed(2)},${toPy1(p.y).toFixed(2)}`).join(' ');
  const p2 = order.map((p) => `${toPx(p.x).toFixed(2)},${toPy2(p.y2).toFixed(2)}`).join(' ');

  parts.push(
    `<polyline fill="none" stroke="${pal.y1}" stroke-width="2.2" points="${p1}"/>`,
    `<polyline fill="none" stroke="${pal.y2}" stroke-width="2.2" stroke-dasharray="6,3" points="${p2}"/>`
  );

  if (ds.x.length <= 90) {
    for (const p of order) {
      parts.push(
        `<circle cx="${toPx(p.x).toFixed(2)}" cy="${toPy1(p.y).toFixed(2)}" r="3.2" fill="${pal.y1}" stroke="${pal.dotStroke}" stroke-width="1"/>`,
        `<circle cx="${toPx(p.x).toFixed(2)}" cy="${toPy2(p.y2).toFixed(2)}" r="3.2" fill="${pal.y2}" stroke="${pal.dotStroke}" stroke-width="1"/>`
      );
    }
  }

  parts.push(
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.5"/>`,
    `<text x="${padL + plotW / 2}" y="${H - 14}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${pal.title}" text-anchor="middle">${escapeXml(ds.meta.xlabel)}</text>`,
    `<text x="22" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${pal.y1}" text-anchor="middle" transform="rotate(-90 22 ${padT + plotH / 2})">${escapeXml(ds.meta.ylabel)}</text>`,
    `<text x="${W - 22}" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="${pal.y2}" text-anchor="middle" transform="rotate(90 ${W - 22} ${padT + plotH / 2})">${escapeXml(ds.meta.y2label)}</text>`,
    `<g class="plot-crosshair" style="display:none;pointer-events:none">`,
    `<line class="ch-v" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="${pal.zeroLine}" stroke-width="1" stroke-dasharray="3,3"/>`,
    `</g>`,
    `</svg>`
  );
  return parts.join('\n');
}

export function buildResidualPlotSvg(ds, analysis, theme = 'light') {
  const pal = getThemePalette(theme, false);
  const rows = analysis.calculus.rows;
  const W = 820, H = 220;
  const padL = 74, padR = 26, padT = 24, padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minX = Math.min(...ds.x);
  const maxX = Math.max(...ds.x);
  const maxAbsR = Math.max(...rows.map((r) => Math.abs(r.residual_best)), 1e-6);
  const spanX = maxX - minX > 1e-18 ? maxX - minX : 1;
  const x0 = minX - 0.04 * spanX, x1 = maxX + 0.04 * spanX;
  const y0 = -1.2 * maxAbsR, y1 = 1.2 * maxAbsR;

  const toPx = (v) => padL + ((v - x0) / (x1 - x0)) * plotW;
  const toPy = (v) => padT + plotH - ((v - y0) / (y1 - y0)) * plotH;
  const zeroY = toPy(0);

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<line x1="${padL}" y1="${zeroY}" x2="${padL + plotW}" y2="${zeroY}" stroke="${pal.zeroLine}" stroke-width="1.3" stroke-dasharray="5,3"/>`,
    `<text x="${padL - 8}" y="${padT + 4}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">+${fmtTick(1.2 * maxAbsR)}</text>`,
    `<text x="${padL - 8}" y="${zeroY}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end" dominant-baseline="middle">0</text>`,
    `<text x="${padL - 8}" y="${padT + plotH}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">-${fmtTick(1.2 * maxAbsR)}</text>`,
  ];

  for (const r of rows) {
    const px = toPx(r.x);
    const py = toPy(r.residual_best);
    const col = r.residual_best >= 0 ? pal.residPos : pal.residNeg;
    parts.push(
      `<line x1="${px.toFixed(2)}" y1="${zeroY.toFixed(2)}" x2="${px.toFixed(2)}" y2="${py.toFixed(2)}" stroke="${col}" stroke-width="1.6" stroke-opacity="0.7"/>`,
      `<circle cx="${px.toFixed(2)}" cy="${py.toFixed(2)}" r="3.6" fill="${col}" stroke="${pal.dotStroke}" stroke-width="1"/>`
    );
  }

  parts.push(
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.2"/>`,
    `<text x="${padL + plotW / 2}" y="${H - 10}" font-family="system-ui, sans-serif" font-size="12" fill="${pal.axisText}" text-anchor="middle">${escapeXml(ds.meta.xlabel)}</text>`,
    `<text x="16" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="11.5" fill="${pal.axisText}" text-anchor="middle" transform="rotate(-90 16 ${padT + plotH / 2})">y − ŷ</text>`,
    `</svg>`
  );
  return parts.join('\n');
}

export function buildDerivativePlotSvg(ds, analysis, theme = 'light') {
  const pal = getThemePalette(theme, false);
  const rows = [...analysis.calculus.rows].sort((a, b) => a.x - b.x);
  const W = 820, H = 240;
  const padL = 78, padR = 26, padT = 24, padB = 42;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xs = rows.map((r) => r.x);
  const ys = rows.map((r) => r.dy_dx);
  let minX = Math.min(...xs), maxX = Math.max(...xs);
  let minY = Math.min(...ys, 0), maxY = Math.max(...ys, 0);
  const spanX = maxX - minX > 1e-18 ? maxX - minX : 1;
  const spanY = maxY - minY > 1e-18 ? maxY - minY : 1;
  minX -= 0.04 * spanX; maxX += 0.04 * spanX;
  minY -= 0.12 * spanY; maxY += 0.12 * spanY;

  const toPx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const toPy = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;
  const pts = rows.map((r) => `${toPx(r.x).toFixed(2)},${toPy(r.dy_dx).toFixed(2)}`).join(' ');
  const y0 = toPy(Math.max(minY, Math.min(maxY, 0)));
  const poly = `${toPx(rows[0].x).toFixed(2)},${y0.toFixed(2)} ${pts} ${toPx(rows[rows.length - 1].x).toFixed(2)},${y0.toFixed(2)}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zeroLine}" stroke-width="1" stroke-dasharray="4,3"/>`,
    `<polygon points="${poly}" fill="${pal.derivFill}"/>`,
    `<polyline fill="none" stroke="${pal.deriv}" stroke-width="2.1" points="${pts}"/>`,
    rows.length <= 60 ? rows.map((r) => `<circle cx="${toPx(r.x).toFixed(2)}" cy="${toPy(r.dy_dx).toFixed(2)}" r="3" fill="${pal.deriv}"/>`).join('') : '',
    `<text x="${padL - 8}" y="${padT + 8}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">${fmtTick(maxY)}</text>`,
    `<text x="${padL - 8}" y="${padT + plotH}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">${fmtTick(minY)}</text>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.2"/>`,
    `<text x="${padL + plotW / 2}" y="${H - 10}" font-family="system-ui, sans-serif" font-size="12" fill="${pal.axisText}" text-anchor="middle">${escapeXml(ds.meta.xlabel)}</text>`,
    `<text x="18" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="12" fill="${pal.deriv}" font-weight="700" text-anchor="middle" transform="rotate(-90 18 ${padT + plotH / 2})">dy/dx</text>`,
    `</svg>`,
  ].join('\n');
}

export function buildPowerTriangleSvg(em, theme = 'light') {
  const pal = getThemePalette(theme, false);
  const W = 380, H = 260;
  const P = Math.abs(em.p_avg_w);
  const Q = Math.abs(em.p_react_var);
  const S = Math.max(em.p_app_va, 1e-9);

  const originX = 68;
  const originY = 205;
  const maxW = 240;
  const maxH = 145;
  const scale = Math.min(maxW / Math.max(P, S * 0.25), maxH / Math.max(Q, S * 0.25));

  const px = originX + Math.max(P * scale, 48);
  const py = originY;
  const qx = px;
  const qy = originY - Math.max(Q * scale, 22);

  const rArc = 34;
  const angleRad = Math.atan2(originY - qy, px - originX);
  const ax = originX + rArc * Math.cos(angleRad);
  const ay = originY - rArc * Math.sin(angleRad);

  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>
    <polygon points="${originX},${originY} ${px},${py} ${qx},${qy}" fill="${pal.powerFill}" stroke="none"/>
    <line x1="${originX}" y1="${originY}" x2="${px}" y2="${py}" stroke="${pal.areaStroke}" stroke-width="3.2"/>
    <line x1="${px}" y1="${py}" x2="${qx}" y2="${qy}" stroke="${pal.y2}" stroke-width="3.2"/>
    <line x1="${originX}" y1="${originY}" x2="${qx}" y2="${qy}" stroke="${pal.y1}" stroke-width="3.2"/>
    <path d="M ${originX + rArc} ${originY} A ${rArc} ${rArc} 0 0 0 ${ax.toFixed(1)} ${ay.toFixed(1)}" fill="none" stroke="${pal.fit}" stroke-width="2"/>
    <rect x="${px - 10}" y="${py - 10}" width="10" height="10" fill="none" stroke="${pal.zeroLine}" stroke-width="1.2"/>
    <text x="${(originX + px) / 2}" y="${originY + 24}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="${pal.areaStroke}" text-anchor="middle">P = ${formatSig(em.p_avg_w, 4)} W</text>
    <text x="${px + 10}" y="${(py + qy) / 2}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="${pal.y2}" dominant-baseline="middle">Q = ${formatSig(em.p_react_var, 4)} var</text>
    <text x="${(originX + qx) / 2 - 14}" y="${(originY + qy) / 2 - 12}" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="${pal.y1}" text-anchor="end">S = ${formatSig(em.p_app_va, 4)} VA</text>
    <text x="${originX + rArc + 12}" y="${originY - 10}" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="${pal.fit}">φ = ${formatFixed(em.phase_diff_deg, 1)}°</text>
    <text x="${W / 2}" y="24" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="${pal.subtitle}" text-anchor="middle">PF = cos(φ) = ${formatFixed(em.power_factor, 4)}</text>
  </svg>`;
}

export function buildInstPowerSvg(ds, analysis, theme = 'light') {
  const pal = getThemePalette(theme, false);
  const rows = [...analysis.calculus.rows].sort((a, b) => a.x - b.x);
  const em = analysis.elec;
  const W = 740, H = 260;
  const padL = 78, padR = 26, padT = 32, padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const ps = rows.map((r) => r.product_y_y2 ?? 0);
  let minX = rows[0].x, maxX = rows[rows.length - 1].x;
  let minP = Math.min(...ps, 0), maxP = Math.max(...ps, 0);
  const spanX = maxX - minX > 1e-18 ? maxX - minX : 1;
  const spanP = maxP - minP > 1e-18 ? maxP - minP : 1;
  minX -= 0.03 * spanX; maxX += 0.03 * spanX;
  minP -= 0.1 * spanP; maxP += 0.1 * spanP;

  const toPx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const toPy = (v) => padT + plotH - ((v - minP) / (maxP - minP)) * plotH;
  const y0 = toPy(0);
  const yAvg = toPy(em.p_avg_w);

  const linePts = rows.map((r) => `${toPx(r.x).toFixed(2)},${toPy(r.product_y_y2 ?? 0).toFixed(2)}`).join(' ');
  const poly = `${toPx(rows[0].x).toFixed(2)},${y0.toFixed(2)} ${linePts} ${toPx(rows[rows.length - 1].x).toFixed(2)},${y0.toFixed(2)}`;

  return `
  <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>
    <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>
    <line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zeroLine}" stroke-width="1"/>
    <polygon points="${poly}" fill="${pal.powerFill}"/>
    <polyline fill="none" stroke="${pal.power}" stroke-width="2.1" points="${linePts}"/>
    <line x1="${padL}" y1="${yAvg}" x2="${padL + plotW}" y2="${yAvg}" stroke="${pal.fit}" stroke-width="1.8" stroke-dasharray="6,4"/>
    <text x="${padL + plotW - 6}" y="${yAvg - 6}" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="${pal.fit}" text-anchor="end">P_avg = ${formatSig(em.p_avg_w, 4)} W</text>
    <text x="${padL - 8}" y="${padT + 8}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">${fmtTick(maxP)}</text>
    <text x="${padL - 8}" y="${padT + plotH}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.axisText}" text-anchor="end">${fmtTick(minP)}</text>
    <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.2"/>
    <text x="${padL + plotW / 2}" y="${H - 12}" font-family="system-ui, sans-serif" font-size="12" fill="${pal.axisText}" text-anchor="middle">${escapeXml(ds.meta.xlabel)}</text>
    <text x="18" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="12" fill="${pal.power}" font-weight="700" text-anchor="middle" transform="rotate(-90 18 ${padT + plotH / 2})">p = y₁·y₂ (W)</text>
  </svg>`;
}

/* =========================================================================
 * File Download Helpers (SVG, PNG 2x, CSV)
 * ========================================================================= */
export function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSvgAsPng(svgString, filename, scale = 2) {
  return new Promise((resolve, reject) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = doc.documentElement;
    const width = Number(svgEl.getAttribute('width')) || 860;
    const height = Number(svgEl.getAttribute('height')) || 460;

    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          reject(new Error('PNG export failed'));
          return;
        }
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
        resolve();
      }, 'image/png');
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}