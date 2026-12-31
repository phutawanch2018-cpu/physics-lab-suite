/* =========================================================================
 * app.js - Interactive Controller for 26-Mode Physics Simulation Lab
 * Preserves 18 original modes + Lab Analyzer handoff and adds 8 3D modes.
 * ========================================================================= */

import {
  simulateRlc, simulateLorentz, simulateRcRl, simulateProjectile, simulatePendulum,
  simulateCooling, simulateRlcSweep, simulateDrivenShm, simulateOrbital, simulateCollision,
  simulateFluidDraining, simulateHeatDiffusion, simulateIdealGasPv, simulateInterference,
  simulateStandingWave, simulateDecay, simulatePhotoelectric, simulateMagneticField,
  simulateEmWave3D, simulateDipole3D, simulateProjectile3D, simulateSphericalPendulum3D,
  simulateOrbital3D, simulateLorenz3D, simulateMembrane3D, simulateHydrogen3D,
  fmtSci,
} from './engine.js';
import * as Charts from './charts.js';
import { SIM_I18N, SIM_CATEGORIES } from './i18n.js';

const ANALYZER_URL = window.location.origin;
const IS_EMBEDDED = new URLSearchParams(window.location.search).has('embedded') || window.parent !== window;
if (IS_EMBEDDED) document.documentElement.classList.add('embedded');

const THREE_D_MODES = new Set([
  'lorentz', 'emwave3d', 'dipole3d', 'proj3d', 'sphend3d', 'orbital3d', 'lorenz3d', 'membrane3d', 'hydrogen3d',
]);

const DEFAULTS = {
  rlc: { R: 100, L: 0.1, C: 1e-4, V0: 10, freq: 5, waveform: 1, duty: 0.5, h: 0.001, t_end: 0.6, t_start: 0, export_end: 0.6, stride: 2, noise_v: 0.08, adc_bits: 0 },
  lorentz: { q: 1.602e-19, m: 1.673e-27, Ex: 0, Ey: 0, Ez: 0, Bx: 0, By: 0, Bz: 0.05, x0: 0, y0: 0, z0: 0, vx0: 1e5, vy0: 0, vz0: 2e4, h: 5e-9, t_end: 3e-6 },
  rcrl: { type: 1, R: 1000, lc: 1e-4, Vs: 10, y0: 0, h: 0.001, t_end: 0.5, noise: 0.05 },
  projectile: { m: 0.5, v0: 25, angle_deg: 45, y0: 0, drag_mode: 2, drag: 0.02, h: 0.005, t_end: 5.0 },
  pendulum: { L: 1.0, m: 1.0, b: 0.08, theta0_deg: 30, omega0: 0, h: 0.005, t_end: 10.0 },
  cooling: { T0: 90, T_env: 25, k: 0.025, h: 0.5, t_end: 120, noise: 0.3 },
  sweep: { R: 100, L: 0.1, C: 1e-4, V0: 10, f_start: 5, f_end: 120, f_step: 1 },
  shm: { m: 1.0, k: 10.0, b: 0.4, F0: 2.0, wd: 3.0, x0: 0.5, v0: 0.0, dt: 0.01, t_end: 20.0 },
  orbital: { M: 5.972e24, r0: 7.0e6, v0: 7550, dt: 5.0, t_end: 6500 },
  collision: { m1: 2.0, u1: 5.0, m2: 3.0, u2: -1.0, e: 1.0 },
  fluid: { A_tank: 0.1, A_hole: 0.001, h0: 1.0, Cd: 0.62, dt: 0.05 },
  heat: { L: 1.0, alpha: 1.0e-4, T_left: 100, T_right: 0, T_init: 20, N: 21, dt: 0.5, t_end: 100 },
  gas: { n_mol: 1.0, V1: 0.01, V2: 0.05, T: 300, gamma: 1.4 },
  optics: { lambda_nm: 632.8, d_um: 100, a_um: 20, L: 1.0, y_max_mm: 30 },
  wave: { L: 1.0, T_ten: 50, mu: 0.005, n_mode: 3, A: 0.01 },
  decay: { N0: 1000, t_half_A: 5.0, t_half_B: 15.0, dt: 0.1, t_end: 50 },
  photoelectric: { work_func_eV: 2.3, f_min_THz: 400, f_max_THz: 1200 },
  bfield: { N: 120, I: 2.5, R: 0.15, sep: 0.15, z_max: 0.4 },

  emwave3d: { E0: 10, wavelength: 2.0, length: 6.0, phase_deg: 0, pol_mode: 2 },
  dipole3d: { q_nC: 5, sep: 2.0, n_lines: 12 },
  proj3d: { m: 0.43, v0: 28, elev_deg: 28, azim_deg: 0, wind_z: 3.0, spin_y: 25, drag: 0.008, magnus_k: 0.0025, dt: 0.02, t_end: 6.0 },
  sphend3d: { L: 1.5, theta0_deg: 45, phi_dot0: 1.6, b: 0.02, dt: 0.01, t_end: 18.0 },
  orbital3d: { M: 5.972e24, r0: 7.2e6, v0: 8200, incl_deg: 35, dt: 10, t_end: 12000 },
  lorenz3d: { sigma: 10, rho: 28, beta: 2.6667, dt: 0.01, t_end: 35 },
  membrane3d: { m_mode: 2, n_mode: 3, A: 1.0 },
  hydrogen3d: { orbital: 2, n_pts: 900 },
};

const PRESETS = {
  rlc: [
    { label: '5 Hz Sine', vals: { R: 100, L: 0.1, C: 1e-4, V0: 10, freq: 5, waveform: 1, h: 0.001, t_end: 0.6, t_start: 0, export_end: 0.6, stride: 2, noise_v: 0.08, adc_bits: 0 } },
    { label: 'Resonance (50 Hz)', vals: { R: 40, L: 0.1, C: 1e-4, V0: 10, freq: 50.3, waveform: 1, h: 0.0002, t_end: 0.12, t_start: 0.04, export_end: 0.12, stride: 2, noise_v: 0.05, adc_bits: 0 } },
  ],
  lorentz: [
    { label: 'Proton Helix', vals: { q: 1.602e-19, m: 1.673e-27, Ex: 0, Ey: 0, Ez: 0, Bx: 0, By: 0, Bz: 0.05, vx0: 1e5, vy0: 0, vz0: 2e4, h: 5e-9, t_end: 3e-6 } },
    { label: 'E×B Cycloid', vals: { q: 1.602e-19, m: 1.673e-27, Ex: 0, Ey: 3000, Ez: 0, Bx: 0, By: 0, Bz: 0.05, vx0: 2e4, vy0: 0, vz0: 0, h: 5e-9, t_end: 3.5e-6 } },
  ],
  emwave3d: [
    { label: 'Circular', vals: { pol_mode: 2, E0: 10, wavelength: 2.0, length: 6.0 } },
    { label: 'Linear', vals: { pol_mode: 1, E0: 10, wavelength: 2.0, length: 6.0 } },
    { label: 'Elliptical', vals: { pol_mode: 3, E0: 10, wavelength: 2.0, length: 6.0 } },
  ],
  hydrogen3d: [
    { label: '1s Sphere', vals: { orbital: 1, n_pts: 900 } },
    { label: '2pz Dumbbell', vals: { orbital: 2, n_pts: 900 } },
    { label: '3dz² Donut', vals: { orbital: 3, n_pts: 1100 } },
  ],
  membrane3d: [
    { label: '(2,3) Mode', vals: { m_mode: 2, n_mode: 3, A: 1.0 } },
    { label: '(4,4) Mode', vals: { m_mode: 4, n_mode: 4, A: 1.0 } },
  ],
};

const state = {
  lang: 'th', theme: 'light', category: 'em', mode: 'rlc',
  params: structuredClone(DEFAULTS), result: null, selectedExportKey: null,
  yaw: 38, pitch: 24,
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

function downloadFile(content, filename, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function sendCsvToLabAnalyzer(csvText, filename) {
  if (IS_EMBEDDED && window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'send-to-analyzer', csv: csvText, filename }, window.location.origin);
    showToast(`Sent ${filename} → Lab Analyzer`);
    return;
  }
  const b64 = utf8ToBase64Url(csvText);
  if (b64.length > 90000) {
    navigator.clipboard?.writeText(csvText).catch(() => {});
    window.open(ANALYZER_URL, '_blank', 'noopener');
    showToast('Copied CSV to clipboard! Paste in Lab Analyzer.');
    return;
  }
  window.open(`${ANALYZER_URL}/#import=${b64}&name=${encodeURIComponent(filename)}`, '_blank', 'noopener');
}

function syncThemeDom(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.classList.toggle('dark', isDark);
  document.body?.classList.toggle('dark', isDark);
}

function applyThemeAndLang() {
  syncThemeDom(state.theme);
  document.documentElement.setAttribute('lang', state.lang);
  const dict = SIM_I18N[state.lang] || SIM_I18N.th;
  if ($('btnTheme')) $('btnTheme').textContent = state.theme === 'dark' ? '☀️' : '🌙';
  if ($('btnLang')) $('btnLang').textContent = state.lang.toUpperCase();
  if ($('appTitle')) $('appTitle').textContent = dict.appTitle;
  if ($('appSub')) $('appSub').textContent = dict.appSub;
  if ($('linkOpenAnalyzer')) $('linkOpenAnalyzer').textContent = `📊 ${dict.openAnalyzer}`;
  if ($('btnRun')) $('btnRun').textContent = `▶ ${dict.runSim}`;
  if ($('btnSendAnalyzer')) $('btnSendAnalyzer').textContent = dict.sendBtn;
  if ($('previewTitle')) $('previewTitle').textContent = dict.previewTitle;
}

function renderModeBar() {
  const bar = $('modeBar');
  if (!bar) return;
  const dict = SIM_I18N[state.lang] || SIM_I18N.th;
  const activeCat = SIM_CATEGORIES.find((c) => c.id === state.category) || SIM_CATEGORIES[0];

  bar.innerHTML = `
    <div class="cat-row">
      ${SIM_CATEGORIES.map((c) => `
        <button class="cat-btn ${c.id === activeCat.id ? 'active' : ''}" data-cat="${c.id}">
          <span>${c.icon}</span><span>${state.lang === 'th' ? c.labelTh : c.labelEn}</span>
          <span class="cat-count">${c.modes.length}</span>
        </button>
      `).join('')}
    </div>
    <div class="submode-row">
      ${activeCat.modes.map((m) => `
        <button class="mode-btn ${state.mode === m ? 'active' : ''}" data-mode="${m}">${dict.modes[m].short}</button>
      `).join('')}
    </div>
  `;

  bar.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.dataset.cat;
      const cat = SIM_CATEGORIES.find((c) => c.id === state.category);
      if (cat && !cat.modes.includes(state.mode)) { state.mode = cat.modes[0]; state.selectedExportKey = null; }
      renderModeBar(); renderSidebar(); runCurrentSimulation();
    });
  });

  bar.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode; state.selectedExportKey = null;
      renderModeBar(); renderSidebar(); runCurrentSimulation();
    });
  });
}

function fieldHtml(key, label, val, opts = {}) {
  const step = opts.step ?? 'any', full = opts.full ? 'full' : '';
  if (opts.options) {
    return `<div class="field ${full}"><label>${label}</label><select class="select" name="${key}">${opts.options.map((o) => `<option value="${o.v}" ${String(val) === String(o.v) ? 'selected' : ''}>${o.l}</option>`).join('')}</select></div>`;
  }
  return `<div class="field ${full}"><label>${label}</label><input class="input" type="number" step="${step}" name="${key}" value="${val}"></div>`;
}

function renderSidebar() {
  const m = state.mode, p = state.params[m], info = (SIM_I18N[state.lang] || SIM_I18N.th).modes[m];
  if ($('modeHeading')) $('modeHeading').textContent = info.name;
  if ($('modeDesc')) $('modeDesc').textContent = info.desc;

  if ($('presetRow')) {
    $('presetRow').innerHTML = (PRESETS[m] || []).map((pr, idx) => `<button type="button" class="preset-chip" data-preset="${idx}">${pr.label}</button>`).join('');
    $('presetRow').querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = PRESETS[m][Number(btn.dataset.preset)];
        if (!pr) return;
        Object.assign(state.params[m], pr.vals);
        renderSidebar(); runCurrentSimulation(); showToast(`Preset: ${pr.label}`);
      });
    });
  }

  let html = '';
  if (m === 'rlc') {
    html = `<div class="param-grid">${fieldHtml('R', 'R (Ω)', p.R)}${fieldHtml('L', 'L (H)', p.L)}${fieldHtml('C', 'C (F)', p.C)}${fieldHtml('V0', 'V₀ Peak (V)', p.V0)}${fieldHtml('freq', 'Freq f (Hz)', p.freq)}${fieldHtml('waveform', 'Waveform', p.waveform, { options: [{ v: 1, l: '1 = Sine' }, { v: 2, l: '2 = Square' }, { v: 3, l: '3 = Triangle' }, { v: 4, l: '4 = Pulse' }] })}${fieldHtml('h', 'Step h (s)', p.h)}${fieldHtml('t_end', 't_end (s)', p.t_end)}${fieldHtml('noise_v', 'Noise σ_V', p.noise_v)}${fieldHtml('adc_bits', 'ADC Bits', p.adc_bits, { step: 1 })}</div>`;
  } else if (m === 'lorentz') {
    html = `<div class="param-grid three">${fieldHtml('Ex', 'Ex', p.Ex)}${fieldHtml('Ey', 'Ey', p.Ey)}${fieldHtml('Ez', 'Ez', p.Ez)}${fieldHtml('Bx', 'Bx', p.Bx)}${fieldHtml('By', 'By', p.By)}${fieldHtml('Bz', 'Bz', p.Bz)}${fieldHtml('vx0', 'vx₀', p.vx0)}${fieldHtml('vy0', 'vy₀', p.vy0)}${fieldHtml('vz0', 'vz₀', p.vz0)}</div><div class="param-grid">${fieldHtml('q', 'q (C)', p.q)}${fieldHtml('m', 'm (kg)', p.m)}${fieldHtml('h', 'h (s)', p.h)}${fieldHtml('t_end', 't_end (s)', p.t_end)}</div>`;
  } else if (m === 'emwave3d') {
    html = `<div class="param-grid">${fieldHtml('E0', 'Peak E₀ (V/m)', p.E0)}${fieldHtml('wavelength', 'λ (m)', p.wavelength)}${fieldHtml('length', 'Length (m)', p.length)}${fieldHtml('phase_deg', 'Phase (°)', p.phase_deg)}${fieldHtml('pol_mode', 'Polarization', p.pol_mode, { full: true, options: [{ v: 1, l: '1 = Linear' }, { v: 2, l: '2 = Circular' }, { v: 3, l: '3 = Elliptical' }] })}</div>`;
  } else if (m === 'dipole3d') {
    html = `<div class="param-grid">${fieldHtml('q_nC', 'Charge q (nC)', p.q_nC)}${fieldHtml('sep', 'Sep d (m)', p.sep)}${fieldHtml('n_lines', 'Lines', p.n_lines, { step: 1, full: true })}</div>`;
  } else if (m === 'proj3d') {
    html = `<div class="param-grid">${fieldHtml('m', 'Mass (kg)', p.m)}${fieldHtml('v0', 'v₀ (m/s)', p.v0)}${fieldHtml('elev_deg', 'Elev (°)', p.elev_deg)}${fieldHtml('azim_deg', 'Azim (°)', p.azim_deg)}${fieldHtml('wind_z', 'Wind Z', p.wind_z)}${fieldHtml('spin_y', 'Spin ωᵧ', p.spin_y)}${fieldHtml('drag', 'Drag', p.drag)}${fieldHtml('magnus_k', 'Magnus k', p.magnus_k)}${fieldHtml('dt', 'dt (s)', p.dt)}${fieldHtml('t_end', 't_end (s)', p.t_end)}</div>`;
  } else if (m === 'sphend3d') {
    html = `<div class="param-grid">${fieldHtml('L', 'Length L (m)', p.L)}${fieldHtml('theta0_deg', 'θ₀ (°)', p.theta0_deg)}${fieldHtml('phi_dot0', 'ω_φ₀', p.phi_dot0)}${fieldHtml('b', 'Damping b', p.b)}${fieldHtml('dt', 'dt (s)', p.dt)}${fieldHtml('t_end', 't_end (s)', p.t_end)}</div>`;
  } else if (m === 'orbital3d') {
    html = `<div class="param-grid">${fieldHtml('M', 'Mass M', p.M, { full: true })}${fieldHtml('r0', 'r₀ (m)', p.r0)}${fieldHtml('v0', 'v₀ (m/s)', p.v0)}${fieldHtml('incl_deg', 'Incl (°)', p.incl_deg)}${fieldHtml('dt', 'dt (s)', p.dt)}${fieldHtml('t_end', 't_end (s)', p.t_end, { full: true })}</div>`;
  } else if (m === 'lorenz3d') {
    html = `<div class="param-grid">${fieldHtml('sigma', 'σ', p.sigma)}${fieldHtml('rho', 'ρ', p.rho)}${fieldHtml('beta', 'β', p.beta)}${fieldHtml('dt', 'dt', p.dt)}${fieldHtml('t_end', 't_end', p.t_end, { full: true })}</div>`;
  } else if (m === 'membrane3d') {
    html = `<div class="param-grid">${fieldHtml('m_mode', 'Mode m', p.m_mode, { step: 1 })}${fieldHtml('n_mode', 'Mode n', p.n_mode, { step: 1 })}${fieldHtml('A', 'Amplitude A', p.A, { full: true })}</div>`;
  } else if (m === 'hydrogen3d') {
    html = `<div class="param-grid">${fieldHtml('orbital', 'Orbital', p.orbital, { options: [{ v: 1, l: '1 = 1s' }, { v: 2, l: '2 = 2pz' }, { v: 3, l: '3 = 3dz²' }] })}${fieldHtml('n_pts', 'Samples', p.n_pts, { step: 50 })}</div>`;
  } else {
    html = `<div class="param-grid">${Object.entries(p).map(([k, v]) => fieldHtml(k, k, v)).join('')}</div>`;
  }

  if ($('paramForm')) {
    $('paramForm').innerHTML = html;
    $('paramForm').querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('change', () => { state.params[m][el.name] = Number(el.value); runCurrentSimulation(); });
    });
  }
}

const SIM_RUNNERS = {
  rlc: simulateRlc, lorentz: simulateLorentz, rcrl: simulateRcRl, projectile: simulateProjectile,
  pendulum: simulatePendulum, cooling: simulateCooling, sweep: simulateRlcSweep, shm: simulateDrivenShm,
  orbital: simulateOrbital, collision: simulateCollision, fluid: simulateFluidDraining, heat: simulateHeatDiffusion,
  gas: simulateIdealGasPv, optics: simulateInterference, wave: simulateStandingWave, decay: simulateDecay,
  photoelectric: simulatePhotoelectric, bfield: simulateMagneticField,
  emwave3d: simulateEmWave3D, dipole3d: simulateDipole3D, proj3d: simulateProjectile3D,
  sphend3d: simulateSphericalPendulum3D, orbital3d: simulateOrbital3D, lorenz3d: simulateLorenz3D,
  membrane3d: simulateMembrane3D, hydrogen3d: simulateHydrogen3D,
};

function runCurrentSimulation() {
  if ($('errorSlot')) $('errorSlot').innerHTML = '';
  try {
    const res = SIM_RUNNERS[state.mode](state.params[state.mode]);
    state.result = res;
    renderOutputs(res);
  } catch (err) {
    state.result = null;
    if ($('errorSlot')) $('errorSlot').innerHTML = `<div class="error-box">⚠️ ${err.message}</div>`;
  }
}

function renderOutputs(res) {
  const { mode, metrics, rows, plotRows, exports } = res;
  const keys = Object.keys(exports);
  if (!state.selectedExportKey || !exports[state.selectedExportKey]) state.selectedExportKey = keys[0];
  if ($('exportSelect')) {
    $('exportSelect').innerHTML = keys.map((k) => `<option value="${k}" ${k === state.selectedExportKey ? 'selected' : ''}>${exports[k].label}</option>`).join('');
  }
  if ($('rowInfoSub')) {
    $('rowInfoSub').textContent = `Simulated ${res.totalSteps.toLocaleString()} steps · ${rows.length.toLocaleString()} rows ready`;
  }

  const kpis = Object.entries(metrics).slice(0, 4).map(([k, v], i) => ({
    cls: ['', 'blue', 'orange', 'purple'][i % 4],
    l: k,
    v: typeof v === 'number' ? fmtSci(v, 4) : String(v),
    s: mode.toUpperCase(),
  }));
  if ($('kpiGrid')) {
    $('kpiGrid').innerHTML = kpis.map((k) => `<div class="kpi-card ${k.cls}"><div class="kpi-label">${k.l}</div><div class="kpi-val">${k.v}</div><div class="kpi-sub">${k.s}</div></div>`).join('');
  }

  const hasCanvas3D = typeof Charts.draw3DSceneOnCanvas === 'function';
  let chartsHtml = '';

  if (THREE_D_MODES.has(mode) && hasCanvas3D) {
    chartsHtml = `
      <div class="card">
        <div class="plot-box" style="padding:0;overflow:hidden">
          <canvas id="scene3dCanvas" style="width:100%;height:540px;display:block;cursor:grab;touch-action:none"></canvas>
        </div>
      </div>
    `;
  } else if (mode === 'emwave3d' && Charts.buildEmWave3DSvg) {
    chartsHtml = `<div class="card"><div class="plot-box" id="scene3dBox">${Charts.buildEmWave3DSvg(plotRows, metrics.E0, state.yaw, state.pitch, state.theme)}</div></div>`;
  } else if (mode === 'dipole3d' && Charts.buildDipole3DSvg) {
    chartsHtml = `<div class="card"><div class="plot-box" id="scene3dBox">${Charts.buildDipole3DSvg(res.fieldLines, res.charges, state.yaw, state.pitch, state.theme)}</div></div>`;
  } else if (mode === 'membrane3d' && Charts.buildSurface3DSvg) {
    chartsHtml = `<div class="card"><div class="plot-box" id="scene3dBox">${Charts.buildSurface3DSvg(res.zGrid, metrics.A, state.yaw, state.pitch, state.theme)}</div></div>`;
  } else if (mode === 'hydrogen3d' && Charts.buildPointCloud3DSvg) {
    chartsHtml = `<div class="card"><div class="plot-box" id="scene3dBox">${Charts.buildPointCloud3DSvg(plotRows, metrics.rMax, state.yaw, state.pitch, state.theme)}</div></div>`;
  } else if (['lorentz', 'proj3d', 'sphend3d', 'orbital3d', 'lorenz3d'].includes(mode) && Charts.build3DTrajectorySvg) {
    chartsHtml = `<div class="card"><div class="plot-box" id="scene3dBox">${Charts.build3DTrajectorySvg(plotRows, state.yaw, state.pitch, state.theme, SIM_I18N[state.lang].modes[mode].name)}</div></div>`;
  } else if (mode === 'rlc') {
    chartsHtml = `<div class="card"><div class="plot-box">${Charts.buildDualYChartSvg({ title: `RLC AC (${res.wfName})`, xlabel: 't (s)', y1label: 'V (V)', y2label: 'I (A)', points1: plotRows.map((r) => ({ x: r.t, y: r.v_source })), points2: plotRows.map((r) => ({ x: r.t, y: r.i })), theme: state.theme })}</div></div>`;
  } else if (mode === 'collision') {
    chartsHtml = `<div class="card"><div class="plot-box">${Charts.buildCollisionBarSvg(metrics, state.theme)}</div></div>`;
  } else if (mode === 'optics') {
    chartsHtml = `<div class="card"><div class="plot-box">${Charts.buildFringeStripSvg(plotRows, metrics.lambda_nm)}</div></div>` + `<div class="card"><div class="plot-box">${Charts.buildLineChartSvg({ title: 'Double-Slit Intensity', xlabel: 'y (mm)', ylabel: 'I/I₀', series: [{ label: 'I', colorKey: 'c1', points: plotRows.map((r) => ({ x: r.y_mm, y: r.I })) }], theme: state.theme })}</div></div>`;
  } else if (mode === 'heat') {
    const tMin = Math.min(...rows.map((r) => r.T_final)), tMax = Math.max(...rows.map((r) => r.T_final));
    chartsHtml = `<div class="card"><div class="plot-box">${Charts.buildHeatRodSvg(rows, tMin, tMax)}</div></div>` + `<div class="card"><div class="plot-box">${Charts.buildLineChartSvg({ title: '1D Heat T(x)', xlabel: 'x (m)', ylabel: '°C', series: [{ label: 'T_final', colorKey: 'c2', points: rows.map((r) => ({ x: r.x, y: r.T_final })) }], theme: state.theme })}</div></div>`;
  } else if (plotRows?.length) {
    const keys2 = Object.keys(plotRows[0]).filter((k) => k !== 't');
    const xKey = 't' in plotRows[0] ? 't' : Object.keys(plotRows[0])[0];
    const yKey = keys2[0] || Object.keys(plotRows[0])[1];
    chartsHtml = `<div class="card"><div class="plot-box">${Charts.buildLineChartSvg({ title: SIM_I18N[state.lang].modes[mode].name, xlabel: xKey, ylabel: yKey, series: [{ label: yKey, colorKey: 'c1', points: plotRows.map((r) => ({ x: r[xKey], y: r[yKey] })) }], theme: state.theme })}</div></div>`;
  }

  if ($('chartsArea')) $('chartsArea').innerHTML = chartsHtml;

  if (THREE_D_MODES.has(mode) && hasCanvas3D) {
    const canvas = $('scene3dCanvas');
    const title = (SIM_I18N[state.lang] || SIM_I18N.th).modes[mode].name;
    let dragging = false, lx = 0, ly = 0, vx = 0, vy = 0, rafId = 0;

    const drawFrame = () => Charts.draw3DSceneOnCanvas(canvas, res, mode, state.yaw, state.pitch, state.theme, title);
    drawFrame();

    const stepInertia = () => {
      rafId = 0;
      if (!dragging) {
        state.yaw += vx;
        state.pitch = Math.max(-85, Math.min(85, state.pitch + vy));
        vx *= 0.92;
        vy *= 0.92;
      }
      drawFrame();
      if (dragging || Math.abs(vx) > 0.08 || Math.abs(vy) > 0.08) {
        rafId = requestAnimationFrame(stepInertia);
      }
    };

    canvas?.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY; vx = 0; vy = 0;
      canvas.style.cursor = 'grabbing';
      canvas.setPointerCapture(e.pointerId);
      if (!rafId) rafId = requestAnimationFrame(stepInertia);
    });
    canvas?.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      vx = dx * 1.15; vy = dy * 0.95;
      state.yaw += vx;
      state.pitch = Math.max(-85, Math.min(85, state.pitch + vy));
      if (!rafId) rafId = requestAnimationFrame(stepInertia);
    });
    const stopDrag = () => { dragging = false; if (canvas) canvas.style.cursor = 'grab'; };
    canvas?.addEventListener('pointerup', stopDrag);
    canvas?.addEventListener('pointercancel', stopDrag);
  }

  renderPreviewTable();
}

function renderPreviewTable() {
  if (!state.result || !$('previewTableWrap')) return;
  const exp = state.result.exports[state.selectedExportKey];
  if (!exp) return;
  const lines = exp.build().trim().split('\n');
  const headers = lines[0].split(',');
  const bodyRows = lines.slice(1, 61).map((l) => l.split(','));
  if ($('previewSub')) $('previewSub').textContent = `${exp.filename} — ${lines.length - 1} rows`;
  $('previewTableWrap').innerHTML = `<table class="data-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

window.addEventListener('message', (e) => {
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'request-gemini-context') {
    const exp = state.result?.exports?.[state.selectedExportKey];
    const csvPreview = exp ? exp.build().split('\n').slice(0, 12).join('\n') : '';
    window.parent.postMessage({
      type: 'gemini-context',
      source: 'simulator',
      context: {
        mode: state.mode,
        params: state.params[state.mode] || {},
        kpis: state.result?.kpis || [],
        exportFilename: exp?.filename || '',
        csvSample: csvPreview,
      },
    }, window.location.origin);
    return;
  }
  const prefs = msg.type === 'suite-prefs'
    ? msg
    : (msg.type === 'prefs' || msg.type === 'set-prefs')
      ? (msg.prefs || msg.payload || msg)
      : null;
  if (!prefs) return;

  const nextLang = prefs.lang === 'en' || prefs.lang === 'th' ? prefs.lang : state.lang;
  const nextTheme = prefs.theme === 'dark' || prefs.theme === 'light' ? prefs.theme : state.theme;
  if (nextLang === state.lang && nextTheme === state.theme) return;

  state.lang = nextLang;
  state.theme = nextTheme;
  applyThemeAndLang();
  renderModeBar();
  renderSidebar();
  if (state.result) renderOutputs(state.result);
});

$('btnLang')?.addEventListener('click', () => {
  state.lang = state.lang === 'th' ? 'en' : 'th';
  applyThemeAndLang(); renderModeBar(); renderSidebar();
  if (state.result) renderOutputs(state.result);
});
$('btnTheme')?.addEventListener('click', () => {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  applyThemeAndLang();
  if (state.result) renderOutputs(state.result);
});
$('btnRun')?.addEventListener('click', () => { runCurrentSimulation(); showToast('Simulation updated'); });
$('exportSelect')?.addEventListener('change', (e) => { state.selectedExportKey = e.target.value; renderPreviewTable(); });

const doDownload = () => {
  if (!state.result) return;
  const exp = state.result.exports[state.selectedExportKey];
  if (!exp) return;
  downloadFile(exp.build(), exp.filename);
  showToast(`Downloaded ${exp.filename}`);
};
$('btnDownloadCsv')?.addEventListener('click', doDownload);
$('btnDownloadFull')?.addEventListener('click', doDownload);
$('btnCopyCsv')?.addEventListener('click', async () => {
  if (!state.result) return;
  const exp = state.result.exports[state.selectedExportKey];
  if (!exp) return;
  await navigator.clipboard.writeText(exp.build());
  showToast(`Copied ${exp.filename}`);
});
$('btnSendAnalyzer')?.addEventListener('click', () => {
  if (!state.result) return;
  const exp = state.result.exports[state.selectedExportKey];
  if (!exp) return;
  sendCsvToLabAnalyzer(exp.build(), exp.filename);
});

applyThemeAndLang();
renderModeBar();
renderSidebar();
runCurrentSimulation();
if (IS_EMBEDDED) window.parent.postMessage({ type: 'simulator-ready' }, '*');