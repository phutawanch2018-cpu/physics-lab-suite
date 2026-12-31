/* =========================================================================
 * charts.js - Crisp SVG & Canvas Visualization Engine for Physics II Lab
 * Keeps original 2D/3D SVG helpers and adds 60fps Canvas 3D renderer.
 * ========================================================================= */

import { fmtSci } from './engine.js';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function getPal(theme = 'light') {
  if (theme === 'dark') {
    return {
      bg: '#111827', plotBg: '#0b1120', text: '#f1f5f9', muted: '#94a3b8',
      grid: '#1e293b', zero: '#475569', border: '#64748b',
      c1: '#38bdf8', c2: '#fb923c', c3: '#34d399', c4: '#a78bfa', c5: '#f87171',
    };
  }
  return {
    bg: '#ffffff', plotBg: '#fafcff', text: '#0f172a', muted: '#475569',
    grid: '#e2e8f0', zero: '#94a3b8', border: '#334155',
    c1: '#1d4ed8', c2: '#ea580c', c3: '#059669', c4: '#7c3aed', c5: '#dc2626',
  };
}

function fmtTick(v) {
  if (Math.abs(v) < 1e-12) return '0';
  const a = Math.abs(v);
  if (a >= 1e4 || (a < 1e-2 && a > 0)) return v.toExponential(1);
  return Number(v.toPrecision(3)).toString();
}

export function buildLineChartSvg({ title, xlabel, ylabel, series, refLines = [], theme = 'light', width = 1040, height = 430 }) {
  const pal = getPal(theme);
  const padL = 82, padR = 32, padT = 52, padB = 56;
  const plotW = width - padL - padR, plotH = height - padT - padB;
  const allX = [], allY = [];
  for (const s of series) for (const p of s.points) if (Number.isFinite(p.x) && Number.isFinite(p.y)) { allX.push(p.x); allY.push(p.y); }
  for (const r of refLines) if (r.axis === 'y' && Number.isFinite(r.value)) allY.push(r.value);
  if (!allX.length || !allY.length) return '<div style="padding:24px;text-align:center">No data</div>';

  let minX = Math.min(...allX), maxX = Math.max(...allX), minY = Math.min(...allY), maxY = Math.max(...allY);
  const sx = maxX - minX > 1e-18 ? maxX - minX : 1, sy = maxY - minY > 1e-18 ? maxY - minY : 1;
  minX -= 0.02 * sx; maxX += 0.02 * sx; minY -= 0.08 * sy; maxY += 0.08 * sy;

  const tx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const ty = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="svg-fluid">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<text x="${width / 2}" y="22" font-family="system-ui, sans-serif" font-size="14.5" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(title)}</text>`,
  ];

  let lx = padL;
  for (const s of series) {
    const col = pal[s.colorKey] || s.colorKey || pal.c1;
    out.push(
      `<line x1="${lx}" y1="39" x2="${lx + 20}" y2="39" stroke="${col}" stroke-width="2.4" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`,
      `<text x="${lx + 25}" y="43" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="${pal.muted}">${esc(s.label)}</text>`
    );
    lx += 36 + s.label.length * 6.8 + 14;
  }

  for (let g = 0; g <= 5; g++) {
    const f = g / 5, gx = padL + f * plotW, gy = padT + plotH - f * plotH;
    out.push(
      `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${gx}" y="${padT + plotH + 17}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.muted}" text-anchor="middle">${fmtTick(minX + f * (maxX - minX))}</text>`,
      `<text x="${padL - 8}" y="${gy}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.muted}" text-anchor="end" dominant-baseline="middle">${fmtTick(minY + f * (maxY - minY))}</text>`
    );
  }

  if (minY < 0 && maxY > 0) {
    const y0 = ty(0);
    out.push(`<line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zero}" stroke-width="1.1" stroke-dasharray="4,3"/>`);
  }

  for (const r of refLines) {
    const col = pal[r.colorKey] || pal.c5;
    if (r.axis === 'x' && r.value >= minX && r.value <= maxX) {
      const rx = tx(r.value);
      out.push(
        `<line x1="${rx}" y1="${padT}" x2="${rx}" y2="${padT + plotH}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5,4"/>`,
        `<text x="${rx + 4}" y="${padT + 14}" font-family="ui-monospace, monospace" font-size="10" font-weight="700" fill="${col}">${esc(r.label)}</text>`
      );
    } else if (r.axis === 'y' && r.value >= minY && r.value <= maxY) {
      const ry = ty(r.value);
      out.push(
        `<line x1="${padL}" y1="${ry}" x2="${padL + plotW}" y2="${ry}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5,4"/>`,
        `<text x="${padL + plotW - 4}" y="${ry - 5}" font-family="ui-monospace, monospace" font-size="10" font-weight="700" fill="${col}" text-anchor="end">${esc(r.label)}</text>`
      );
    }
  }

  for (const s of series) {
    const col = pal[s.colorKey] || s.colorKey || pal.c1;
    const pts = s.points.map((p) => `${tx(p.x).toFixed(2)},${ty(p.y).toFixed(2)}`).join(' ');
    out.push(`<polyline fill="none" stroke="${col}" stroke-width="${s.width || 2.1}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} points="${pts}"/>`);
  }

  out.push(
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.4"/>`,
    `<text x="${padL + plotW / 2}" y="${height - 14}" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(xlabel)}</text>`,
    `<text x="19" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="${pal.text}" text-anchor="middle" transform="rotate(-90 19 ${padT + plotH / 2})">${esc(ylabel)}</text>`,
    `</svg>`
  );
  return out.join('\n');
}

export function buildDualYChartSvg({ title, xlabel, y1label, y2label, points1, points2, theme = 'light', width = 1040, height = 430 }) {
  const pal = getPal(theme);
  const padL = 82, padR = 86, padT = 56, padB = 56;
  const plotW = width - padL - padR, plotH = height - padT - padB;
  const xs = points1.map((p) => p.x), y1s = points1.map((p) => p.y), y2s = points2.map((p) => p.y);
  if (!xs.length) return '';

  let minX = Math.min(...xs), maxX = Math.max(...xs), minY1 = Math.min(...y1s), maxY1 = Math.max(...y1s), minY2 = Math.min(...y2s), maxY2 = Math.max(...y2s);
  const sx = maxX - minX > 1e-18 ? maxX - minX : 1, sy1 = maxY1 - minY1 > 1e-18 ? maxY1 - minY1 : 1, sy2 = maxY2 - minY2 > 1e-18 ? maxY2 - minY2 : 1;
  minX -= 0.02 * sx; maxX += 0.02 * sx; minY1 -= 0.08 * sy1; maxY1 += 0.08 * sy1; minY2 -= 0.08 * sy2; maxY2 += 0.08 * sy2;

  const tx = (v) => padL + ((v - minX) / (maxX - minX)) * plotW;
  const ty1 = (v) => padT + plotH - ((v - minY1) / (maxY1 - minY1)) * plotH;
  const ty2 = (v) => padT + plotH - ((v - minY2) / (maxY2 - minY2)) * plotH;

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="svg-fluid">`,
    `<rect width="100%" height="100%" fill="${pal.bg}" rx="10"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/>`,
    `<text x="${width / 2}" y="22" font-family="system-ui, sans-serif" font-size="14.5" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(title)}</text>`,
    `<line x1="${width / 2 - 200}" y1="40" x2="${width / 2 - 174}" y2="40" stroke="${pal.c1}" stroke-width="2.5"/>`,
    `<text x="${width / 2 - 168}" y="44" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="${pal.c1}">Left: ${esc(y1label)}</text>`,
    `<line x1="${width / 2 + 16}" y1="40" x2="${width / 2 + 42}" y2="40" stroke="${pal.c2}" stroke-width="2.5" stroke-dasharray="6,3"/>`,
    `<text x="${width / 2 + 48}" y="44" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="${pal.c2}">Right: ${esc(y2label)}</text>`,
  ];

  for (let g = 0; g <= 5; g++) {
    const f = g / 5, gx = padL + f * plotW, gy = padT + plotH - f * plotH;
    out.push(
      `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="${pal.grid}" stroke-width="1"/>`,
      `<text x="${gx}" y="${padT + plotH + 17}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.muted}" text-anchor="middle">${fmtTick(minX + f * (maxX - minX))}</text>`,
      `<text x="${padL - 8}" y="${gy}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.c1}" text-anchor="end" dominant-baseline="middle">${fmtTick(minY1 + f * (maxY1 - minY1))}</text>`,
      `<text x="${padL + plotW + 8}" y="${gy}" font-family="ui-monospace, monospace" font-size="10.5" fill="${pal.c2}" text-anchor="start" dominant-baseline="middle">${fmtTick(minY2 + f * (maxY2 - minY2))}</text>`
    );
  }

  out.push(
    `<polyline fill="none" stroke="${pal.c1}" stroke-width="2.1" points="${points1.map((p) => `${tx(p.x).toFixed(2)},${ty1(p.y).toFixed(2)}`).join(' ')}"/>`,
    `<polyline fill="none" stroke="${pal.c2}" stroke-width="2.1" stroke-dasharray="6,3" points="${points2.map((p) => `${tx(p.x).toFixed(2)},${ty2(p.y).toFixed(2)}`).join(' ')}"/>`,
    `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.4"/>`,
    `<text x="${padL + plotW / 2}" y="${height - 14}" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(xlabel)}</text>`,
    `<text x="19" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${pal.c1}" text-anchor="middle" transform="rotate(-90 19 ${padT + plotH / 2})">${esc(y1label)}</text>`,
    `<text x="${width - 18}" y="${padT + plotH / 2}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${pal.c2}" text-anchor="middle" transform="rotate(90 ${width - 18} ${padT + plotH / 2})">${esc(y2label)}</text>`,
    `</svg>`
  );
  return out.join('\n');
}

export function buildCollisionBarSvg(metrics, theme = 'light') {
  const pal = getPal(theme);
  const W = 1040, H = 320;
  const items = [
    { label: 'v₁ (m/s)', a: metrics.u1, b: metrics.v1 },
    { label: 'v₂ (m/s)', a: metrics.u2, b: metrics.v2 },
    { label: 'p_total', a: metrics.p_i, b: metrics.p_f },
    { label: 'KE_total (J)', a: metrics.ke_i, b: metrics.ke_f },
  ];
  const padL = 70, padR = 30, padT = 56, padB = 50, plotW = W - padL - padR, plotH = H - padT - padB;
  const vals = items.flatMap((it) => [it.a, it.b, 0]);
  const minV = Math.min(...vals), maxV = Math.max(...vals), span = maxV - minV > 1e-12 ? maxV - minV : 1;
  const lo = minV - 0.1 * span, hi = maxV + 0.12 * span, ty = (v) => padT + plotH - ((v - lo) / (hi - lo)) * plotH, y0 = ty(0);
  const grpW = plotW / items.length, barW = Math.min(54, grpW * 0.28);
  const bars = items.map((it, idx) => {
    const cx = padL + (idx + 0.5) * grpW, yA = Math.min(ty(it.a), y0), hA = Math.abs(ty(it.a) - y0), yB = Math.min(ty(it.b), y0), hB = Math.abs(ty(it.b) - y0);
    return `<rect x="${(cx - barW - 4).toFixed(1)}" y="${yA.toFixed(1)}" width="${barW}" height="${Math.max(2, hA).toFixed(1)}" rx="4" fill="${pal.c1}"/><rect x="${(cx + 4).toFixed(1)}" y="${yB.toFixed(1)}" width="${barW}" height="${Math.max(2, hB).toFixed(1)}" rx="4" fill="${pal.c2}"/><text x="${cx.toFixed(1)}" y="${H - 18}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="${pal.text}" text-anchor="middle">${esc(it.label)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="svg-fluid"><rect width="100%" height="100%" fill="${pal.bg}" rx="10"/><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="${pal.plotBg}"/><text x="${W / 2}" y="22" font-family="system-ui, sans-serif" font-size="14.5" font-weight="700" fill="${pal.text}" text-anchor="middle">1D Collision: Before vs After (e = ${metrics.e})</text><line x1="${padL}" y1="${y0}" x2="${padL + plotW}" y2="${y0}" stroke="${pal.zero}" stroke-width="1.3"/>${bars}<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${pal.border}" stroke-width="1.3"/></svg>`;
}

function wavelengthToRgb(nm) {
  let r = 0, g = 0, b = 0;
  if (nm >= 380 && nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm >= 440 && nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm >= 490 && nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm >= 510 && nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm >= 580 && nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else if (nm >= 645 && nm <= 780) { r = 1; }
  else { r = 0.85; g = 0.25; b = 0.25; }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export function buildFringeStripSvg(rows, lambdaNm) {
  const W = 1040, H = 82, [R, G, B] = wavelengthToRgb(lambdaNm), w = W / rows.length;
  const rects = rows.map((row, i) => {
    const k = Math.pow(Math.max(0, Math.min(1, row.I)), 0.55);
    return `<rect x="${(i * w).toFixed(2)}" y="20" width="${(w + 0.6).toFixed(2)}" height="48" fill="rgb(${Math.round(R * k)},${Math.round(G * k)},${Math.round(B * k)})"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="svg-fluid"><rect width="100%" height="100%" fill="#020617" rx="8"/><text x="${W / 2}" y="14" font-family="system-ui, sans-serif" font-size="11" fill="#cbd5e1" text-anchor="middle">Simulated Screen Fringe Pattern (λ = ${lambdaNm} nm)</text>${rects}</svg>`;
}

export function buildHeatRodSvg(rows, tMin, tMax) {
  const W = 1040, H = 80, span = Math.max(Math.abs(tMax - tMin), 1e-6), segW = (W - 40) / rows.length;
  const rects = rows.map((row, i) => {
    const f = Math.max(0, Math.min(1, (row.T_final - tMin) / span));
    return `<rect x="${(20 + i * segW).toFixed(1)}" y="22" width="${(segW + 0.8).toFixed(1)}" height="36" fill="rgb(${Math.round(255 * Math.min(1, f * 1.6))},${Math.max(0, Math.round(255 * (1 - Math.abs(f - 0.5) * 1.8) * 0.7))},${Math.round(255 * Math.min(1, (1 - f) * 1.5))})"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="svg-fluid"><rect width="100%" height="100%" fill="#0f172a" rx="8"/><text x="${W / 2}" y="15" font-family="system-ui, sans-serif" font-size="11" fill="#e2e8f0" text-anchor="middle">1D Rod Final Temperature Profile</text>${rects}</svg>`;
}

export function draw3DSceneOnCanvas(canvas, res, mode, yawDeg, pitchDeg, theme = 'light', title = '3D View') {
  if (!canvas || !res) return;
  const pal = getPal(theme);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(640, rect.width || 960);
  const H = Math.max(440, rect.height || 540);

  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cY = Math.cos(yaw), sY = Math.sin(yaw);
  const cP = Math.cos(pitch), sP = Math.sin(pitch);

  const projectFactory = (cx, cy, cz, scale, rxPx, ryPx) => {
    const s = Math.max(scale, 1e-12);
    return (x, y, z) => {
      const nx = (x - cx) / s, ny = (y - cy) / s, nz = (z - cz) / s;
      const rx = nx * cY - nz * sY, rz = nx * sY + nz * cY;
      const ry = ny * cP - rz * sP, depth = ny * sP + rz * cP;
      const persp = 3.4 / (3.4 - depth * 0.42);
      return { sx: W / 2 + rx * rxPx * persp, sy: H / 2 + 14 - ry * ryPx * persp, depth };
    };
  };

  ctx.fillStyle = pal.text;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${title} · Drag to rotate · Yaw ${yawDeg.toFixed(0)}° / Pitch ${pitchDeg.toFixed(0)}°`, W / 2, 28);

  if (mode === 'membrane3d' && res.zGrid) {
    const zGrid = res.zGrid, n = zGrid.length, A = res.metrics?.A || 1;
    const proj = projectFactory(0.5, 0.5, 0, 0.52, W * 0.30, H * 0.36);
    const polys = [];
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = zGrid[i][j], b = zGrid[i + 1][j], c = zGrid[i + 1][j + 1], d = zGrid[i][j + 1];
        const pa = proj(a.x, a.z * 0.52, a.y), pb = proj(b.x, b.z * 0.52, b.y);
        const pc = proj(c.x, c.z * 0.52, c.y), pd = proj(d.x, d.z * 0.52, d.y);
        const t = Math.max(-1, Math.min(1, ((a.z + b.z + c.z + d.z) * 0.25) / Math.max(A, 1e-6)));
        const r = t > 0 ? Math.round(239 * t) : 30;
        const bl = t < 0 ? Math.round(246 * (-t)) : 60;
        const g = Math.round(140 * (1 - Math.abs(t)));
        polys.push({ depth: (pa.depth + pb.depth + pc.depth + pd.depth) * 0.25, pa, pb, pc, pd, fill: `rgba(${r},${g},${bl},0.78)` });
      }
    }
    polys.sort((x, y) => x.depth - y.depth);
    ctx.strokeStyle = pal.bg;
    ctx.lineWidth = 0.6;
    for (const p of polys) {
      ctx.beginPath();
      ctx.moveTo(p.pa.sx, p.pa.sy);
      ctx.lineTo(p.pb.sx, p.pb.sy);
      ctx.lineTo(p.pc.sx, p.pc.sy);
      ctx.lineTo(p.pd.sx, p.pd.sy);
      ctx.closePath();
      ctx.fillStyle = p.fill;
      ctx.fill();
      ctx.stroke();
    }
    return;
  }

  if (mode === 'hydrogen3d' && res.plotRows) {
    const rMax = res.metrics?.rMax || 10;
    const proj = projectFactory(0, 0, 0, rMax * 0.5, W * 0.28, H * 0.39);
    const pts = res.plotRows.map((r) => ({ ...proj(r.x, r.y, r.z) })).sort((a, b) => a.depth - b.depth);
    for (const p of pts) {
      const alpha = Math.max(0.25, Math.min(0.95, 0.58 + p.depth * 0.18));
      const rad = Math.max(2, Math.min(4.8, 3.1 + p.depth * 0.55));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pal.c4;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (mode === 'dipole3d' && res.fieldLines) {
    const proj = projectFactory(0, 0, 0, 1.55, W * 0.29, H * 0.39);
    ctx.strokeStyle = pal.c1;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    for (const line of res.fieldLines) {
      ctx.beginPath();
      line.forEach((pt, idx) => {
        const p = proj(pt.x, pt.y, pt.z);
        if (idx === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      });
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const c of (res.charges || [])) {
      const p = proj(c.x, c.y, c.z);
      ctx.fillStyle = c.q > 0 ? pal.c5 : pal.c3;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 13px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(c.q > 0 ? '+' : '−', p.sx, p.sy + 4.5);
    }
    return;
  }

  if (mode === 'emwave3d' && res.plotRows) {
    const rows = res.plotRows, maxX = rows[rows.length - 1]?.x || 6, E0 = res.metrics?.E0 || 10;
    const proj = projectFactory(maxX / 2, 0, 0, Math.max(maxX * 0.42, E0 * 1.15), W * 0.34, H * 0.35);

    const p0 = proj(0, 0, 0), p1 = proj(maxX, 0, 0);
    ctx.save();
    ctx.strokeStyle = pal.zero;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.muted;
    ctx.font = '700 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('k', p1.sx + 8, p1.sy + 4);

    const step = Math.max(1, Math.floor(rows.length / 26));
    for (let i = 0; i < rows.length; i += step) {
      const r = rows[i];
      const base = proj(r.x, 0, 0);
      const tE = proj(r.x, r.Ey, r.Ez);
      const tB = proj(r.x, r.By_scaled, r.Bz_scaled);

      ctx.strokeStyle = pal.c1;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(tE.sx, tE.sy);
      ctx.stroke();

      ctx.strokeStyle = pal.c2;
      ctx.beginPath();
      ctx.moveTo(base.sx, base.sy);
      ctx.lineTo(tB.sx, tB.sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const drawCurve = (getter, color, dash = []) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash(dash);
      ctx.beginPath();
      rows.forEach((r, i) => {
        const [vx, vy, vz] = getter(r);
        const p = proj(vx, vy, vz);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      });
      ctx.stroke();
      ctx.restore();
    };
    drawCurve((r) => [r.x, r.Ey, r.Ez], pal.c1);
    drawCurve((r) => [r.x, r.By_scaled, r.Bz_scaled], pal.c2, [7, 4]);

    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.c1;
    ctx.fillText('■ E-field', 20, H - 18);
    ctx.fillStyle = pal.c2;
    ctx.fillText('■ B-field (scaled)', 116, H - 18);
    return;
  }

  const rows = res.plotRows || [];
  if (!rows.length) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of rows) {
    minX = Math.min(minX, r.x); maxX = Math.max(maxX, r.x);
    minY = Math.min(minY, r.y); maxY = Math.max(maxY, r.y);
    minZ = Math.min(minZ, r.z); maxZ = Math.max(maxZ, r.z);
  }
  const cx = 0.5 * (minX + maxX), cy = 0.5 * (minY + maxY), cz = 0.5 * (minZ + maxZ);
  const scale = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-12) * 0.54;
  const proj = projectFactory(cx, cy, cz, scale, W * 0.29, H * 0.40);

  // วาดแกน +X, +Y, +Z จากจุดกึ่งกลาง
  const p0 = proj(cx, cy, cz);
  const axes = [
    { end: proj(cx + scale * 0.9, cy, cz), color: pal.c5, label: '+X' },
    { end: proj(cx, cy + scale * 0.9, cz), color: pal.c3, label: '+Y' },
    { end: proj(cx, cy, cz + scale * 0.9), color: pal.c4, label: '+Z' },
  ];
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 2;
  for (const ax of axes) {
    ctx.strokeStyle = ax.color;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(ax.end.sx, ax.end.sy);
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = '700 13px ui-monospace, monospace';
  ctx.textAlign = 'left';
  for (const ax of axes) {
    ctx.fillStyle = ax.color;
    ctx.fillText(ax.label, ax.end.sx + 7, ax.end.sy + 4);
  }

  // เส้นวิถี 3D
  ctx.strokeStyle = pal.c1;
  ctx.lineWidth = 3;
  ctx.beginPath();
  rows.forEach((r, i) => {
    const p = proj(r.x, r.y, r.z);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  });
  ctx.stroke();

  // จุด Start / End + ป้ายกำกับ
  const start = proj(rows[0].x, rows[0].y, rows[0].z);
  const end = proj(rows[rows.length - 1].x, rows[rows.length - 1].y, rows[rows.length - 1].z);
  ctx.fillStyle = pal.c3; ctx.beginPath(); ctx.arc(start.sx, start.sy, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillText('Start', start.sx + 10, start.sy - 6);
  ctx.fillStyle = pal.c2; ctx.beginPath(); ctx.arc(end.sx, end.sy, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillText('End', end.sx + 10, end.sy - 6);

  ctx.fillStyle = pal.muted;
  ctx.font = '12px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Span X:[${fmtSci(minX, 3)}, ${fmtSci(maxX, 3)}] · Y:[${fmtSci(minY, 3)}, ${fmtSci(maxY, 3)}] · Z:[${fmtSci(minZ, 3)}, ${fmtSci(maxZ, 3)}]`, 18, H - 16);
}