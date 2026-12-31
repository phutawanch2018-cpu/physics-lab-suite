/* =========================================================================
 * analyzer.js - Full ES module port of Lab_data_analyzer.cpp
 * Preserves exact algorithms for:
 *  - Header/unit detection & electrical/physics/laser metadata
 *  - 2-column & 3-column (Dual-Y) CSV/TSV/space parsing
 *  - Descriptive stats (Mean, SD, SE, Min, Max)
 *  - Linear, Quadratic (3x3 pivot), Exponential (coarse+fine C search),
 *    Gaussian (peak/FWHM init + coordinate/Gauss-Newton refinement),
 *    and Sinusoidal (coarse+fine frequency sweep) curve fitting
 *  - Automatic best-model selection matching C++ logic + Gaussian guard
 *  - AC/DC & Two-Channel Electrical Metrics (RMS, Crest, Form, P, S, Q, PF, Z)
 *  - Laser & Optics Metrics (Peak, FWHM, Centroid, Integrated Power)
 *  - Numerical calculus: central-difference dy/dx & trapezoidal integral
 *  - Extended web features: bounded integral [a, b] & physics interpretation
 * ========================================================================= */

export const FitModelType = {
  NONE: 'none',
  LINEAR: 'linear',
  QUADRATIC: 'quadratic',
  EXPONENTIAL: 'exponential',
  GAUSSIAN: 'gaussian',
  SINUSOIDAL: 'sinusoidal',
};

function toLowerStr(src) {
  return String(src ?? '').toLowerCase();
}

function trimWs(s) {
  return String(s ?? '').trim();
}

function hasToken(s, tok) {
  if (!s || !tok) return false;
  return s === tok || s.includes(tok);
}

function eqExact(s, tok) {
  return s === tok;
}

export function isLaserToken(s) {
  const low = trimWs(toLowerStr(s));
  return eqExact(low, 'x_mm') || eqExact(low, 'angle_deg') || eqExact(low, 'intensity') ||
    eqExact(low, 'intensity_mw') || eqExact(low, 'power_mw') || eqExact(low, 'current_ma') ||
    hasToken(low, 'laser') || hasToken(low, 'intens') || hasToken(low, 'fwhm') ||
    hasToken(low, 'beam') || hasToken(low, 'fringe') || hasToken(low, 'wavelength') ||
    hasToken(low, 'lambda') || hasToken(low, 'optical');
}

export function formatElectricalAxis(raw, isTimeAxis = false) {
  const clean = trimWs(!raw ? 'val' : raw);
  const low = toLowerStr(clean);

  if (clean.includes('(') || clean.includes('[')) {
    return clean;
  }

  if (eqExact(low, 'x_mm')) return 'Position x (mm)';
  if (eqExact(low, 'x_m')) return 'Position x (m)';
  if (eqExact(low, 'y_m')) return 'Position y (m)';
  if (eqExact(low, 'vx') || eqExact(low, 'v_x')) return 'Velocity v_x (m/s)';
  if (eqExact(low, 'vy') || eqExact(low, 'v_y')) return 'Velocity v_y (m/s)';
  if (eqExact(low, 'ke') || eqExact(low, 'k_e')) return 'Kinetic Energy K (J)';
  if (eqExact(low, 'pe') || eqExact(low, 'u_e')) return 'Potential Energy U (J)';
  if (eqExact(low, 'power_w') || eqExact(low, 'p_w')) return 'Instantaneous Power p (W)';
  if (eqExact(low, 'i_l') || eqExact(low, 'il')) return 'Inductor Current i_L (A)';
  if (eqExact(low, 'angle_deg')) return 'Angle θ (deg)';
  if (eqExact(low, 'intensity_mw')) return 'Intensity I (mW)';
  if (eqExact(low, 'intensity')) return 'Intensity I (a.u.)';
  if (eqExact(low, 'power_mw')) return 'Optical Power P (mW)';
  if (eqExact(low, 'current_ma')) return 'Drive Current I (mA)';

  if (isTimeAxis || eqExact(low, 't') || eqExact(low, 't_s') ||
      eqExact(low, 'time') || hasToken(low, 'time')) {
    return 'Time t (s)';
  }
  if (eqExact(low, 'v') || eqExact(low, 'v_v') || hasToken(low, 'volt')) {
    return 'Voltage V (V)';
  }
  if (eqExact(low, 'vc') || eqExact(low, 'v_c') || eqExact(low, 'v_c_v') || hasToken(low, 'cap_volt')) {
    return 'Capacitor Voltage V_C (V)';
  }
  if (eqExact(low, 'vr') || eqExact(low, 'v_r') || eqExact(low, 'v_r_v') || hasToken(low, 'res_volt')) {
    return 'Resistor Voltage V_R (V)';
  }
  if (eqExact(low, 'vl') || eqExact(low, 'v_l') || eqExact(low, 'v_l_v') || hasToken(low, 'ind_volt')) {
    return 'Inductor Voltage V_L (V)';
  }
  if (eqExact(low, 'vs') || eqExact(low, 'v_s') || eqExact(low, 'v_source') ||
      eqExact(low, 'v_source_v') || hasToken(low, 'source')) {
    return 'Source Voltage V_s (V)';
  }
  if (eqExact(low, 'v0') || hasToken(low, 'stop')) {
    return 'Stopping Potential V0 (V)';
  }
  if (eqExact(low, 'i') || eqExact(low, 'i_a') || eqExact(low, 'curr') ||
      eqExact(low, 'current') || hasToken(low, 'curr')) {
    return 'Current I (A)';
  }
  if (eqExact(low, 'q') || eqExact(low, 'q_c') || hasToken(low, 'charge')) {
    return 'Charge q (C)';
  }
  if (eqExact(low, 'p') || hasToken(low, 'power')) {
    return 'Power P (W)';
  }
  if (eqExact(low, 's') || eqExact(low, 'va') || hasToken(low, 'apparent')) {
    return 'Apparent Power S (VA)';
  }
  if (eqExact(low, 'var') || hasToken(low, 'reactive')) {
    return 'Reactive Power Q (var)';
  }
  if (eqExact(low, 'r') || eqExact(low, 'res') || hasToken(low, 'resist')) {
    return 'Resistance R (Ohm)';
  }
  if (eqExact(low, 'l') || eqExact(low, 'ind') || hasToken(low, 'induct')) {
    return 'Inductance L (H)';
  }
  if (eqExact(low, 'c') || eqExact(low, 'cap') || hasToken(low, 'capacit')) {
    return 'Capacitance C (F)';
  }
  if (eqExact(low, 'z') || eqExact(low, 'imp') || hasToken(low, 'imped')) {
    return 'Impedance Z (Ohm)';
  }
  if (eqExact(low, 'x') || eqExact(low, 'react') || hasToken(low, 'reactance')) {
    return 'Reactance X (Ohm)';
  }
  if (eqExact(low, 'f') || eqExact(low, 'freq')) {
    return 'Frequency f (Hz)';
  }
  if (eqExact(low, 'w') || eqExact(low, 'omega')) {
    return 'Angular Frequency omega (rad/s)';
  }
  if (eqExact(low, 'phi') || eqExact(low, 'phase')) {
    return 'Phase Angle phi (rad)';
  }
  if (eqExact(low, 'b') || eqExact(low, 'bfield') || hasToken(low, 'mag')) {
    return 'Magnetic Field B (T)';
  }
  if (eqExact(low, 'e') || eqExact(low, 'efield')) {
    return 'Electric Field E (V/m)';
  }
  if (eqExact(low, 'flux') || eqExact(low, 'dphi')) {
    return 'Magnetic Flux Phi (Wb)';
  }
  if (eqExact(low, 'emf')) {
    return 'Induced EMF (V)';
  }
  if (eqExact(low, 'g') || eqExact(low, 'cond') || hasToken(low, 'conduct')) {
    return 'Conductance G (S)';
  }
  if (eqExact(low, 'energy') || eqExact(low, 'u')) {
    return 'Electrical Energy U (J)';
  }
  if (eqExact(low, 'vel') || hasToken(low, 'vel')) {
    return 'Velocity v (m/s)';
  }
  if (eqExact(low, 'pos') || eqExact(low, 'dist')) {
    return 'Position x (m)';
  }
  if (hasToken(low, 'temp')) {
    return 'Temperature T (K or C)';
  }
  if (hasToken(low, 'press')) {
    return 'Pressure P (Pa)';
  }
  if (hasToken(low, 'force')) {
    return 'Force F (N)';
  }
  if (hasToken(low, 'acc')) {
    return 'Acceleration a (m/s^2)';
  }
  if (hasToken(low, 'heat')) {
    return 'Heat Q (J)';
  }
  return clean;
}

export function isElectricalToken(s) {
  const low = trimWs(toLowerStr(s));
  return eqExact(low, 'v') || eqExact(low, 'v_v') || eqExact(low, 'vc') || eqExact(low, 'v_c') ||
    eqExact(low, 'v_c_v') || eqExact(low, 'vr') || eqExact(low, 'v_r') || eqExact(low, 'v_r_v') ||
    eqExact(low, 'vl') || eqExact(low, 'v_l') || eqExact(low, 'v_l_v') || eqExact(low, 'vs') ||
    eqExact(low, 'v_source') || eqExact(low, 'v_source_v') || eqExact(low, 'v0') ||
    eqExact(low, 'i') || eqExact(low, 'i_a') || eqExact(low, 'i_l') || eqExact(low, 'il') ||
    eqExact(low, 'q') || eqExact(low, 'q_c') || eqExact(low, 'p') || eqExact(low, 'power_w') ||
    eqExact(low, 's') || eqExact(low, 'va') || eqExact(low, 'var') || eqExact(low, 'r') ||
    eqExact(low, 'l') || eqExact(low, 'c') || eqExact(low, 'z') || eqExact(low, 'x') ||
    eqExact(low, 'f') || eqExact(low, 'w') || eqExact(low, 'omega') || eqExact(low, 'phi') ||
    eqExact(low, 'phase') || eqExact(low, 'b') || eqExact(low, 'e') || eqExact(low, 'flux') ||
    eqExact(low, 'emf') || eqExact(low, 'g') || eqExact(low, 'energy') ||
    hasToken(low, 'volt') || hasToken(low, 'curr') || hasToken(low, 'charge') ||
    hasToken(low, 'power') || hasToken(low, 'resist') || hasToken(low, 'induct') ||
    hasToken(low, 'capacit') || hasToken(low, 'imped') || hasToken(low, 'react') ||
    hasToken(low, 'freq') || hasToken(low, 'phase') || hasToken(low, 'flux') ||
    hasToken(low, 'emf') || hasToken(low, 'conduct');
}

export function detectPlotMeta(col1Raw, col2Raw, col3Raw = '') {
  const meta = {
    col1_raw: trimWs(!col1Raw ? 'x' : col1Raw),
    col2_raw: trimWs(!col2Raw ? 'y' : col2Raw),
    col3_raw: trimWs(col3Raw),
    title: 'Lab Curve Fit',
    xlabel: 'x',
    ylabel: 'y',
    y2label: 'y2',
    category: 'general',
  };

  const c1 = toLowerStr(meta.col1_raw);
  const c2 = toLowerStr(meta.col2_raw);
  const c1IsTime = eqExact(c1, 't') || eqExact(c1, 't_s') || hasToken(c1, 'time');

  meta.xlabel = formatElectricalAxis(meta.col1_raw, c1IsTime);
  meta.ylabel = formatElectricalAxis(meta.col2_raw, false);
  meta.y2label = !meta.col3_raw ? 'y2' : formatElectricalAxis(meta.col3_raw, false);
  meta.title = `Lab Data Analysis (${meta.ylabel} vs ${meta.xlabel})`;

  const isLaser = isLaserToken(meta.col1_raw) || isLaserToken(meta.col2_raw) ||
    (meta.col3_raw && isLaserToken(meta.col3_raw));
  const isElec = isElectricalToken(meta.col1_raw) || isElectricalToken(meta.col2_raw) ||
    (meta.col3_raw && isElectricalToken(meta.col3_raw));

  if (isLaser) {
    meta.title = meta.col3_raw
      ? `Laser Dual-Channel Response (${meta.ylabel} & ${meta.y2label} vs ${meta.xlabel})`
      : `Laser Profile (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'laser';
    return meta;
  }

  if (meta.col3_raw) {
    if (isElectricalToken(meta.col2_raw) || isElectricalToken(meta.col3_raw)) {
      meta.title = `Dual-Axis Electrical Response (${meta.ylabel} and ${meta.y2label} vs ${meta.xlabel})`;
      meta.category = 'electrical';
    } else {
      meta.title = `Dual-Axis Response (${meta.ylabel} and ${meta.y2label} vs ${meta.xlabel})`;
      meta.category = 'physics';
    }
    return meta;
  }

  if (c1IsTime && (eqExact(c2, 'v') || hasToken(c2, 'vel'))) {
    meta.title = 'Velocity vs Time (v - t)';
    meta.xlabel = 'Time t (s)';
    meta.ylabel = 'Velocity v (m/s)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'v') || hasToken(c1, 'volt')) && (eqExact(c2, 'i') || hasToken(c2, 'curr'))) {
    meta.title = 'Current vs Voltage Characteristic (I - V)';
    meta.xlabel = 'Voltage V (V)';
    meta.ylabel = 'Current I (A)';
    meta.category = 'electrical';
    return meta;
  }
  if ((eqExact(c1, 'i') || hasToken(c1, 'curr')) && (eqExact(c2, 'v') || hasToken(c2, 'volt'))) {
    meta.title = 'Voltage vs Current Characteristic (V - I)';
    meta.xlabel = 'Current I (A)';
    meta.ylabel = 'Voltage V (V)';
    meta.category = 'electrical';
    return meta;
  }
  if (c1IsTime && (eqExact(c2, 'x') || eqExact(c2, 's') || hasToken(c2, 'pos') || hasToken(c2, 'dist'))) {
    meta.title = 'Position vs Time (x - t)';
    meta.xlabel = 'Time t (s)';
    meta.ylabel = 'Position x (m)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'v') || hasToken(c1, 'vol')) && (eqExact(c2, 'p') || hasToken(c2, 'press'))) {
    meta.title = 'Pressure vs Volume (P - V)';
    meta.xlabel = 'Volume V (m^3)';
    meta.ylabel = 'Pressure P (Pa)';
    meta.category = 'physics';
    return meta;
  }
  if (c1IsTime && (hasToken(c2, 'temp') || eqExact(c2, 't'))) {
    meta.title = 'Temperature vs Time (T - t)';
    meta.xlabel = 'Time t (s)';
    meta.ylabel = 'Temperature T (K or C)';
    meta.category = 'physics';
    return meta;
  }
  if ((hasToken(c1, 'temp') || eqExact(c1, 't')) && (eqExact(c2, 'p') || hasToken(c2, 'press'))) {
    meta.title = 'Pressure vs Temperature (P - T)';
    meta.xlabel = 'Temperature T (K)';
    meta.ylabel = 'Pressure P (Pa)';
    meta.category = 'physics';
    return meta;
  }
  if ((hasToken(c1, 't^2') || hasToken(c1, 't2')) &&
      (eqExact(c2, 'x') || eqExact(c2, 's') || hasToken(c2, 'pos') || hasToken(c2, 'dist'))) {
    meta.title = 'Position vs Time Squared (x - t^2)';
    meta.xlabel = 'Time Squared t^2 (s^2)';
    meta.ylabel = 'Position x (m)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'x') || hasToken(c1, 'dl') || hasToken(c1, 'dx') || hasToken(c1, 'stretch')) &&
      (eqExact(c2, 'f') || hasToken(c2, 'force'))) {
    meta.title = 'Force vs Extension / Displacement (F - x)';
    meta.xlabel = 'Extension / Displacement (m)';
    meta.ylabel = 'Force F (N)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'm') || hasToken(c1, 'mass') || eqExact(c1, 'f') || hasToken(c1, 'force')) &&
      (eqExact(c2, 'a') || hasToken(c2, 'acc'))) {
    meta.title = `Acceleration vs ${meta.xlabel}`;
    meta.ylabel = 'Acceleration a (m/s^2)';
    meta.category = 'physics';
    return meta;
  }
  if ((c1IsTime || hasToken(c1, 'dphi') || hasToken(c1, 'flux')) &&
      (hasToken(c2, 'vc') || hasToken(c2, 'vr') || hasToken(c2, 'vl') || hasToken(c2, 'vs') ||
       eqExact(c2, 'v') || eqExact(c2, 'i') || eqExact(c2, 'q') || hasToken(c2, 'curr') ||
       hasToken(c2, 'volt') || hasToken(c2, 'emf') || hasToken(c2, 'power') || hasToken(c2, 'ind'))) {
    meta.title = `Electrical Transient / AC Response (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'electrical';
    return meta;
  }
  if (isElectricalToken(meta.col2_raw) && isElectricalToken(meta.col1_raw)) {
    meta.title = `Electrical Characteristic (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'electrical';
    return meta;
  }
  if ((hasToken(c1, 'dt') || hasToken(c1, 'dtemp') || eqExact(c1, 'm') || hasToken(c1, 'mass')) &&
      (eqExact(c2, 'q') || hasToken(c2, 'heat'))) {
    meta.title = `Heat Q vs ${meta.xlabel}`;
    meta.ylabel = 'Heat Q (J)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'l') || hasToken(c1, 'len')) &&
      (hasToken(c2, 't^2') || hasToken(c2, 't2') || eqExact(c2, 't') || hasToken(c2, 'period'))) {
    meta.title = `Pendulum Period vs Length (${meta.ylabel} - L)`;
    meta.xlabel = 'Pendulum Length L (m)';
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'f') || hasToken(c1, 'freq') || hasToken(c1, '1/lambda') || hasToken(c1, 'inv_lambda')) &&
      (hasToken(c2, 'lambda') || hasToken(c2, 'wave') || eqExact(c2, 'f') || hasToken(c2, 'freq'))) {
    meta.title = `Wave Relation (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'physics';
    return meta;
  }
  if ((hasToken(c1, 'sin') || hasToken(c1, 'theta') || hasToken(c1, 'ang')) &&
      (hasToken(c2, 'sin') || hasToken(c2, 'theta') || hasToken(c2, 'ang'))) {
    meta.title = `Refraction Angle Relation (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'n') || hasToken(c1, 'order') || eqExact(c1, 'd') || hasToken(c1, 'slit')) &&
      (eqExact(c2, 'y') || hasToken(c2, 'pos') || hasToken(c2, 'sin'))) {
    meta.title = `Interference / Diffraction (${meta.ylabel} vs ${meta.xlabel})`;
    meta.category = 'physics';
    return meta;
  }
  if ((eqExact(c1, 'f') || hasToken(c1, 'freq')) &&
      (hasToken(c2, 'v0') || hasToken(c2, 'stop') || hasToken(c2, 'pot'))) {
    meta.title = 'Photoelectric Stopping Potential vs Frequency';
    meta.xlabel = 'Frequency f (Hz)';
    meta.ylabel = 'Stopping Potential V0 (V)';
    meta.category = 'physics';
    return meta;
  }
  if (c1IsTime && (hasToken(c2, 'ln') || hasToken(c2, 'count') || hasToken(c2, 'activity'))) {
    meta.title = `Radioactive Decay vs Time (${meta.ylabel} vs ${meta.xlabel})`;
    meta.xlabel = 'Time t (s)';
    meta.category = 'physics';
    return meta;
  }
  if (c1IsTime && hasToken(c2, 'acc')) {
    meta.title = 'Acceleration vs Time (a - t)';
    meta.xlabel = 'Time t (s)';
    meta.ylabel = 'Acceleration a (m/s^2)';
    meta.category = 'physics';
    return meta;
  }

  meta.category = isElec ? 'electrical' : 'general';
  return meta;
}

/* =========================================================================
 * Simulation Metadata Extraction (Non-breaking extension for Simulator CSV)
 * ========================================================================= */
export function parseSimulationCommentMeta(rawText) {
  const lines = String(rawText ?? '').split(/\r?\n/);
  const meta = {
    isSimulation: false,
    source: '',
    model: '',
    solver: '',
    params: {},
    notes: [],
  };

  for (const rawLine of lines) {
    const line = trimWs(rawLine);
    if (!line.startsWith('#') && !line.startsWith(';')) continue;
    const body = trimWs(line.replace(/^[#;]+/, ''));
    if (!body) continue;

    const lower = body.toLowerCase();
    if (lower.includes('sim') || lower.includes('rk4') || lower.includes('solver') || lower.includes('simulator')) {
      meta.isSimulation = true;
    }
    const kvMatch = body.match(/^([a-zA-Z0-9_.-]+)\s*[:=]\s*(.+)$/);
    if (kvMatch) {
      const k = kvMatch[1].trim().toLowerCase();
      const v = kvMatch[2].trim();
      meta.params[k] = v;
      if (k === 'source' || k === 'sim_source' || k === 'app') {
        meta.source = v;
        meta.isSimulation = true;
      } else if (k === 'model' || k === 'mode' || k === 'sim_mode' || k === 'experiment') {
        meta.model = v;
        meta.isSimulation = true;
      } else if (k === 'solver' || k === 'method' || k === 'integrator') {
        meta.solver = v;
        meta.isSimulation = true;
      }
    } else {
      meta.notes.push(body);
    }
  }
  return meta;
}

/* =========================================================================
 * Laser & Optics Metrics Helper
 * ========================================================================= */
export function computeLaserMetrics(ds) {
  const n = ds?.x?.length ?? 0;
  const isLaser = ds?.meta?.category === 'laser' ||
    isLaserToken(ds?.meta?.col1_raw) ||
    isLaserToken(ds?.meta?.col2_raw) ||
    (ds?.hasY2 && isLaserToken(ds?.meta?.col3_raw));

  if (n < 2) {
    return { valid: false, isLaser, peakY: 0, peakX: 0, centroidX: 0, fwhm: NaN, integralArea: 0 };
  }

  const pairs = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i] })).sort((a, b) => a.x - b.x);
  let peakY = pairs[0].y;
  let peakX = pairs[0].x;
  let sumW = 0;
  let sumXW = 0;
  let integralArea = 0;

  for (let i = 0; i < pairs.length; i++) {
    const { x, y } = pairs[i];
    if (y > peakY) {
      peakY = y;
      peakX = x;
    }
    const w = Math.max(0, y);
    sumW += w;
    sumXW += x * w;
    if (i > 0) {
      const dx = x - pairs[i - 1].x;
      if (dx > 0) integralArea += 0.5 * (y + pairs[i - 1].y) * dx;
    }
  }

  const centroidX = sumW > 1e-18 ? sumXW / sumW : peakX;
  const halfMax = peakY * 0.5;
  let leftX = null;
  let rightX = null;

  for (let i = 1; i < pairs.length; i++) {
    const p0 = pairs[i - 1];
    const p1 = pairs[i];
    if (leftX === null && ((p0.y <= halfMax && p1.y >= halfMax) || (p0.y >= halfMax && p1.y <= halfMax))) {
      const dy = p1.y - p0.y;
      const t = Math.abs(dy) > 1e-18 ? (halfMax - p0.y) / dy : 0;
      leftX = p0.x + t * (p1.x - p0.x);
    }
    if ((p0.y >= halfMax && p1.y <= halfMax) || (p0.y <= halfMax && p1.y >= halfMax)) {
      const dy = p1.y - p0.y;
      const t = Math.abs(dy) > 1e-18 ? (halfMax - p0.y) / dy : 0;
      rightX = p0.x + t * (p1.x - p0.x);
    }
  }

  const fwhm = (leftX !== null && rightX !== null && rightX >= leftX) ? (rightX - leftX) : NaN;
  return { valid: true, isLaser, peakY, peakX, centroidX, fwhm, integralArea };
}

/* =========================================================================
 * Physical Interpretation Helper (Slope, Intercept, Integral Meaning)
 * ========================================================================= */
export function interpretPhysicsContext(meta, stats, totalIntegral) {
  const c1 = toLowerStr(meta.col1_raw);
  const c2 = toLowerStr(meta.col2_raw);
  const c1IsTime = eqExact(c1, 't') || eqExact(c1, 't_s') || hasToken(c1, 'time');

  if (meta.category === 'laser' || isLaserToken(c1) || isLaserToken(c2)) {
    return {
      key: 'laser',
      domain: 'laser',
      slopeLabelTh: 'อัตราการเปลี่ยนความเข้มลำแสง (dI/dx)',
      slopeLabelEn: 'Intensity Gradient (dI/dx)',
      slopeUnit: `${meta.ylabel} / ${meta.xlabel}`,
      interceptLabelTh: 'ค่าฐาน / ออฟเซตลำแสง',
      interceptLabelEn: 'Baseline Offset',
      interceptUnit: meta.ylabel,
      areaLabelTh: 'กำลัง/พลังงานลำแสงรวม (∫I dx)',
      areaLabelEn: 'Integrated Beam Power (∫I dx)',
      areaUnit: `(${meta.ylabel})·(${meta.xlabel})`,
      formula: '∫ I(x) dx,  FWHM ≈ 2.355σ',
    };
  }

  if (c1IsTime && (eqExact(c2, 'v') || hasToken(c2, 'vel'))) {
    return {
      key: 'v-t',
      domain: 'physics',
      slopeLabelTh: 'ความเร่ง (Acceleration, a)',
      slopeLabelEn: 'Acceleration (a)',
      slopeUnit: 'm/s²',
      interceptLabelTh: 'ความเร็วต้น (Initial Velocity, v₀)',
      interceptLabelEn: 'Initial Velocity (v₀)',
      interceptUnit: 'm/s',
      areaLabelTh: 'การกระจัด (Displacement, Δx)',
      areaLabelEn: 'Displacement (Δx)',
      areaUnit: 'm',
      formula: 'Δx = ∫ v(t) dt,  a = dv/dt',
    };
  }
  if (c1IsTime && (eqExact(c2, 'x') || eqExact(c2, 's') || hasToken(c2, 'pos') || hasToken(c2, 'dist'))) {
    return {
      key: 'x-t',
      domain: 'physics',
      slopeLabelTh: 'ความเร็ว (Velocity, v)',
      slopeLabelEn: 'Velocity (v)',
      slopeUnit: 'm/s',
      interceptLabelTh: 'ตำแหน่งเริ่มต้น (Initial Position, x₀)',
      interceptLabelEn: 'Initial Position (x₀)',
      interceptUnit: 'm',
      areaLabelTh: 'พื้นที่สะสม ∫x dt (Absement)',
      areaLabelEn: 'Absement (∫x dt)',
      areaUnit: 'm·s',
      formula: 'v = dx/dt',
    };
  }
  if (c1IsTime && hasToken(c2, 'acc')) {
    return {
      key: 'a-t',
      domain: 'physics',
      slopeLabelTh: 'อัตราการเปลี่ยนความเร่ง (Jerk, j)',
      slopeLabelEn: 'Jerk (j = da/dt)',
      slopeUnit: 'm/s³',
      interceptLabelTh: 'ความเร่งเริ่มต้น (a₀)',
      interceptLabelEn: 'Initial Acceleration (a₀)',
      interceptUnit: 'm/s²',
      areaLabelTh: 'การเปลี่ยนความเร็ว (Δv)',
      areaLabelEn: 'Change in Velocity (Δv)',
      areaUnit: 'm/s',
      formula: 'Δv = ∫ a(t) dt',
    };
  }
  if ((eqExact(c1, 'x') || hasToken(c1, 'dl') || hasToken(c1, 'dx') || hasToken(c1, 'stretch')) &&
      (eqExact(c2, 'f') || hasToken(c2, 'force'))) {
    return {
      key: 'F-x',
      domain: 'physics',
      slopeLabelTh: 'ค่าคงที่สปริง (Spring Constant, k)',
      slopeLabelEn: 'Spring Constant (k)',
      slopeUnit: 'N/m',
      interceptLabelTh: 'แรงออฟเซต/แรงเสียดทานตั้งต้น',
      interceptLabelEn: 'Force Offset',
      interceptUnit: 'N',
      areaLabelTh: 'งาน / พลังงานศักย์ยืดหยุ่น (Work, W)',
      areaLabelEn: 'Work / Elastic Energy (W)',
      areaUnit: 'J',
      formula: 'W = ∫ F(x) dx,  F = kx',
    };
  }
  if ((eqExact(c1, 'v') || hasToken(c1, 'vol')) && (eqExact(c2, 'p') || hasToken(c2, 'press'))) {
    return {
      key: 'P-V',
      domain: 'physics',
      slopeLabelTh: 'อัตราการเปลี่ยนความดันต่อปริมาตร (dP/dV)',
      slopeLabelEn: 'Pressure Gradient (dP/dV)',
      slopeUnit: 'Pa/m³',
      interceptLabelTh: 'ความดันตัดแกน Y',
      interceptLabelEn: 'P-Intercept',
      interceptUnit: 'Pa',
      areaLabelTh: 'งานทางอุณหพลศาสตร์ (Work, W)',
      areaLabelEn: 'Thermodynamic Work (W)',
      areaUnit: 'J',
      formula: 'W = ∫ P(V) dV',
    };
  }
  if (c1IsTime && (eqExact(c2, 'f') || hasToken(c2, 'force'))) {
    return {
      key: 'F-t',
      domain: 'physics',
      slopeLabelTh: 'อัตราการเปลี่ยนแรง (dF/dt)',
      slopeLabelEn: 'Force Rate (dF/dt)',
      slopeUnit: 'N/s',
      interceptLabelTh: 'แรงเริ่มต้น (F₀)',
      interceptLabelEn: 'Initial Force (F₀)',
      interceptUnit: 'N',
      areaLabelTh: 'การดล / โมเมนตัมที่เปลี่ยน (Impulse, J = Δp)',
      areaLabelEn: 'Impulse (J = Δp)',
      areaUnit: 'N·s',
      formula: 'J = Δp = ∫ F(t) dt',
    };
  }
  if ((eqExact(c1, 'v') || hasToken(c1, 'volt')) && (eqExact(c2, 'i') || hasToken(c2, 'curr'))) {
    const rEst = Math.abs(stats.slope_m) > 1e-18 ? 1 / stats.slope_m : NaN;
    return {
      key: 'I-V',
      domain: 'electrical',
      slopeLabelTh: `ความนำไฟฟ้า G (= 1/R)${Number.isFinite(rEst) ? ` → R ≈ ${formatSig(rEst, 5)} Ω` : ''}`,
      slopeLabelEn: `Conductance G = 1/R${Number.isFinite(rEst) ? ` (R ≈ ${formatSig(rEst, 5)} Ω)` : ''}`,
      slopeUnit: 'S (1/Ω)',
      interceptLabelTh: 'กระแสออฟเซต (I₀)',
      interceptLabelEn: 'Current Offset (I₀)',
      interceptUnit: 'A',
      areaLabelTh: 'พื้นที่ ∫ I dV',
      areaLabelEn: 'Integral ∫ I dV',
      areaUnit: 'W',
      formula: 'I = (1/R)V  →  R = 1/slope',
    };
  }
  if ((eqExact(c1, 'i') || hasToken(c1, 'curr')) && (eqExact(c2, 'v') || hasToken(c2, 'volt'))) {
    return {
      key: 'V-I',
      domain: 'electrical',
      slopeLabelTh: 'ความต้านทานไฟฟ้า (Resistance, R)',
      slopeLabelEn: 'Resistance (R)',
      slopeUnit: 'Ω',
      interceptLabelTh: 'แรงดันออฟเซต / แรงเคลื่อนไฟฟ้า',
      interceptLabelEn: 'Voltage Offset',
      interceptUnit: 'V',
      areaLabelTh: 'พื้นที่ ∫ V dI',
      areaLabelEn: 'Integral ∫ V dI',
      areaUnit: 'W',
      formula: 'V = IR  →  R = slope',
    };
  }
  if (c1IsTime && (eqExact(c2, 'i') || eqExact(c2, 'i_a') || eqExact(c2, 'i_l') || eqExact(c2, 'il') || hasToken(c2, 'curr'))) {
    return {
      key: 'I-t',
      domain: 'electrical',
      slopeLabelTh: 'อัตราการเปลี่ยนกระแส (dI/dt)',
      slopeLabelEn: 'Current Slew Rate (dI/dt)',
      slopeUnit: 'A/s',
      interceptLabelTh: 'กระแสเริ่มต้น (I₀)',
      interceptLabelEn: 'Initial Current (I₀)',
      interceptUnit: 'A',
      areaLabelTh: 'ประจุไฟฟ้าสะสม (Total Charge, q)',
      areaLabelEn: 'Total Charge (q)',
      areaUnit: 'C',
      formula: 'q = ∫ I(t) dt',
    };
  }
  if (c1IsTime && (eqExact(c2, 'p') || hasToken(c2, 'power'))) {
    return {
      key: 'P-t',
      domain: 'electrical',
      slopeLabelTh: 'อัตราการเปลี่ยนกำลังไฟฟ้า (dP/dt)',
      slopeLabelEn: 'Power Rate (dP/dt)',
      slopeUnit: 'W/s',
      interceptLabelTh: 'กำลังเริ่มต้น (P₀)',
      interceptLabelEn: 'Initial Power (P₀)',
      interceptUnit: 'W',
      areaLabelTh: 'พลังงานไฟฟ้า (Electrical Energy, E)',
      areaLabelEn: 'Electrical Energy (E)',
      areaUnit: 'J',
      formula: 'E = ∫ P(t) dt',
    };
  }
  if (c1IsTime && (hasToken(c2, 'emf') || hasToken(c2, 'volt') || eqExact(c2, 'v') || hasToken(c2, 'vc') || hasToken(c2, 'v_c') || hasToken(c2, 'vr') || hasToken(c2, 'vl'))) {
    return {
      key: 'V-t',
      domain: 'electrical',
      slopeLabelTh: 'อัตราการเปลี่ยนแรงดัน (dV/dt)',
      slopeLabelEn: 'Voltage Slew Rate (dV/dt)',
      slopeUnit: 'V/s',
      interceptLabelTh: 'แรงดันเริ่มต้น (V₀)',
      interceptLabelEn: 'Initial Voltage (V₀)',
      interceptUnit: 'V',
      areaLabelTh: 'ฟลักซ์แม่เหล็ก / อินทิกรัลแรงดัน-เวลา (∫ V dt)',
      areaLabelEn: 'Volt-Second / Flux (∫ V dt)',
      areaUnit: 'V·s (Wb)',
      formula: 'ΔΦ = ∫ emf(t) dt',
    };
  }
  if ((eqExact(c1, 'f') || hasToken(c1, 'freq')) && (hasToken(c2, 'v0') || hasToken(c2, 'stop') || hasToken(c2, 'pot'))) {
    const eCharge = 1.602176634e-19;
    const hEst = stats.slope_m * eCharge;
    return {
      key: 'V0-f',
      domain: 'physics',
      slopeLabelTh: `h/e → ค่าคงที่พลังค์ h ≈ ${hEst.toExponential(3)} J·s`,
      slopeLabelEn: `h/e (est. h ≈ ${hEst.toExponential(3)} J·s)`,
      slopeUnit: 'V·s',
      interceptLabelTh: '-φ/e (ฟังก์ชันงาน / Work function)',
      interceptLabelEn: '-φ/e (Work function)',
      interceptUnit: 'V',
      areaLabelTh: 'พื้นที่ใต้กราฟ ∫ V₀ df',
      areaLabelEn: 'Area ∫ V₀ df',
      areaUnit: 'V·Hz',
      formula: 'V₀ = (h/e)f - φ/e',
    };
  }
  if ((eqExact(c1, 'l') || hasToken(c1, 'len')) && (hasToken(c2, 't^2') || hasToken(c2, 't2'))) {
    const gEst = Math.abs(stats.slope_m) > 1e-18 ? (4 * Math.PI * Math.PI) / stats.slope_m : NaN;
    return {
      key: 'T2-L',
      domain: 'physics',
      slopeLabelTh: `4π²/g${Number.isFinite(gEst) ? ` → g ≈ ${formatSig(gEst, 5)} m/s²` : ''}`,
      slopeLabelEn: `4π²/g${Number.isFinite(gEst) ? ` (est. g ≈ ${formatSig(gEst, 5)} m/s²)` : ''}`,
      slopeUnit: 's²/m',
      interceptLabelTh: 'ค่าคลาดเคลื่อนจุดตัดแกน',
      interceptLabelEn: 'T²-Intercept',
      interceptUnit: 's²',
      areaLabelTh: 'พื้นที่ใต้กราฟ ∫ T² dL',
      areaLabelEn: 'Area ∫ T² dL',
      areaUnit: 's²·m',
      formula: 'T² = (4π²/g)L',
    };
  }

  return {
    key: 'generic',
    domain: meta.category,
    slopeLabelTh: 'อัตราการเปลี่ยนแปลงเฉลี่ย (dy/dx)',
    slopeLabelEn: 'Rate of change (dy/dx)',
    slopeUnit: `${meta.ylabel} / ${meta.xlabel}`,
    interceptLabelTh: 'ค่าตัดแกน Y (เมื่อ x = 0)',
    interceptLabelEn: 'Y-Intercept (at x = 0)',
    interceptUnit: meta.ylabel,
    areaLabelTh: 'พื้นที่ใต้กราฟสะสม (∫ y dx)',
    areaLabelEn: 'Area Under Curve (∫ y dx)',
    areaUnit: `(${meta.ylabel})·(${meta.xlabel})`,
    formula: `∫ y dx ≈ ${formatSig(totalIntegral, 6)}`,
  };
}

/* =========================================================================
 * CSV / TSV / Space Parser (Matches C++ load_csv behavior)
 * ========================================================================= */
function parseStrictNumber(tok) {
  const s = trimWs(tok);
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function parseLabText(rawText) {
  const lines = String(rawText ?? '').split(/\r?\n/);
  const x = [];
  const y = [];
  const y2 = [];
  let hasY2 = false;
  let headerChecked = false;
  let meta = detectPlotMeta('x', 'y', '');
  let skippedLines = 0;
  const simMeta = parseSimulationCommentMeta(rawText);

  for (const rawLine of lines) {
    const p = trimWs(rawLine);
    if (!p || p.startsWith('#') || p.startsWith(';')) continue;

    let parts;
    if (p.includes(',')) {
      parts = p.split(',').map(trimWs);
    } else if (p.includes('\t')) {
      parts = p.split('\t').map(trimWs);
    } else {
      parts = p.split(/\s+/).map(trimWs);
    }

    const v1 = parts.length >= 1 ? parseStrictNumber(parts[0]) : NaN;
    const v2 = parts.length >= 2 ? parseStrictNumber(parts[1]) : NaN;
    const v3 = parts.length >= 3 ? parseStrictNumber(parts[2]) : NaN;

    const valid2 = Number.isFinite(v1) && Number.isFinite(v2);
    const valid3 = valid2 && parts.length >= 3 && parts[2] !== '' && Number.isFinite(v3);

    if (valid3) {
      if (!headerChecked) {
        meta = detectPlotMeta('x', 'y', 'y2');
        headerChecked = true;
      }
      x.push(v1);
      y.push(v2);
      y2.push(v3);
      hasY2 = true;
    } else if (valid2) {
      if (!headerChecked) {
        meta = detectPlotMeta('x', 'y', '');
        headerChecked = true;
      }
      x.push(v1);
      y.push(v2);
      y2.push(0);
    } else if (!headerChecked && parts.length >= 2) {
      meta = detectPlotMeta(parts[0], parts[1], parts[2] ?? '');
      headerChecked = true;
    } else {
      skippedLines++;
    }
  }

  if (simMeta.isSimulation && (simMeta.model || simMeta.source)) {
    const prefix = [simMeta.source, simMeta.model].filter(Boolean).join(' · ');
    meta = { ...meta, title: `${prefix}: ${meta.title}` };
  }

  return { x, y, y2, hasY2, meta, skippedLines, simMeta };
}

export function rowsToDataset(rows, metaOverride) {
  const x = [];
  const y = [];
  const y2 = [];
  let hasY2 = Boolean(metaOverride?.col3_raw);

  for (const r of rows) {
    const xv = parseStrictNumber(r.x);
    const yv = parseStrictNumber(r.y);
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    const hasY2Cell = r.y2 !== '' && r.y2 !== null && r.y2 !== undefined;
    const y2v = hasY2Cell ? parseStrictNumber(r.y2) : NaN;
    if (hasY2Cell && !Number.isFinite(y2v)) continue;
    x.push(xv);
    y.push(yv);
    if (hasY2Cell) {
      y2.push(y2v);
      hasY2 = true;
    } else {
      y2.push(0);
    }
  }

  const col1 = metaOverride?.col1_raw || 'x';
  const col2 = metaOverride?.col2_raw || 'y';
  const col3 = hasY2 ? (metaOverride?.col3_raw || 'y2') : '';
  const detected = detectPlotMeta(col1, col2, col3);

  const meta = {
    ...detected,
    ...(metaOverride?.customTitle ? { title: metaOverride.customTitle } : {}),
    ...(metaOverride?.customXLabel ? { xlabel: metaOverride.customXLabel } : {}),
    ...(metaOverride?.customYLabel ? { ylabel: metaOverride.customYLabel } : {}),
    ...(metaOverride?.customY2Label ? { y2label: metaOverride.customY2Label } : {}),
  };

  return { x, y, y2, hasY2, meta };
}

/* =========================================================================
 * 3. Descriptive Statistics & Curve Fitting
 * ========================================================================= */
export function analyzeDatasetStats(ds) {
  const n = ds.x.length;
  if (n < 3) return null;

  let min_x = ds.x[0], max_x = ds.x[0];
  let min_y = ds.y[0], max_y = ds.y[0];
  let min_y2 = ds.hasY2 ? ds.y2[0] : 0;
  let max_y2 = ds.hasY2 ? ds.y2[0] : 0;
  let sum_x = 0, sum_y = 0, sum_y2 = 0;

  for (let i = 0; i < n; i++) {
    min_x = Math.min(min_x, ds.x[i]);
    max_x = Math.max(max_x, ds.x[i]);
    min_y = Math.min(min_y, ds.y[i]);
    max_y = Math.max(max_y, ds.y[i]);
    sum_x += ds.x[i];
    sum_y += ds.y[i];
    if (ds.hasY2) {
      min_y2 = Math.min(min_y2, ds.y2[i]);
      max_y2 = Math.max(max_y2, ds.y2[i]);
      sum_y2 += ds.y2[i];
    }
  }

  const mean_x = sum_x / n;
  const mean_y = sum_y / n;
  const mean_y2 = ds.hasY2 ? sum_y2 / n : 0;

  let s_xx = 0, s_yy = 0, s_xy = 0, s_y2y2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = ds.x[i] - mean_x;
    const dy = ds.y[i] - mean_y;
    s_xx += dx * dx;
    s_yy += dy * dy;
    s_xy += dx * dy;
    if (ds.hasY2) {
      const dy2 = ds.y2[i] - mean_y2;
      s_y2y2 += dy2 * dy2;
    }
  }

  if (Math.abs(s_xx) < 1e-18) return null;

  const sd_x = Math.sqrt(s_xx / (n - 1));
  const sd_y = Math.sqrt(s_yy / (n - 1));
  const se_x = sd_x / Math.sqrt(n);
  const se_y = sd_y / Math.sqrt(n);
  const sd_y2 = ds.hasY2 ? Math.sqrt(s_y2y2 / (n - 1)) : 0;
  const se_y2 = ds.hasY2 ? sd_y2 / Math.sqrt(n) : 0;

  const slope_m = s_xy / s_xx;
  const intercept_c = mean_y - slope_m * mean_x;

  let ss_res = 0;
  for (let i = 0; i < n; i++) {
    const res = ds.y[i] - (slope_m * ds.x[i] + intercept_c);
    ss_res += res * res;
  }

  const residual_sd = Math.sqrt(ss_res / (n - 2));
  const err_m = residual_sd / Math.sqrt(s_xx);
  const err_c = residual_sd * Math.sqrt((1 / n) + (mean_x * mean_x) / s_xx);
  const r_squared = s_yy > 1e-18 ? 1 - ss_res / s_yy : 1;

  return {
    n,
    mean_x, sd_x, se_x, min_x, max_x,
    mean_y, sd_y, se_y, min_y, max_y,
    mean_y2, sd_y2, se_y2, min_y2, max_y2,
    slope_m, intercept_c, err_m, err_c, r_squared, residual_sd,
  };
}

function solve3x3(mat) {
  const m = mat.map((row) => [...row]);
  for (let col = 0; col < 3; col++) {
    let piv = col;
    let maxVal = Math.abs(m[col][col]);
    for (let row = col + 1; row < 3; row++) {
      const v = Math.abs(m[row][col]);
      if (v > maxVal) {
        maxVal = v;
        piv = row;
      }
    }
    if (maxVal < 1e-18) return null;
    if (piv !== col) {
      const tmp = m[col];
      m[col] = m[piv];
      m[piv] = tmp;
    }
    for (let row = col + 1; row < 3; row++) {
      const factor = m[row][col] / m[col][col];
      for (let k = col; k < 4; k++) m[row][k] -= factor * m[col][k];
    }
  }
  const sol = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let sum = m[i][3];
    for (let j = i + 1; j < 3; j++) sum -= m[i][j] * sol[j];
    sol[i] = sum / m[i][i];
  }
  return sol;
}

export function fitQuadratic(ds, meanY) {
  const q = { valid: false, a: 0, b: 0, c: 0, r_squared: 0, residual_sd: 0 };
  const n = ds.x.length;
  if (n < 4) return q;

  let s1 = 0, s2 = 0, s3 = 0, s4 = 0;
  let sy = 0, sxy = 0, sx2y = 0, ss_tot = 0;

  for (let i = 0; i < n; i++) {
    const x = ds.x[i];
    const y = ds.y[i];
    const x2 = x * x;
    const dy = y - meanY;
    s1 += x; s2 += x2; s3 += x2 * x; s4 += x2 * x2;
    sy += y; sxy += x * y; sx2y += x2 * y;
    ss_tot += dy * dy;
  }

  const abc = solve3x3([
    [s4, s3, s2, sx2y],
    [s3, s2, s1, sxy],
    [s2, s1, n, sy],
  ]);
  if (!abc) return q;

  const [a, b, c] = abc;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return q;

  let ss_res = 0;
  for (let i = 0; i < n; i++) {
    const x = ds.x[i];
    const err = ds.y[i] - (a * x * x + b * x + c);
    ss_res += err * err;
  }

  q.valid = true;
  q.a = a;
  q.b = b;
  q.c = c;
  q.residual_sd = Math.sqrt(ss_res / (n - 3));
  q.r_squared = ss_tot > 1e-18 ? 1 - ss_res / ss_tot : 1;
  return q;
}

function evalExpWithOffset(ds, C) {
  let posCnt = 0, negCnt = 0;
  const n = ds.x.length;
  for (let i = 0; i < n; i++) {
    const d = ds.y[i] - C;
    if (d > 1e-12) posCnt++;
    else if (d < -1e-12) negCnt++;
  }
  let sign = 0;
  if (posCnt >= negCnt && posCnt >= 3) sign = 1;
  else if (negCnt > posCnt && negCnt >= 3) sign = -1;
  else return null;

  let sx = 0, sly = 0, sxx = 0, sxly = 0, meanY = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const diff = sign * (ds.y[i] - C);
    if (diff > 1e-12 && Number.isFinite(ds.x[i]) && Number.isFinite(diff)) {
      const ly = Math.log(diff);
      sx += ds.x[i];
      sly += ly;
      sxx += ds.x[i] * ds.x[i];
      sxly += ds.x[i] * ly;
      meanY += ds.y[i];
      m++;
    }
  }
  if (m < 3) return null;

  const denom = m * sxx - sx * sx;
  if (Math.abs(denom) < 1e-18) return null;

  const b = (m * sxly - sx * sly) / denom;
  const lnA = (sly - b * sx) / m;
  const A = sign * Math.exp(lnA);
  if (!Number.isFinite(A) || !Number.isFinite(b)) return null;

  meanY /= m;
  const meanLy = sly / m;

  let ssTotLog = 0, ssResLog = 0, ssTotY = 0, ssResY = 0;
  for (let i = 0; i < n; i++) {
    const diff = sign * (ds.y[i] - C);
    if (diff > 1e-12 && Number.isFinite(ds.x[i]) && Number.isFinite(diff)) {
      const ly = Math.log(diff);
      const predLy = lnA + b * ds.x[i];
      const predY = A * Math.exp(b * ds.x[i]) + C;
      if (!Number.isFinite(predY)) return null;
      const errY = ds.y[i] - predY;
      const dyM = ds.y[i] - meanY;
      ssTotLog += (ly - meanLy) * (ly - meanLy);
      ssResLog += (ly - predLy) * (ly - predLy);
      ssTotY += dyM * dyM;
      ssResY += errY * errY;
    }
  }

  return {
    A, b, C,
    used_points: m,
    r_squared_log: ssTotLog > 1e-18 ? 1 - ssResLog / ssTotLog : 1,
    r_squared_y: ssTotY > 1e-18 ? 1 - ssResY / ssTotY : 1,
    residual_sd_y: m > 3 ? Math.sqrt(ssResY / (m - 3)) : 0,
  };
}

export function fitExponential(ds) {
  const best = {
    valid: false, A: 0, b: 0, C: 0,
    r_squared_log: 0, r_squared_y: -1e9, residual_sd_y: 0, used_points: 0,
  };
  if (ds.x.length < 3) return best;

  let minY = ds.y[0], maxY = ds.y[0];
  for (let i = 1; i < ds.y.length; i++) {
    if (ds.y[i] < minY) minY = ds.y[i];
    if (ds.y[i] > maxY) maxY = ds.y[i];
  }
  const span = maxY - minY > 1e-12 ? maxY - minY : 1;

  const candidates = [0];
  for (let k = 0; k <= 200; k++) {
    candidates.push((minY - 0.5 * span) + (k / 200) * (2 * span));
  }

  let bestC = 0;
  for (const cTry of candidates) {
    const res = evalExpWithOffset(ds, cTry);
    if (res && (!best.valid || res.r_squared_y > best.r_squared_y)) {
      best.valid = true;
      Object.assign(best, res);
      bestC = cTry;
    }
  }

  if (best.valid) {
    let step = span / 100;
    for (let iter = 0; iter < 6; iter++) {
      for (let j = -10; j <= 10; j++) {
        const cTry = bestC + j * step;
        const res = evalExpWithOffset(ds, cTry);
        if (res && res.r_squared_y > best.r_squared_y) {
          Object.assign(best, res);
        }
      }
      bestC = best.C;
      step *= 0.2;
    }
  }
  return best;
}

/* =========================================================================
 * Gaussian Fit: y(x) = y0 + A * exp(-0.5 * ((x - x0) / sigma)^2)
 * ========================================================================= */
function evalGaussianSSE(ds, y0, A, x0, sigma) {
  if (!(sigma > 1e-12) || !Number.isFinite(sigma)) return 1e300;
  const inv2s2 = -0.5 / (sigma * sigma);
  let sse = 0;
  for (let i = 0; i < ds.x.length; i++) {
    const dx = ds.x[i] - x0;
    const pred = y0 + A * Math.exp(inv2s2 * dx * dx);
    if (!Number.isFinite(pred)) return 1e300;
    const err = ds.y[i] - pred;
    sse += err * err;
  }
  return sse;
}

export function fitGaussian(ds, stats) {
  const best = {
    valid: false,
    y0: 0,
    A: 0,
    x0: 0,
    sigma: 0,
    fwhm: NaN,
    r_squared: -1e9,
    residual_sd: 0,
  };
  const n = ds.x.length;
  if (n < 5) return best;

  const pairs = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i] })).sort((a, b) => a.x - b.x);
  const xSpan = pairs[n - 1].x - pairs[0].x;
  if (!(xSpan > 1e-12)) return best;

  let minY = pairs[0].y;
  let maxY = pairs[0].y;
  let peakX = pairs[0].x;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    if (pairs[i].y < minY) minY = pairs[i].y;
    if (pairs[i].y > maxY) {
      maxY = pairs[i].y;
      peakX = pairs[i].x;
    }
    const dy = pairs[i].y - stats.mean_y;
    ssTot += dy * dy;
  }
  if (ssTot <= 1e-18) return best;

  const ampInit = maxY - minY;
  if (!(ampInit > 1e-12)) return best;

  const laser = computeLaserMetrics(ds);
  const sigmaInit = Number.isFinite(laser.fwhm) && laser.fwhm > 1e-9
    ? laser.fwhm / 2.354820045
    : Math.max(xSpan * 0.15, (pairs[1].x - pairs[0].x) * 2);

  const isLaser = ds?.meta?.category === 'laser' || laser.isLaser;
  const y0Candidates = isLaser
    ? [0, Math.max(0, minY), minY]
    : [minY, 0, stats.min_y];

  let curY0 = minY;
  let curA = ampInit;
  let curX0 = peakX;
  let curSigma = sigmaInit;
  let bestSse = 1e300;

  for (const y0Try of y0Candidates) {
    const baseY0 = isLaser ? Math.max(0, y0Try) : y0Try;
    const baseA = Math.max(1e-9, maxY - baseY0);
    const sse = evalGaussianSSE(ds, baseY0, baseA, peakX, sigmaInit);
    if (sse < bestSse) {
      bestSse = sse;
      curY0 = baseY0;
      curA = baseA;
      curX0 = peakX;
      curSigma = sigmaInit;
    }
  }

  let stepX = xSpan * 0.08;
  let stepS = Math.max(sigmaInit * 0.25, xSpan * 0.02);
  let stepA = Math.max(ampInit * 0.08, 1e-6);
  let stepY0 = Math.max(ampInit * 0.05, 1e-6);

  for (let iter = 0; iter < 8; iter++) {
    let improved = false;

    for (const d of [-1, 1]) {
      const xTry = curX0 + d * stepX;
      const sse = evalGaussianSSE(ds, curY0, curA, xTry, curSigma);
      if (sse < bestSse) { bestSse = sse; curX0 = xTry; improved = true; }
    }
    for (const d of [-1, 1]) {
      const sTry = curSigma + d * stepS;
      if (sTry > 1e-9) {
        const sse = evalGaussianSSE(ds, curY0, curA, curX0, sTry);
        if (sse < bestSse) { bestSse = sse; curSigma = sTry; improved = true; }
      }
    }
    for (const d of [-1, 1]) {
      const aTry = curA + d * stepA;
      if (aTry > 1e-9) {
        const sse = evalGaussianSSE(ds, curY0, aTry, curX0, curSigma);
        if (sse < bestSse) { bestSse = sse; curA = aTry; improved = true; }
      }
    }
    for (const d of [-1, 1]) {
      const y0Try = curY0 + d * stepY0;
      if (isLaser && y0Try < 0) continue;
      const sse = evalGaussianSSE(ds, y0Try, curA, curX0, curSigma);
      if (sse < bestSse) { bestSse = sse; curY0 = y0Try; improved = true; }
    }

    if (!improved) {
      stepX *= 0.45;
      stepS *= 0.45;
      stepA *= 0.45;
      stepY0 *= 0.45;
    }
  }

  if (bestSse < ssTot && Number.isFinite(curSigma) && curSigma > 1e-9) {
    best.valid = true;
    best.y0 = curY0;
    best.A = curA;
    best.x0 = curX0;
    best.sigma = curSigma;
    best.fwhm = 2.354820045 * curSigma;
    best.r_squared = 1 - bestSse / ssTot;
    best.residual_sd = n > 4 ? Math.sqrt(bestSse / (n - 4)) : 0;
  }
  return best;
}

function evalSineSSE(ds, C, omega) {
  let s_ss = 0, s_cc = 0, s_sy = 0, s_cy = 0;
  const n = ds.x.length;
  for (let i = 0; i < n; i++) {
    const wt = omega * ds.x[i];
    const s = Math.sin(wt);
    const c = Math.cos(wt);
    const yc = ds.y[i] - C;
    s_ss += s * s;
    s_cc += c * c;
    s_sy += s * yc;
    s_cy += c * yc;
  }
  if (s_ss < 1e-18 || s_cc < 1e-18) return { sse: 1e300, A: 0, phase: 0 };

  const aCoef = s_sy / s_ss;
  const bCoef = s_cy / s_cc;
  const amp = Math.hypot(aCoef, bCoef);
  const phase = Math.atan2(bCoef, aCoef);

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const pred = C + amp * Math.sin(omega * ds.x[i] + phase);
    const err = ds.y[i] - pred;
    sse += err * err;
  }
  return { sse, A: amp, phase };
}

export function fitSinusoidal(ds, meanY, minY, maxY) {
  const best = {
    valid: false, A: 0, omega: 0, freq_hz: 0,
    phase_rad: 0, phase_deg: 0, offset_c: 0, r_squared: -1e9, residual_sd: 0,
  };
  const n = ds.x.length;
  if (n < 12) return best;

  const tSpan = ds.x[n - 1] - ds.x[0];
  if (tSpan <= 1e-12) return best;

  let dtAvg = 0, dtCnt = 0, ssTot = 0;
  for (let i = 1; i < n; i++) {
    const dx = ds.x[i] - ds.x[i - 1];
    if (dx > 1e-15) {
      dtAvg += dx;
      dtCnt++;
    }
    const dy = ds.y[i] - meanY;
    ssTot += dy * dy;
  }
  const dy0 = ds.y[0] - meanY;
  ssTot += dy0 * dy0;
  if (ssTot <= 1e-18 || dtCnt === 0) return best;
  dtAvg /= dtCnt;

  const fMin = 0.25 / tSpan;
  let fMax = 0.40 / dtAvg;
  if (fMax <= fMin) fMax = fMin * 10;

  const bestC = 0.5 * (minY + maxY);
  let bestF = 1, bestA = 0, bestP = 0, bestSse = 1e300;

  for (let k = 0; k <= 400; k++) {
    const fTry = fMin + (k / 400) * (fMax - fMin);
    const wTry = 2 * Math.PI * fTry;
    const { sse, A, phase } = evalSineSSE(ds, bestC, wTry);
    if (Number.isFinite(sse) && sse < bestSse) {
      bestSse = sse; bestF = fTry; bestA = A; bestP = phase;
    }
  }

  let df = (fMax - fMin) / 200;
  for (let iter = 0; iter < 5; iter++) {
    for (let j = -20; j <= 20; j++) {
      const fTry = bestF + j * df;
      if (fTry <= 1e-9) continue;
      const wTry = 2 * Math.PI * fTry;
      const { sse, A, phase } = evalSineSSE(ds, bestC, wTry);
      if (Number.isFinite(sse) && sse < bestSse) {
        bestSse = sse; bestF = fTry; bestA = A; bestP = phase;
      }
    }
    df *= 0.15;
  }

  if (bestA > 1e-12 && bestSse < ssTot) {
    while (bestP > Math.PI) bestP -= 2 * Math.PI;
    while (bestP < -Math.PI) bestP += 2 * Math.PI;

    best.valid = true;
    best.A = bestA;
    best.freq_hz = bestF;
    best.omega = 2 * Math.PI * bestF;
    best.phase_rad = bestP;
    best.phase_deg = bestP * (180 / Math.PI);
    best.offset_c = bestC;
    best.r_squared = 1 - bestSse / ssTot;
    best.residual_sd = n > 4 ? Math.sqrt(bestSse / (n - 4)) : 0;
  }
  return best;
}

export function evalModel(model, x, stats, quad, expf, sinef, gaussf = null) {
  switch (model) {
    case FitModelType.QUADRATIC:
      return quad.a * x * x + quad.b * x + quad.c;
    case FitModelType.EXPONENTIAL: {
      const v = expf.A * Math.exp(expf.b * x) + expf.C;
      return Number.isFinite(v) ? v : NaN;
    }
    case FitModelType.GAUSSIAN: {
      if (!gaussf?.valid) return NaN;
      const dx = x - gaussf.x0;
      const v = gaussf.y0 + gaussf.A * Math.exp(-0.5 * (dx / gaussf.sigma) ** 2);
      return Number.isFinite(v) ? v : NaN;
    }
    case FitModelType.SINUSOIDAL: {
      const v = sinef.offset_c + sinef.A * Math.sin(sinef.omega * x + sinef.phase_rad);
      return Number.isFinite(v) ? v : NaN;
    }
    case FitModelType.LINEAR:
    case FitModelType.NONE:
    default:
      return stats.slope_m * x + stats.intercept_c;
  }
}

export function selectBestModel(stats, quad, expf, sinef, gaussf = null) {
  let best = FitModelType.LINEAR;
  let bestR2 = stats.r_squared;

  if (quad.valid && quad.r_squared > bestR2 + 0.002) {
    best = FitModelType.QUADRATIC;
    bestR2 = quad.r_squared;
  }
  if (expf.valid && Number.isFinite(expf.r_squared_y) && expf.r_squared_y > -1e8 &&
      expf.r_squared_y > bestR2 + 0.002) {
    best = FitModelType.EXPONENTIAL;
    bestR2 = expf.r_squared_y;
  }
  if (gaussf?.valid && Number.isFinite(gaussf.r_squared) && gaussf.r_squared > -1e8 &&
      gaussf.r_squared > bestR2 + 0.005) {
    best = FitModelType.GAUSSIAN;
    bestR2 = gaussf.r_squared;
  }
  if (sinef.valid && Number.isFinite(sinef.r_squared) && sinef.r_squared > -1e8) {
    const gaussDominates = gaussf?.valid && gaussf.r_squared >= 0.90 &&
      gaussf.r_squared >= sinef.r_squared - 0.04;
    if (!gaussDominates && sinef.r_squared > bestR2 + 0.02) {
      best = FitModelType.SINUSOIDAL;
      bestR2 = sinef.r_squared;
    }
  }
  return best;
}

/* =========================================================================
 * 4. Comprehensive AC / DC / Electrical & Electromagnetism Metrics
 * ========================================================================= */
function estimateFrequencyHz(t, sig, meanVal) {
  const n = t.length;
  if (n < 6 || sig.length !== n) return 0;

  let crossCnt = 0;
  let firstT = 0, lastT = 0;
  let prevSign = 0;

  for (let i = 0; i < n; i++) {
    const d = sig[i] - meanVal;
    const curSign = d > 0 ? 1 : (d < 0 ? -1 : 0);
    if (curSign !== 0) {
      if (prevSign !== 0 && curSign !== prevSign) {
        let frac = 0.5;
        const denom = i > 0 ? Math.abs(sig[i] - sig[i - 1]) : 0;
        if (denom > 1e-18 && i > 0) {
          frac = Math.min(1, Math.max(0, Math.abs(sig[i - 1] - meanVal) / denom));
        }
        const tCross = i > 0 ? t[i - 1] + frac * (t[i] - t[i - 1]) : t[i];
        if (crossCnt === 0) firstT = tCross;
        lastT = tCross;
        crossCnt++;
      }
      prevSign = curSign;
    }
  }

  if (crossCnt >= 2 && lastT - firstT > 1e-12) {
    return (0.5 * (crossCnt - 1)) / (lastT - firstT);
  }
  return 0;
}

export function computeElectricalMetrics(ds, stats, sinef) {
  const n = ds.x.length;
  const em = {
    valid: false,
    has_y2: ds.hasY2,
    v_peak_pos: 0, v_peak_neg: 0, v_peak: 0, v_pp: 0,
    v_rms: 0, v_dc: 0, v_ac_rms: 0, v_crest: 0, v_form: 0,
    i_peak_pos: 0, i_peak_neg: 0, i_peak: 0, i_pp: 0,
    i_rms: 0, i_dc: 0, i_ac_rms: 0, i_crest: 0, i_form: 0,
    freq_est_hz: 0, period_est_s: 0,
    p_avg_w: 0, p_app_va: 0, p_react_var: 0,
    power_factor: 0, phase_diff_deg: 0,
    z_mag_ohm: 0, r_eff_ohm: 0, x_eff_ohm: 0,
    energy_j: 0, charge_c: 0,
    col2_is_current: false,
    col3_is_current: false,
  };
  if (n < 2) return em;

  em.valid = true;
  const c2 = toLowerStr(ds.meta.col2_raw);
  const c3 = toLowerStr(ds.meta.col3_raw);
  em.col2_is_current = eqExact(c2, 'i') || eqExact(c2, 'i_a') || eqExact(c2, 'i_l') || eqExact(c2, 'il') || hasToken(c2, 'curr');
  em.col3_is_current = eqExact(c3, 'i') || eqExact(c3, 'i_a') || eqExact(c3, 'i_l') || eqExact(c3, 'il') || hasToken(c3, 'curr');

  em.v_peak_pos = em.v_peak_neg = ds.y[0];
  if (ds.hasY2) em.i_peak_pos = em.i_peak_neg = ds.y2[0];

  let sumY2Sq = 0, sumI2Sq = 0, sumVI = 0, sumAbsY = 0, sumAbsI = 0;
  for (let i = 0; i < n; i++) {
    em.v_peak_pos = Math.max(em.v_peak_pos, ds.y[i]);
    em.v_peak_neg = Math.min(em.v_peak_neg, ds.y[i]);
    sumY2Sq += ds.y[i] * ds.y[i];
    sumAbsY += Math.abs(ds.y[i]);

    if (ds.hasY2) {
      em.i_peak_pos = Math.max(em.i_peak_pos, ds.y2[i]);
      em.i_peak_neg = Math.min(em.i_peak_neg, ds.y2[i]);
      sumI2Sq += ds.y2[i] * ds.y2[i];
      sumAbsI += Math.abs(ds.y2[i]);
      sumVI += ds.y[i] * ds.y2[i];
    }

    if (i > 0) {
      const dx = ds.x[i] - ds.x[i - 1];
      if (dx > 0) {
        em.energy_j += 0.5 * (ds.y[i] + ds.y[i - 1]) * dx;
        if (ds.hasY2) em.charge_c += 0.5 * (ds.y2[i] + ds.y2[i - 1]) * dx;
      }
    }
  }

  em.v_dc = stats.mean_y;
  em.v_peak = Math.max(Math.abs(em.v_peak_pos), Math.abs(em.v_peak_neg));
  em.v_pp = em.v_peak_pos - em.v_peak_neg;
  em.v_rms = Math.sqrt(sumY2Sq / n);
  const acVar = em.v_rms * em.v_rms - em.v_dc * em.v_dc;
  em.v_ac_rms = acVar > 0 ? Math.sqrt(acVar) : 0;
  em.v_crest = em.v_rms > 1e-18 ? em.v_peak / em.v_rms : 0;
  em.v_form = sumAbsY > 1e-18 ? em.v_rms / (sumAbsY / n) : 0;

  em.freq_est_hz = (sinef.valid && sinef.freq_hz > 0)
    ? sinef.freq_hz
    : estimateFrequencyHz(ds.x, ds.y, em.v_dc);
  em.period_est_s = em.freq_est_hz > 1e-12 ? 1 / em.freq_est_hz : 0;

  if (ds.hasY2) {
    em.i_dc = stats.mean_y2;
    em.i_peak = Math.max(Math.abs(em.i_peak_pos), Math.abs(em.i_peak_neg));
    em.i_pp = em.i_peak_pos - em.i_peak_neg;
    em.i_rms = Math.sqrt(sumI2Sq / n);
    const acVarI = em.i_rms * em.i_rms - em.i_dc * em.i_dc;
    em.i_ac_rms = acVarI > 0 ? Math.sqrt(acVarI) : 0;
    em.i_crest = em.i_rms > 1e-18 ? em.i_peak / em.i_rms : 0;
    em.i_form = sumAbsI > 1e-18 ? em.i_rms / (sumAbsI / n) : 0;

    em.p_avg_w = sumVI / n;
    em.p_app_va = em.v_rms * em.i_rms;
    if (em.p_app_va > 1e-18) {
      const pf = Math.min(1, Math.max(-1, em.p_avg_w / em.p_app_va));
      em.power_factor = pf;
      em.phase_diff_deg = Math.acos(Math.abs(pf)) * (180 / Math.PI);
      const qSq = em.p_app_va * em.p_app_va - em.p_avg_w * em.p_avg_w;
      em.p_react_var = qSq > 0 ? Math.sqrt(qSq) : 0;
    }

    if (!em.col2_is_current && em.col3_is_current && em.i_rms > 1e-18) {
      em.z_mag_ohm = em.v_rms / em.i_rms;
      em.r_eff_ohm = em.z_mag_ohm * em.power_factor;
      const xSq = em.z_mag_ohm * em.z_mag_ohm - em.r_eff_ohm * em.r_eff_ohm;
      em.x_eff_ohm = xSq > 0 ? Math.sqrt(xSq) : 0;
    } else if (em.col2_is_current && !em.col3_is_current && em.v_rms > 1e-18) {
      em.z_mag_ohm = em.i_rms / em.v_rms;
    }
  }
  return em;
}

/* =========================================================================
 * 5. Calculus Table & Bounded Numerical Integration [a, b]
 * ========================================================================= */
export function computeCalculusTable(ds, stats, quad, expf, sinef, activeModel, gaussf = null) {
  const n = ds.x.length;
  const rows = [];
  let integral = 0;
  let integralY2 = 0;

  for (let i = 0; i < n; i++) {
    const yLin = stats.slope_m * ds.x[i] + stats.intercept_c;
    const yBestRaw = evalModel(activeModel, ds.x[i], stats, quad, expf, sinef, gaussf);
    const yBest = Number.isFinite(yBestRaw) ? yBestRaw : yLin;
    const res = Number.isFinite(yBestRaw) ? ds.y[i] - yBestRaw : 0;

    let dydx = 0;
    if (i === 0) {
      const d = ds.x[1] - ds.x[0];
      dydx = Math.abs(d) > 1e-18 ? (ds.y[1] - ds.y[0]) / d : 0;
    } else if (i === n - 1) {
      const d = ds.x[i] - ds.x[i - 1];
      dydx = Math.abs(d) > 1e-18 ? (ds.y[i] - ds.y[i - 1]) / d : 0;
    } else {
      const d = ds.x[i + 1] - ds.x[i - 1];
      dydx = Math.abs(d) > 1e-18 ? (ds.y[i + 1] - ds.y[i - 1]) / d : 0;
    }

    if (i > 0) {
      const dx = ds.x[i] - ds.x[i - 1];
      integral += 0.5 * (ds.y[i] + ds.y[i - 1]) * dx;
      if (ds.hasY2) integralY2 += 0.5 * (ds.y2[i] + ds.y2[i - 1]) * dx;
    }

    rows.push({
      i,
      x: ds.x[i],
      y: ds.y[i],
      y2: ds.hasY2 ? ds.y2[i] : null,
      y_linear_fit: yLin,
      y_best_fit: yBest,
      residual_best: res,
      dy_dx: dydx,
      cum_integral_y: integral,
      cum_integral_y2: ds.hasY2 ? integralY2 : null,
      product_y_y2: ds.hasY2 ? ds.y[i] * ds.y2[i] : null,
    });
  }

  return { rows, totalIntegralY: integral, totalIntegralY2: integralY2 };
}

function interpolateSorted(xs, ys, targetX) {
  if (xs.length === 0) return 0;
  if (targetX <= xs[0]) return ys[0];
  if (targetX >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 1; i < xs.length; i++) {
    if (targetX <= xs[i]) {
      const dx = xs[i] - xs[i - 1];
      const frac = Math.abs(dx) > 1e-18 ? (targetX - xs[i - 1]) / dx : 0;
      return ys[i - 1] + frac * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

export function computeBoundedIntegral(ds, a, b, analysis, activeModel) {
  const n = ds.x.length;
  if (n < 2) return { measuredArea: 0, modelArea: 0, absArea: 0, positiveArea: 0, negativeArea: 0, sign: 1, lo: a, hi: b };
  const sign = b >= a ? 1 : -1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  const order = ds.x.map((xv, i) => ({ x: xv, y: ds.y[i] })).sort((p, q) => p.x - q.x);
  const xs = order.map((p) => p.x);
  const ys = order.map((p) => p.y);

  const pts = [{ x: lo, y: interpolateSorted(xs, ys, lo) }];
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] > lo && xs[i] < hi) pts.push({ x: xs[i], y: ys[i] });
  }
  pts.push({ x: hi, y: interpolateSorted(xs, ys, hi) });

  let area = 0, absArea = 0, posArea = 0, negArea = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const y0 = pts[i - 1].y;
    const y1 = pts[i].y;
    area += 0.5 * (y0 + y1) * dx;
    if ((y0 >= 0 && y1 >= 0) || (y0 <= 0 && y1 <= 0)) {
      const seg = 0.5 * (y0 + y1) * dx;
      absArea += Math.abs(seg);
      if (seg >= 0) posArea += seg;
      else negArea += seg;
    } else {
      const t = Math.abs(y0) / (Math.abs(y0) + Math.abs(y1));
      const a0 = 0.5 * y0 * (t * dx);
      const a1 = 0.5 * y1 * ((1 - t) * dx);
      absArea += Math.abs(a0) + Math.abs(a1);
      if (a0 >= 0) posArea += a0; else negArea += a0;
      if (a1 >= 0) posArea += a1; else negArea += a1;
    }
  }

  const steps = 400;
  const h = (hi - lo) / steps;
  let modelArea = 0;
  if (h > 1e-18) {
    for (let k = 0; k <= steps; k++) {
      const xk = lo + k * h;
      const yk = evalModel(activeModel, xk, analysis.stats, analysis.quad, analysis.expf, analysis.sinef, analysis.gaussf);
      const w = k === 0 || k === steps ? 1 : (k % 2 === 0 ? 2 : 4);
      if (Number.isFinite(yk)) modelArea += w * yk;
    }
    modelArea *= h / 3;
  }

  return {
    measuredArea: sign * area,
    modelArea: sign * modelArea,
    absArea,
    positiveArea: sign * posArea,
    negativeArea: sign * negArea,
    sign,
    lo,
    hi,
    polygonPts: pts,
  };
}

export function formatSig(val, digits = 5) {
  if (!Number.isFinite(val)) return 'N/A';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e5 || (abs < 1e-3 && abs > 0)) return val.toExponential(Math.max(1, digits - 1));
  return Number(val.toPrecision(digits)).toString();
}

export function formatFixed(val, digits = 4) {
  if (!Number.isFinite(val)) return 'N/A';
  return val.toFixed(digits);
}

export function formatModelEquation(model, stats, quad, expf, sinef, gaussf = null) {
  switch (model) {
    case FitModelType.QUADRATIC:
      if (!quad.valid) return 'N/A';
      return `y = ${formatSig(quad.a, 4)}x² ${quad.b >= 0 ? '+' : '−'} ${formatSig(Math.abs(quad.b), 4)}x ${quad.c >= 0 ? '+' : '−'} ${formatSig(Math.abs(quad.c), 4)}`;
    case FitModelType.EXPONENTIAL:
      if (!expf.valid) return 'N/A';
      return `y = ${formatSig(expf.A, 4)}·e^(${formatSig(expf.b, 4)}x) ${expf.C >= 0 ? '+' : '−'} ${formatSig(Math.abs(expf.C), 4)}`;
    case FitModelType.GAUSSIAN:
      if (!gaussf?.valid) return 'N/A';
      return `y = ${formatSig(gaussf.y0, 4)} + ${formatSig(gaussf.A, 4)}·exp(-0.5·((x ${gaussf.x0 >= 0 ? '−' : '+'} ${formatSig(Math.abs(gaussf.x0), 4)}) / ${formatSig(gaussf.sigma, 4)})²)`;
    case FitModelType.SINUSOIDAL:
      if (!sinef.valid) return 'N/A';
      return `y = ${formatSig(sinef.A, 4)}·sin(${formatSig(sinef.omega, 4)}x ${sinef.phase_rad >= 0 ? '+' : '−'} ${formatSig(Math.abs(sinef.phase_rad), 4)}) ${sinef.offset_c >= 0 ? '+' : '−'} ${formatSig(Math.abs(sinef.offset_c), 4)}`;
    case FitModelType.LINEAR:
    default:
      return `y = ${formatSig(stats.slope_m, 4)}x ${stats.intercept_c >= 0 ? '+' : '−'} ${formatSig(Math.abs(stats.intercept_c), 4)}`;
  }
}

export function getModelR2(model, stats, quad, expf, sinef, gaussf = null) {
  switch (model) {
    case FitModelType.QUADRATIC: return quad.valid ? quad.r_squared : -Infinity;
    case FitModelType.EXPONENTIAL: return expf.valid ? expf.r_squared_y : -Infinity;
    case FitModelType.GAUSSIAN: return gaussf?.valid ? gaussf.r_squared : -Infinity;
    case FitModelType.SINUSOIDAL: return sinef.valid ? sinef.r_squared : -Infinity;
    case FitModelType.LINEAR:
    default: return stats.r_squared;
  }
}

export function getModelResidualSD(model, stats, quad, expf, sinef, gaussf = null) {
  switch (model) {
    case FitModelType.QUADRATIC: return quad.valid ? quad.residual_sd : NaN;
    case FitModelType.EXPONENTIAL: return expf.valid ? expf.residual_sd_y : NaN;
    case FitModelType.GAUSSIAN: return gaussf?.valid ? gaussf.residual_sd : NaN;
    case FitModelType.SINUSOIDAL: return sinef.valid ? sinef.residual_sd : NaN;
    case FitModelType.LINEAR:
    default: return stats.residual_sd;
  }
}

export function buildAutoSummary(ds, analysis, activeModel, lang = 'th') {
  const { stats, quad, expf, sinef, gaussf, calculus, elec, laser, physicsCtx } = analysis;
  const r2 = getModelR2(activeModel, stats, quad, expf, sinef, gaussf);
  const eq = formatModelEquation(activeModel, stats, quad, expf, sinef, gaussf);
  const modelNames = {
    linear: lang === 'th' ? 'เชิงเส้น (Linear)' : 'Linear',
    quadratic: lang === 'th' ? 'กำลังสอง (Quadratic)' : 'Quadratic',
    exponential: lang === 'th' ? 'เอ็กซ์โปเนนเชียล (Exponential)' : 'Exponential',
    gaussian: lang === 'th' ? 'เกาส์เซียน (Gaussian)' : 'Gaussian',
    sinusoidal: lang === 'th' ? 'ไซน์ (Sinusoidal)' : 'Sinusoidal',
  };
  const fitQuality = r2 >= 0.99
    ? (lang === 'th' ? 'สอดคล้องดีมาก (Excellent fit)' : 'excellent fit')
    : r2 >= 0.95
      ? (lang === 'th' ? 'สอดคล้องดี (Good fit)' : 'good fit')
      : r2 >= 0.85
        ? (lang === 'th' ? 'สอดคล้องปานกลาง (Moderate fit)' : 'moderate fit')
        : (lang === 'th' ? 'มีความคลาดเคลื่อนสูง / ควรตรวจสอบข้อมูล' : 'weak fit — review outliers');

  if (lang === 'th') {
    const lines = [
      `จากการวิเคราะห์ข้อมูลจำนวน ${stats.n} จุด (${ds.meta.title}) พบว่าแบบจำลองที่เลือกใช้คือ ${modelNames[activeModel]}`,
      `สมการความสัมพันธ์: ${eq} โดยมีค่าสัมประสิทธิ์การตัดสินใจ R² = ${formatFixed(r2, 6)} (${fitQuality})`,
      `สำหรับความสัมพันธ์เชิงเส้น: ความชัน m = ${formatSig(stats.slope_m, 5)} ± ${formatSig(stats.err_m, 3)} ${physicsCtx.slopeUnit} (${physicsCtx.slopeLabelTh}) และจุดตัดแกน Y c = ${formatSig(stats.intercept_c, 5)} ± ${formatSig(stats.err_c, 3)} ${physicsCtx.interceptUnit}`,
      `พื้นที่ใต้กราฟรวม (Trapezoidal Integral ∫y dx) = ${formatSig(calculus.totalIntegralY, 6)} ${physicsCtx.areaUnit} ซึ่งมีความหมายคือ ${physicsCtx.areaLabelTh}`,
    ];
    if (gaussf?.valid && activeModel === FitModelType.GAUSSIAN) {
      lines.push(`พารามิเตอร์ Gaussian Fit: y0 = ${formatSig(gaussf.y0, 4)}, A = ${formatSig(gaussf.A, 4)}, x0 = ${formatSig(gaussf.x0, 4)}, σ = ${formatSig(gaussf.sigma, 4)}, FWHM_fit = ${formatSig(gaussf.fwhm, 4)}`);
    }
    if (laser?.valid && laser.isLaser) {
      lines.push(
        `พารามิเตอร์เลเซอร์: I_peak = ${formatSig(laser.peakY, 4)} ที่ x = ${formatSig(laser.peakX, 4)}, Centroid = ${formatSig(laser.centroidX, 4)}, FWHM = ${Number.isFinite(laser.fwhm) ? formatSig(laser.fwhm, 4) : 'N/A'}`
      );
    }
    if (ds.hasY2 && elec.valid) {
      lines.push(
        `การวิเคราะห์ไฟฟ้า 2 ช่องสัญญาณ: V_rms = ${formatSig(elec.v_rms, 4)}, I_rms = ${formatSig(elec.i_rms, 4)}, กำลังเฉลี่ย P = ${formatSig(elec.p_avg_w, 4)} W, กำลังปรากฏ S = ${formatSig(elec.p_app_va, 4)} VA, PF = ${formatFixed(elec.power_factor, 4)}, มุมเฟส φ = ${formatFixed(elec.phase_diff_deg, 2)}°`
      );
    }
    return lines.join('\n');
  }

  const lines = [
    `Analyzed ${stats.n} data points (${ds.meta.title}). Selected model: ${modelNames[activeModel]}.`,
    `Fitted equation: ${eq} with R² = ${formatFixed(r2, 6)} (${fitQuality}).`,
    `Linear regression: slope m = ${formatSig(stats.slope_m, 5)} ± ${formatSig(stats.err_m, 3)} ${physicsCtx.slopeUnit} (${physicsCtx.slopeLabelEn}), intercept c = ${formatSig(stats.intercept_c, 5)} ± ${formatSig(stats.err_c, 3)} ${physicsCtx.interceptUnit}.`,
    `Total area under curve (Trapezoidal ∫y dx) = ${formatSig(calculus.totalIntegralY, 6)} ${physicsCtx.areaUnit} — ${physicsCtx.areaLabelEn}.`,
  ];
  if (gaussf?.valid && activeModel === FitModelType.GAUSSIAN) {
    lines.push(`Gaussian fit params: y0 = ${formatSig(gaussf.y0, 4)}, A = ${formatSig(gaussf.A, 4)}, x0 = ${formatSig(gaussf.x0, 4)}, sigma = ${formatSig(gaussf.sigma, 4)}, FWHM_fit = ${formatSig(gaussf.fwhm, 4)}.`);
  }
  if (laser?.valid && laser.isLaser) {
    lines.push(
      `Laser metrics: peak = ${formatSig(laser.peakY, 4)} at x = ${formatSig(laser.peakX, 4)}, centroid = ${formatSig(laser.centroidX, 4)}, FWHM = ${Number.isFinite(laser.fwhm) ? formatSig(laser.fwhm, 4) : 'N/A'}.`
    );
  }
  if (ds.hasY2 && elec.valid) {
    lines.push(
      `Dual-channel electrical metrics: RMS(Y1) = ${formatSig(elec.v_rms, 4)}, RMS(Y2) = ${formatSig(elec.i_rms, 4)}, Avg Power P = ${formatSig(elec.p_avg_w, 4)} W, Apparent Power S = ${formatSig(elec.p_app_va, 4)} VA, PF = ${formatFixed(elec.power_factor, 4)}, Phase Diff φ = ${formatFixed(elec.phase_diff_deg, 2)}°.`
    );
  }
  return lines.join('\n');
}

export function runFullAnalysis(ds, modelChoice = 'auto') {
  const stats = analyzeDatasetStats(ds);
  if (!stats) return null;

  const quad = fitQuadratic(ds, stats.mean_y);
  const expf = fitExponential(ds);
  const gaussf = fitGaussian(ds, stats);
  const sinef = fitSinusoidal(ds, stats.mean_y, stats.min_y, stats.max_y);
  const bestModel = selectBestModel(stats, quad, expf, sinef, gaussf);
  const activeModel = modelChoice === 'auto' ? bestModel : modelChoice;
  const elec = computeElectricalMetrics(ds, stats, sinef);
  const laser = computeLaserMetrics(ds);
  const calculus = computeCalculusTable(ds, stats, quad, expf, sinef, activeModel, gaussf);
  const physicsCtx = interpretPhysicsContext(ds.meta, stats, calculus.totalIntegralY);

  return {
    stats,
    quad,
    expf,
    gaussf,
    sinef,
    bestModel,
    activeModel,
    elec,
    laser,
    calculus,
    physicsCtx,
  };
}

export function buildCalculusCsv(ds, analysis) {
  const rows = analysis.calculus.rows;
  const lines = [];
  if (ds.hasY2) {
    lines.push('x,y_measured,y2_measured,y_linear_fit,y_best_fit,residual_best,dy_dx_numerical,cumulative_integral_y,cumulative_integral_y2,instant_product_y_y2');
    for (const r of rows) {
      lines.push([
        r.x, r.y, r.y2, r.y_linear_fit, r.y_best_fit, r.residual_best,
        r.dy_dx, r.cum_integral_y, r.cum_integral_y2, r.product_y_y2,
      ].map((v) => Number(v).toFixed(6)).join(','));
    }
  } else {
    lines.push('x,y_measured,y_linear_fit,y_best_fit,residual_best,dy_dx_numerical,cumulative_integral');
    for (const r of rows) {
      lines.push([
        r.x, r.y, r.y_linear_fit, r.y_best_fit, r.residual_best, r.dy_dx, r.cum_integral_y,
      ].map((v) => Number(v).toFixed(6)).join(','));
    }
  }
  return lines.join('\n') + '\n';
}