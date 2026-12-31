/* =========================================================================
 * engine.js - Full ES module port of Physics II Numerical Simulator (C++17)
 * Exact RK4 integrator, 64-bit BigInt Xorshift64* RNG, Box-Muller normal,
 * ADC quantizer, 18 classic modes + 8 interactive 3D simulation modes.
 * ========================================================================= */

const MASK64 = (1n << 64n) - 1n;

export class Rng {
  constructor(seed = 0x9E3779B97F4A7C15n) {
    this.state = BigInt(seed) & MASK64;
  }

  uniform01() {
    let x = this.state;
    x = (x ^ (x >> 12n)) & MASK64;
    x = (x ^ ((x << 25n) & MASK64)) & MASK64;
    x = (x ^ (x >> 27n)) & MASK64;
    this.state = x;
    const prod = (x * 0x2545F4914F6CDD1Dn) & MASK64;
    return Number(prod >> 11n) / Number(1n << 53n);
  }

  normal(stdDev) {
    if (stdDev <= 0) return 0;
    const u1 = Math.max(this.uniform01(), 1e-15);
    const u2 = this.uniform01();
    const mag = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return stdDev * mag;
  }
}

export function applyAdcQuant(val, fullScale, bits) {
  if (!bits || bits <= 0 || fullScale <= 0) return val;
  const levels = Math.pow(2, bits);
  const step = (2 * fullScale) / levels;
  return Math.floor(val / step + 0.5) * step;
}

export function rk4Step(dim, t, y, h, derivs) {
  const k1 = new Array(dim);
  const k2 = new Array(dim);
  const k3 = new Array(dim);
  const k4 = new Array(dim);
  const tmp = new Array(dim);

  derivs(t, y, k1);
  for (let i = 0; i < dim; i++) tmp[i] = y[i] + 0.5 * h * k1[i];
  derivs(t + 0.5 * h, tmp, k2);
  for (let i = 0; i < dim; i++) tmp[i] = y[i] + 0.5 * h * k2[i];
  derivs(t + 0.5 * h, tmp, k3);
  for (let i = 0; i < dim; i++) tmp[i] = y[i] + h * k3[i];
  derivs(t + h, tmp, k4);

  const yNext = new Array(dim);
  for (let i = 0; i < dim; i++) {
    yNext[i] = y[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  return yNext;
}

const MAX_SIM_STEPS = 250000;

function checkSteps(tEnd, h) {
  if (!(h > 0) || !(tEnd > h)) {
    throw new Error('Invalid time step h or end time t_end (require h > 0 and t_end > h).');
  }
  const steps = Math.ceil(tEnd / h);
  if (steps > MAX_SIM_STEPS) {
    throw new Error(`Too many RK4 steps (${steps.toLocaleString()}). Increase h or decrease t_end (max ${MAX_SIM_STEPS.toLocaleString()} steps).`);
  }
  return steps;
}

function downsampleRows(rows, maxRows = 600) {
  if (rows.length <= maxRows) return rows;
  const stride = Math.ceil(rows.length / maxRows);
  return rows.filter((_, i) => i % stride === 0 || i === rows.length - 1);
}

/* 1. Driven Series RLC Circuit */
export function rlcSourceVoltage(p, t) {
  const omega = 2 * Math.PI * p.freq;
  const period = p.freq > 1e-12 ? 1 / p.freq : 1;
  let phase = (t % period) / period;
  if (phase < 0) phase += 1;

  switch (Number(p.waveform)) {
    case 2: return phase < p.duty ? p.V0 : -p.V0;
    case 3: return phase < 0.5 ? p.V0 * (4 * phase - 1) : p.V0 * (3 - 4 * phase);
    case 4: return phase < p.duty ? p.V0 : 0;
    case 1:
    default: return p.V0 * Math.sin(omega * t);
  }
}

export function simulateRlc(params) {
  const p = {
    R: Number(params.R), L: Number(params.L), C: Number(params.C), V0: Number(params.V0),
    freq: Number(params.freq), h: Number(params.h), t_end: Number(params.t_end),
    waveform: Number(params.waveform) || 1, duty: Math.min(0.95, Math.max(0.05, Number(params.duty) || 0.5)),
    t_start: Math.max(0, Number(params.t_start) || 0), export_end: Number(params.export_end),
    stride: Math.max(1, Math.floor(Number(params.stride) || 1)),
    noise_v: Math.max(0, Number(params.noise_v) || 0), adc_bits: Math.max(0, Math.floor(Number(params.adc_bits) || 0)),
  };
  if (p.R < 0 || p.L <= 0 || p.C <= 0 || p.freq <= 0) throw new Error('Require R >= 0, L > 0, C > 0, f > 0.');
  const totalEst = checkSteps(p.t_end, p.h);
  const winStart = Math.max(0, p.t_start);
  const winEnd = Number.isFinite(p.export_end) && p.export_end >= winStart ? p.export_end : p.t_end;

  const f_res = 1 / (2 * Math.PI * Math.sqrt(p.L * p.C));
  const omega = 2 * Math.PI * p.freq;
  const xNet = omega * p.L - 1 / (omega * p.C);
  const z = Math.sqrt(p.R * p.R + xNet * xNet);
  const i_max_theory = z > 1e-18 ? p.V0 / z : 0;

  const derivs = (t, y, dydt) => {
    const vs = rlcSourceVoltage(p, t);
    dydt[0] = y[1];
    dydt[1] = (vs - p.R * y[1] - y[0] / p.C) / p.L;
  };

  const rng = new Rng();
  let y = [0, 0], t = 0, step = 0, e_in = 0, heat_r = 0;
  let prevVs = rlcSourceVoltage(p, 0), prevI = 0;
  const rows = [];

  while (t <= p.t_end + 1e-9 * p.h && step <= totalEst + 2) {
    const v_raw = rlcSourceVoltage(p, t);
    let v_meas = v_raw + rng.normal(p.noise_v);
    if (p.adc_bits > 0) v_meas = applyAdcQuant(v_meas, p.V0 * 1.1, p.adc_bits);
    const v_r = y[1] * p.R, v_c = y[0] / p.C, v_l = v_raw - v_r - v_c;

    if (t >= winStart - 1e-9 * p.h && t <= winEnd + 1e-9 * p.h && step % p.stride === 0) {
      rows.push({ t, v_source: v_meas, q: y[0], i: y[1], v_r, v_l, v_c });
    }
    if (step > 0) {
      e_in += 0.5 * (prevVs * prevI + v_raw * y[1]) * p.h;
      heat_r += 0.5 * (p.R * prevI * prevI + p.R * y[1] * y[1]) * p.h;
    }
    prevVs = v_raw; prevI = y[1];
    y = rk4Step(2, t, y, p.h, derivs);
    t += p.h; step++;
  }

  const e_lc_end = 0.5 * p.L * y[1] * y[1] + 0.5 * (y[0] * y[0]) / p.C;
  const energyErr = e_in - (heat_r + e_lc_end);
  const wfName = p.waveform === 2 ? 'Square' : p.waveform === 3 ? 'Triangle' : p.waveform === 4 ? 'Pulse' : 'Sine';

  return {
    mode: 'rlc', params: p, wfName, totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { f_res, z, i_max_theory, e_in, heat_r, e_lc_end, energyErr, xNet },
    exports: {
      tvi: { filename: 'rlc_tvi.csv', label: 't, V, I (Dual-Y)', build: () => ['t,V,I', ...rows.map((r) => `${r.t.toExponential(8)},${r.v_source.toFixed(6)},${r.i.toFixed(6)}`)].join('\n') + '\n' },
      tv: { filename: 'rlc_tv.csv', label: 't, V', build: () => ['t,V', ...rows.map((r) => `${r.t.toExponential(8)},${r.v_source.toFixed(6)}`)].join('\n') + '\n' },
      ti: { filename: 'rlc_ti.csv', label: 't, I', build: () => ['t,I', ...rows.map((r) => `${r.t.toExponential(8)},${r.i.toFixed(6)}`)].join('\n') + '\n' },
      vc: { filename: 'rlc_tvc.csv', label: 't, V_C', build: () => ['t,vc', ...rows.map((r) => `${r.t.toExponential(8)},${r.v_c.toFixed(6)}`)].join('\n') + '\n' },
      full: { filename: 'rlc_ac_output.csv', label: 'Full (7 cols)', build: () => ['t_s,V_source_V,q_C,i_A,V_R_V,V_L_V,V_C_V', ...rows.map((r) => `${r.t.toExponential(8)},${r.v_source.toFixed(6)},${r.q.toExponential(9)},${r.i.toFixed(6)},${r.v_r.toFixed(6)},${r.v_l.toFixed(6)},${r.v_c.toFixed(6)}`)].join('\n') + '\n' },
      meta: { filename: 'rlc_sim_meta.txt', label: 'Metadata (.txt)', build: () => [`R_ohm=${p.R}`, `L_H=${p.L}`, `C_F=${p.C}`, `V0_V=${p.V0}`, `freq_Hz=${p.freq}`, `waveform=${wfName}`, `duty=${p.duty}`, `h_s=${p.h}`, `t_end_sim_s=${p.t_end}`, `export_t_start_s=${winStart}`, `export_t_end_s=${winEnd}`, `export_stride=${p.stride}`, `total_rk4_steps=${step}`, `saved_csv_rows=${rows.length}`, `resonance_f0_Hz=${f_res}`, `impedance_Z_ohm=${z}`, `theoretical_I_max_A=${i_max_theory}`, `noise_V_std=${p.noise_v}`, `adc_bits=${p.adc_bits}`, `energy_source_J=${e_in}`, `energy_resistor_heat_J=${heat_r}`, `energy_LC_final_J=${e_lc_end}`].join('\n') + '\n' },
    },
  };
}

/* 2. Lorentz Force 3D */
export function simulateLorentz(params) {
  const q = Number(params.q), m = Number(params.m);
  const E = [Number(params.Ex), Number(params.Ey), Number(params.Ez)];
  const B = [Number(params.Bx), Number(params.By), Number(params.Bz)];
  const pos = [Number(params.x0), Number(params.y0), Number(params.z0)];
  const vel = [Number(params.vx0), Number(params.vy0), Number(params.vz0)];
  const h = Number(params.h), t_end = Number(params.t_end);
  if (!(m > 0)) throw new Error('Mass m must be > 0.');
  const totalSteps = checkSteps(t_end, h);
  const stride = totalSteps > 5000 ? Math.floor(totalSteps / 5000) : 1;
  const qm = q / m;

  const derivs = (_, y, dydt) => {
    dydt[0] = y[3]; dydt[1] = y[4]; dydt[2] = y[5];
    dydt[3] = qm * (E[0] + y[4] * B[2] - y[5] * B[1]);
    dydt[4] = qm * (E[1] + y[5] * B[0] - y[3] * B[2]);
    dydt[5] = qm * (E[2] + y[3] * B[1] - y[4] * B[0]);
  };

  let y = [...pos, ...vel], t = 0, step = 0, maxSpeed = 0, maxKe = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * h && step <= totalSteps + 2) {
    const v2 = y[3] * y[3] + y[4] * y[4] + y[5] * y[5];
    const speed = Math.sqrt(v2), ke = 0.5 * m * v2;
    maxSpeed = Math.max(maxSpeed, speed); maxKe = Math.max(maxKe, ke);
    if (step % stride === 0) rows.push({ t, x: y[0], y: y[1], z: y[2], vx: y[3], vy: y[4], vz: y[5], speed, ke });
    y = rk4Step(6, t, y, h, derivs); t += h; step++;
  }

  const Bmag = Math.hypot(B[0], B[1], B[2]);
  const cyclotronFreq = Bmag > 1e-18 ? (Math.abs(q) * Bmag) / (2 * Math.PI * m) : 0;
  const ke0 = rows.length ? rows[0].ke : 0, keEnd = rows.length ? rows[rows.length - 1].ke : 0;

  return {
    mode: 'lorentz', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { Bmag, cyclotronFreq, maxSpeed, maxKe, ke0, keEnd },
    exports: {
      full: { filename: 'lorentz_3d_output.csv', label: 'Full 3D (8 cols)', build: () => ['t_s,x_m,y_m,z_m,vx_ms,vy_ms,vz_ms,kinetic_energy_J', ...rows.map((r) => `${r.t.toExponential(10)},${r.x.toFixed(6)},${r.y.toFixed(6)},${r.z.toFixed(6)},${r.vx.toFixed(3)},${r.vy.toFixed(3)},${r.vz.toFixed(3)},${r.ke.toExponential(6)}`)].join('\n') + '\n' },
      tx: { filename: 'lorentz_tx.csv', label: 't, x', build: () => ['t,pos', ...rows.map((r) => `${r.t.toExponential(8)},${r.x.toExponential(6)}`)].join('\n') + '\n' },
      xy: { filename: 'lorentz_xy.csv', label: 'x, y (Orbit)', build: () => ['x_m,y_m', ...rows.map((r) => `${r.x.toExponential(6)},${r.y.toExponential(6)}`)].join('\n') + '\n' },
      tvx: { filename: 'lorentz_tvx.csv', label: 't, vx', build: () => ['t,vel', ...rows.map((r) => `${r.t.toExponential(8)},${r.vx.toFixed(4)}`)].join('\n') + '\n' },
      tke: { filename: 'lorentz_tke.csv', label: 't, KE', build: () => ['t,energy', ...rows.map((r) => `${r.t.toExponential(8)},${r.ke.toExponential(6)}`)].join('\n') + '\n' },
    },
  };
}

/* 3. RC / RL */
export function simulateRcRl(params) {
  const type = Number(params.type) === 2 ? 2 : 1;
  const R = Number(params.R), lc = Number(params.lc), Vs = Number(params.Vs);
  const y0 = Number(params.y0), h = Number(params.h), t_end = Number(params.t_end);
  const noise = Math.max(0, Number(params.noise) || 0);
  if (!(R > 0) || !(lc > 0)) throw new Error('Require R > 0 and C/L > 0.');
  const totalSteps = checkSteps(t_end, h);
  const stride = totalSteps > 5000 ? Math.floor(totalSteps / 5000) : 1;
  const tau = type === 1 ? R * lc : lc / R, target = type === 1 ? Vs : Vs / R;
  const rng = new Rng();
  const derivs = (_, y, dydt) => { dydt[0] = (target - y[0]) / tau; };
  let y = [y0], t = 0, step = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * h && step <= totalSteps + 2) {
    if (step % stride === 0) rows.push({ t, y: y[0] + rng.normal(noise), yExact: target + (y0 - target) * Math.exp(-t / tau) });
    y = rk4Step(1, t, y, h, derivs); t += h; step++;
  }
  const colHeader = type === 1 ? 'vc' : 'i';
  return {
    mode: 'rcrl', type, colHeader, totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { tau, target, settle5Tau: 5 * tau, yAtTau: target + (y0 - target) * Math.exp(-1), y0 },
    exports: { main: { filename: 'rc_rl_output.csv', label: `t, ${colHeader}`, build: () => [`t,${colHeader}`, ...rows.map((r) => `${r.t.toExponential(8)},${r.y.toFixed(8)}`)].join('\n') + '\n' } },
  };
}

/* 4. Projectile 2D */
export function simulateProjectile(params) {
  const m = Number(params.m), v0 = Number(params.v0), angle_deg = Number(params.angle_deg);
  const y0 = Number(params.y0), drag_mode = Number(params.drag_mode) === 1 ? 1 : 2;
  const drag = Math.max(0, Number(params.drag) || 0), h = Number(params.h), t_end = Number(params.t_end), g = 9.81;
  if (!(m > 0)) throw new Error('Mass m must be > 0.');
  const totalSteps = checkSteps(t_end, h);
  const stride = totalSteps > 5000 ? Math.floor(totalSteps / 5000) : 1;
  const rad = (angle_deg * Math.PI) / 180, vx0 = v0 * Math.cos(rad), vy0 = v0 * Math.sin(rad);
  const derivs = (_, s, ds) => {
    const speed = Math.hypot(s[2], s[3]);
    const k = speed > 0 && drag > 0 ? ((drag_mode === 1 ? 1 : speed) * drag) / m : 0;
    ds[0] = s[2]; ds[1] = s[3]; ds[2] = -k * s[2]; ds[3] = -g - k * s[3];
  };
  let y = [0, y0, vx0, vy0], t = 0, step = 0, maxY = y0;
  const rows = [];
  while (t <= t_end + 1e-9 * h && step <= totalSteps + 2) {
    maxY = Math.max(maxY, y[1]);
    if (step % stride === 0) rows.push({ t, x: y[0], y: y[1], vx: y[2], vy: y[3], speed: Math.hypot(y[2], y[3]) });
    y = rk4Step(4, t, y, h, derivs); t += h; step++;
    if (t > h && y[1] < 0) break;
  }
  const tFlightIdeal = (vy0 + Math.sqrt(Math.max(0, vy0 * vy0 + 2 * g * y0))) / g;
  const idealRows = Array.from({ length: 121 }, (_, i) => {
    const ti = (i / 120) * tFlightIdeal;
    return { t: ti, x: vx0 * ti, y: Math.max(0, y0 + vy0 * ti - 0.5 * g * ti * ti) };
  });
  const finalRow = rows[rows.length - 1] || { t: 0, x: 0, y: 0, speed: 0 };
  return {
    mode: 'projectile', totalSteps: step, rows, plotRows: downsampleRows(rows, 500), idealRows,
    metrics: { maxY, rangeX: finalRow.x, flightT: finalRow.t, impactSpeed: finalRow.speed, idealMaxY: y0 + (vy0 * vy0) / (2 * g), idealRange: vx0 * tFlightIdeal, tFlightIdeal },
    exports: {
      full: { filename: 'projectile_drag_output.csv', label: 'Full (5 cols)', build: () => ['t,x,y_m,vx_ms,vy_ms', ...rows.map((r) => `${r.t.toFixed(6)},${r.x.toFixed(6)},${r.y.toFixed(6)},${r.vx.toFixed(4)},${r.vy.toFixed(4)}`)].join('\n') + '\n' },
      xy: { filename: 'projectile_xy.csv', label: 'x, y (Trajectory)', build: () => ['x_m,y_m', ...rows.map((r) => `${r.x.toFixed(6)},${r.y.toFixed(6)}`)].join('\n') + '\n' },
      ty: { filename: 'projectile_ty.csv', label: 't, y (Height)', build: () => ['t,pos', ...rows.map((r) => `${r.t.toFixed(6)},${r.y.toFixed(6)}`)].join('\n') + '\n' },
      tvy: { filename: 'projectile_tvy.csv', label: 't, vy (Velocity)', build: () => ['t,vel', ...rows.map((r) => `${r.t.toFixed(6)},${r.vy.toFixed(6)}`)].join('\n') + '\n' },
    },
  };
}

/* 5. Pendulum */
export function simulatePendulum(params) {
  const L = Number(params.L), m = Number(params.m), b = Math.max(0, Number(params.b) || 0);
  const theta0_deg = Number(params.theta0_deg), omega0 = Number(params.omega0);
  const h = Number(params.h), t_end = Number(params.t_end), g = 9.81;
  if (!(L > 0) || !(m > 0)) throw new Error('Require L > 0 and m > 0.');
  const totalSteps = checkSteps(t_end, h);
  const stride = totalSteps > 5000 ? Math.floor(totalSteps / 5000) : 1;
  const derivs = (_, s, ds) => { ds[0] = s[1]; ds[1] = -(b / m) * s[1] - (g / L) * Math.sin(s[0]); };
  let y = [(theta0_deg * Math.PI) / 180, omega0], t = 0, step = 0, maxThetaDeg = Math.abs(theta0_deg);
  const rows = [];
  while (t <= t_end + 1e-9 * h && step <= totalSteps + 2) {
    const thetaDeg = (y[0] * 180) / Math.PI;
    maxThetaDeg = Math.max(maxThetaDeg, Math.abs(thetaDeg));
    if (step % stride === 0) rows.push({ t, theta_rad: y[0], theta_deg: thetaDeg, omega: y[1] });
    y = rk4Step(2, t, y, h, derivs); t += h; step++;
  }
  const omega0Nat = Math.sqrt(g / L), T0 = 2 * Math.PI * Math.sqrt(L / g), zeta = b / (2 * m * omega0Nat);
  return {
    mode: 'pendulum', totalSteps: step, rows, plotRows: downsampleRows(rows, 600),
    metrics: { T0, omega0Nat, zeta, regime: zeta < 0.99 ? 'Underdamped' : zeta <= 1.01 ? 'Critical' : 'Overdamped', maxThetaDeg },
    exports: {
      full: { filename: 'pendulum_output.csv', label: 'Full (4 cols)', build: () => ['t,theta_rad,theta_deg,omega_rads', ...rows.map((r) => `${r.t.toFixed(6)},${r.theta_rad.toFixed(6)},${r.theta_deg.toFixed(4)},${r.omega.toFixed(6)}`)].join('\n') + '\n' },
      dual: { filename: 'pendulum_theta_omega.csv', label: 't, theta, omega (Dual-Y)', build: () => ['t,theta_rad,omega_rads', ...rows.map((r) => `${r.t.toFixed(6)},${r.theta_rad.toFixed(6)},${r.omega.toFixed(6)}`)].join('\n') + '\n' },
    },
  };
}

/* 6. Cooling */
export function simulateCooling(params) {
  const T0 = Number(params.T0), T_env = Number(params.T_env), k = Number(params.k);
  const h = Number(params.h), t_end = Number(params.t_end), noise = Math.max(0, Number(params.noise) || 0);
  if (!(k > 0)) throw new Error('Cooling constant k must be > 0.');
  const totalSteps = checkSteps(t_end, h);
  const stride = totalSteps > 5000 ? Math.floor(totalSteps / 5000) : 1;
  const rng = new Rng();
  const derivs = (_, s, ds) => { ds[0] = -k * (s[0] - T_env); };
  let y = [T0], t = 0, step = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * h && step <= totalSteps + 2) {
    if (step % stride === 0) rows.push({ t, temp: y[0] + rng.normal(noise), tExact: T_env + (T0 - T_env) * Math.exp(-k * t) });
    y = rk4Step(1, t, y, h, derivs); t += h; step++;
  }
  return {
    mode: 'cooling', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { T0, T_env, k, tau: 1 / k, halfLife: Math.LN2 / k, finalT: rows.length ? rows[rows.length - 1].temp : T0 },
    exports: { main: { filename: 'newton_cooling_output.csv', label: 't, temp', build: () => ['t,temp', ...rows.map((r) => `${r.t.toFixed(6)},${r.temp.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 7. RLC Sweep */
export function simulateRlcSweep(params) {
  const R = Number(params.R), L = Number(params.L), C = Number(params.C), V0 = Number(params.V0);
  const f_start = Number(params.f_start), f_end = Number(params.f_end), f_step = Number(params.f_step);
  if (R <= 0 || L <= 0 || C <= 0 || f_start <= 0 || f_end <= f_start || f_step <= 0) throw new Error('Require R, L, C, f_start, f_step > 0 and f_end > f_start.');
  if (Math.floor((f_end - f_start) / f_step) + 1 > 50000) throw new Error('Too many sweep points (max 50,000).');
  const vRms = V0 / Math.SQRT2, rows = [];
  let maxIrms = 0;
  for (let f = f_start; f <= f_end + 1e-12; f += f_step) {
    const omega = 2 * Math.PI * f, xNet = omega * L - 1 / (omega * C);
    const z = Math.sqrt(R * R + xNet * xNet), phaseRad = Math.atan2(xNet, R);
    const iRms = z > 1e-18 ? vRms / z : 0;
    const pf = Math.cos(phaseRad), sVa = vRms * iRms, pAvg = sVa * pf, qVar = sVa * Math.sin(phaseRad);
    maxIrms = Math.max(maxIrms, iRms);
    rows.push({ f, omega, z, phaseDeg: (phaseRad * 180) / Math.PI, iRms, pAvg, sVa, qVar, pf });
  }
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C)), bwHz = R / (2 * Math.PI * L);
  return {
    mode: 'sweep', totalSteps: rows.length, rows, plotRows: downsampleRows(rows, 500),
    metrics: { f0, bwHz, qFactor: f0 / bwHz, maxIrms, vRms, iResTheory: vRms / R },
    exports: {
      full: { filename: 'rlc_freq_sweep.csv', label: 'Full Sweep (9 cols)', build: () => ['freq_hz,omega_rad_s,Z_mag_ohm,phase_deg,I_rms_A,P_avg_W,S_va,Q_var,power_factor', ...rows.map((r) => `${r.f.toFixed(6)},${r.omega.toFixed(6)},${r.z.toFixed(6)},${r.phaseDeg.toFixed(4)},${r.iRms.toExponential(8)},${r.pAvg.toExponential(8)},${r.sVa.toExponential(8)},${r.qVar.toExponential(8)},${r.pf.toFixed(6)}`)].join('\n') + '\n' },
      fi: { filename: 'rlc_sweep_f_I.csv', label: 'f, I_rms', build: () => ['freq,curr', ...rows.map((r) => `${r.f.toFixed(4)},${r.iRms.toFixed(6)}`)].join('\n') + '\n' },
      fz: { filename: 'rlc_sweep_f_Z.csv', label: 'f, |Z|', build: () => ['freq,imp', ...rows.map((r) => `${r.f.toFixed(4)},${r.z.toFixed(6)}`)].join('\n') + '\n' },
    },
  };
}

export function fmtSci(val, digits = 4) {
  if (!Number.isFinite(val)) return 'N/A';
  if (val === 0) return '0';
  const a = Math.abs(val);
  if (a >= 1e5 || (a < 1e-3 && a > 0)) return val.toExponential(digits - 1);
  return Number(val.toPrecision(digits)).toString();
}

/* 8. Driven SHM */
export function simulateDrivenShm(params) {
  const m = Number(params.m), k = Number(params.k), b = Math.max(0, Number(params.b) || 0);
  const F0 = Number(params.F0) || 0, wd = Number(params.wd) || 0, x0 = Number(params.x0) || 0, v0 = Number(params.v0) || 0;
  const dt = Number(params.dt), t_end = Number(params.t_end);
  if (!(m > 0) || !(k > 0)) throw new Error('Require m > 0 and k > 0.');
  const totalEst = checkSteps(t_end, dt);
  const w0 = Math.sqrt(k / m), zeta = b / (2 * Math.sqrt(k * m));
  const acc = (tt, xx, vv) => (F0 * Math.cos(wd * tt) - b * vv - k * xx) / m;
  let t = 0, x = x0, v = v0, step = 0, maxAmp = Math.abs(x0);
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalEst + 2) {
    const a = acc(t, x, v), E = 0.5 * m * v * v + 0.5 * k * x * x;
    maxAmp = Math.max(maxAmp, Math.abs(x));
    rows.push({ t, x, v, a, E });
    const k1x = v, k1v = a;
    const k2x = v + 0.5 * dt * k1v, k2v = acc(t + 0.5 * dt, x + 0.5 * dt * k1x, k2x);
    const k3x = v + 0.5 * dt * k2v, k3v = acc(t + 0.5 * dt, x + 0.5 * dt * k2x, k3x);
    const k4x = v + dt * k3v, k4v = acc(t + dt, x + dt * k3x, k4x);
    x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    v += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    t += dt; step++;
  }
  const denom = Math.hypot(k - m * wd * wd, b * wd);
  return {
    mode: 'shm', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { w0, zeta, regime: zeta < 0.99 ? 'Underdamped' : zeta <= 1.01 ? 'Critical' : 'Overdamped', maxAmp, steadyAmp: denom > 1e-12 ? F0 / denom : NaN },
    exports: { full: { filename: 'shm_driven_output.csv', label: 'Full (5 cols)', build: () => ['t,x,v,a,E_mech', ...rows.map((r) => `${r.t.toFixed(6)},${r.x.toFixed(6)},${r.v.toFixed(6)},${r.a.toFixed(6)},${r.E.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 9. Orbital 2D */
export function simulateOrbital(params) {
  const G = 6.67430e-11, M = Number(params.M), r0 = Number(params.r0), v0 = Number(params.v0);
  const dt = Number(params.dt), t_end = Number(params.t_end);
  if (!(M > 0) || !(r0 > 0)) throw new Error('Require M > 0 and r0 > 0.');
  const totalEst = checkSteps(t_end, dt);
  const stride = totalEst > 5000 ? Math.floor(totalEst / 5000) : 1;
  const accel = (px, py) => { const rr = Math.hypot(px, py); const inv = 1 / Math.max(rr ** 3, 1e-18); return [-G * M * px * inv, -G * M * py * inv]; };
  let x = r0, y = 0, vx = 0, vy = v0, t = 0, step = 0, minR = r0, maxR = r0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalEst + 2) {
    const r = Math.hypot(x, y), v = Math.hypot(vx, vy), E_spec = 0.5 * v * v - (G * M) / Math.max(r, 1e-12);
    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    if (step % stride === 0) rows.push({ t, x, y, r, speed: v, E_spec });
    const [a1x, a1y] = accel(x, y), k1x = vx, k1y = vy, k1vx = a1x, k1vy = a1y;
    const [a2x, a2y] = accel(x + 0.5 * dt * k1x, y + 0.5 * dt * k1y), k2x = vx + 0.5 * dt * k1vx, k2y = vy + 0.5 * dt * k1vy, k2vx = a2x, k2vy = a2y;
    const [a3x, a3y] = accel(x + 0.5 * dt * k2x, y + 0.5 * dt * k2y), k3x = vx + 0.5 * dt * k2vx, k3y = vy + 0.5 * dt * k2vy, k3vx = a3x, k3vy = a3y;
    const [a4x, a4y] = accel(x + dt * k3x, y + dt * k3y), k4x = vx + dt * k3vx, k4y = vy + dt * k3vy, k4vx = a4x, k4vy = a4y;
    x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x); y += (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
    vx += (dt / 6) * (k1vx + 2 * k2vx + 2 * k3vx + k4vx); vy += (dt / 6) * (k1vy + 2 * k2vy + 2 * k3vy + k4vy);
    t += dt; step++;
  }
  const vCirc = Math.sqrt((G * M) / r0), vEsc = Math.sqrt((2 * G * M) / r0);
  return {
    mode: 'orbital', totalSteps: step, rows, plotRows: downsampleRows(rows, 600),
    metrics: { vCirc, vEsc, minR, maxR, e0: rows[0]?.E_spec || 0, eEnd: rows[rows.length - 1]?.E_spec || 0, orbitType: v0 >= vEsc ? 'Escape (Hyperbolic)' : Math.abs(v0 - vCirc) / vCirc < 0.01 ? 'Circular' : 'Elliptical' },
    exports: { xy: { filename: 'orbital_xy.csv', label: 'x, y (Orbit Path)', build: () => ['x_m,y_m', ...rows.map((r) => `${r.x.toExponential(6)},${r.y.toExponential(6)}`)].join('\n') + '\n' } },
  };
}

/* 10. Collision 1D */
export function simulateCollision(params) {
  const m1 = Number(params.m1), u1 = Number(params.u1), m2 = Number(params.m2), u2 = Number(params.u2);
  const e = Math.min(1, Math.max(0, Number(params.e)));
  if (!(m1 > 0) || !(m2 > 0)) throw new Error('Require m1 > 0 and m2 > 0.');
  const v1 = (m1 * u1 + m2 * u2 - m2 * e * (u1 - u2)) / (m1 + m2);
  const v2 = (m1 * u1 + m2 * u2 + m1 * e * (u1 - u2)) / (m1 + m2);
  const p_i = m1 * u1 + m2 * u2, p_f = m1 * v1 + m2 * v2;
  const ke_i = 0.5 * m1 * u1 * u1 + 0.5 * m2 * u2 * u2, ke_f = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
  const ke_loss = ke_i - ke_f, lossPct = ke_i > 1e-12 ? (ke_loss / ke_i) * 100 : 0;
  const rows = [
    { metric: 'v1 (m/s)', before: u1, after: v1 }, { metric: 'v2 (m/s)', before: u2, after: v2 },
    { metric: 'p_total', before: p_i, after: p_f }, { metric: 'KE_total', before: ke_i, after: ke_f },
  ];
  const sweepRows = Array.from({ length: 51 }, (_, i) => {
    const ei = i / 50;
    const vv1 = (m1 * u1 + m2 * u2 - m2 * ei * (u1 - u2)) / (m1 + m2);
    const vv2 = (m1 * u1 + m2 * u2 + m1 * ei * (u1 - u2)) / (m1 + m2);
    return { e: ei, ke_loss: ke_i - (0.5 * m1 * vv1 * vv1 + 0.5 * m2 * vv2 * vv2) };
  });
  return {
    mode: 'collision', totalSteps: 1, rows, sweepRows,
    metrics: { v1, v2, u1, u2, p_i, p_f, ke_i, ke_f, ke_loss, lossPct, e },
    exports: { main: { filename: 'collision_1d_output.csv', label: 'Summary', build: () => ['metric,before,after', ...rows.map((r) => `${r.metric},${r.before},${r.after}`)].join('\n') + '\n' } },
  };
}

/* 11. Fluid Draining */
export function simulateFluidDraining(params) {
  const A_tank = Number(params.A_tank), A_hole = Number(params.A_hole), h0 = Number(params.h0), Cd = Number(params.Cd), dt = Number(params.dt), g = 9.81;
  if (!(A_tank > 0) || !(A_hole > 0) || !(h0 > 0) || !(Cd > 0) || !(dt > 0)) throw new Error('All fluid draining parameters must be > 0.');
  let t = 0, h = h0, step = 0;
  const rows = [];
  while (h > 1e-6 && step < 200000) {
    const v_exit = Cd * Math.sqrt(2 * g * h), Q = A_hole * v_exit;
    rows.push({ t, h, v_exit, Q });
    h = Math.max(0, h - (Q / A_tank) * dt); t += dt; step++;
  }
  return {
    mode: 'fluid', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { tEmpty: t, tTheory: (A_tank / (Cd * A_hole)) * Math.sqrt((2 * h0) / g), vExit0: Cd * Math.sqrt(2 * g * h0), h0, q0: A_hole * Cd * Math.sqrt(2 * g * h0) },
    exports: { full: { filename: 'fluid_draining_output.csv', label: 'Full (4 cols)', build: () => ['t,h,v_exit,Q_flow', ...rows.map((r) => `${r.t.toFixed(6)},${r.h.toFixed(6)},${r.v_exit.toFixed(6)},${r.Q.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 12. Heat 1D */
export function simulateHeatDiffusion(params) {
  const L = Number(params.L), alpha = Number(params.alpha), T_left = Number(params.T_left), T_right = Number(params.T_right), T_init = Number(params.T_init);
  const N = Math.max(5, Math.min(101, Math.floor(Number(params.N) || 21)));
  let dt = Number(params.dt), t_end = Number(params.t_end);
  if (!(L > 0) || !(alpha > 0) || !(dt > 0) || !(t_end > 0)) throw new Error('Require L, alpha, dt, t_end > 0.');
  const dx = L / (N - 1);
  let r = (alpha * dt) / (dx * dx), autoAdjusted = false;
  if (r > 0.5) { dt = (0.4 * dx * dx) / alpha; r = (alpha * dt) / (dx * dx); autoAdjusted = true; }
  const nSteps = Math.min(200000, Math.ceil(t_end / dt));
  let T = new Array(N).fill(T_init), Tn = new Array(N).fill(T_init);
  T[0] = T_left; T[N - 1] = T_right;
  const snapIdx = new Set([Math.floor(nSteps * 0.1), Math.floor(nSteps * 0.35), nSteps]);
  const snapshots = [];
  for (let s = 1; s <= nSteps; s++) {
    Tn[0] = T_left; Tn[N - 1] = T_right;
    for (let i = 1; i < N - 1; i++) Tn[i] = T[i] + r * (T[i + 1] - 2 * T[i] + T[i - 1]);
    [T, Tn] = [Tn, T];
    if (snapIdx.has(s)) snapshots.push({ t: s * dt, temps: [...T] });
  }
  const rows = T.map((temp, i) => ({ x: i * dx, T_final: temp }));
  return {
    mode: 'heat', totalSteps: nSteps, rows, snapshots,
    metrics: { dx, dtUsed: dt, r, autoAdjusted, avgTemp: T.reduce((a, b) => a + b, 0) / T.length, steadyMid: 0.5 * (T_left + T_right), midTemp: T[Math.floor(N / 2)], T_left, T_right },
    exports: { main: { filename: 'heat_1d_output.csv', label: 'x, T_final', build: () => ['x,T_final', ...rows.map((row) => `${row.x.toFixed(6)},${row.T_final.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 13. Ideal Gas P-V */
export function simulateIdealGasPv(params) {
  const n_mol = Number(params.n_mol), V1 = Number(params.V1), V2 = Number(params.V2), T = Number(params.T), gamma = Number(params.gamma), R = 8.314462618;
  if (!(n_mol > 0) || !(V1 > 0) || !(V2 > 0) || !(T > 0) || !(gamma > 1) || Math.abs(V2 - V1) < 1e-12) throw new Error('Invalid Ideal Gas parameters.');
  const P1 = (n_mol * R * T) / V1;
  const rows = Array.from({ length: 201 }, (_, i) => {
    const V = V1 + ((V2 - V1) * i) / 200;
    return { V, P_iso: (n_mol * R * T) / V, P_adi: P1 * Math.pow(V1 / V, gamma), T_adi: T * Math.pow(V1 / V, gamma - 1) };
  });
  const P2_adi = P1 * Math.pow(V1 / V2, gamma);
  return {
    mode: 'gas', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { P1, W_iso: n_mol * R * T * Math.log(V2 / V1), W_adi: (P1 * V1 - P2_adi * V2) / (gamma - 1), T2_adi: T * Math.pow(V1 / V2, gamma - 1), P2_iso: rows[rows.length - 1].P_iso, P2_adi },
    exports: { full: { filename: 'ideal_gas_pv_output.csv', label: 'Full (4 cols)', build: () => ['V,P_isothermal,P_adiabatic,T_adiabatic', ...rows.map((r) => `${r.V.toFixed(6)},${r.P_iso.toFixed(6)},${r.P_adi.toFixed(6)},${r.T_adi.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 14. Optics */
export function simulateInterference(params) {
  const lambda_nm = Number(params.lambda_nm), d_um = Number(params.d_um), a_um = Number(params.a_um), L = Number(params.L), y_max_mm = Number(params.y_max_mm);
  if (!(lambda_nm > 0) || !(d_um > 0) || !(a_um > 0) || !(L > 0) || !(y_max_mm > 0)) throw new Error('All optics parameters must be > 0.');
  const lam = lambda_nm * 1e-9, d = d_um * 1e-6, a = a_um * 1e-6;
  const rows = Array.from({ length: 601 }, (_, i) => {
    const y_mm = -y_max_mm + (2 * y_max_mm * i) / 600, y_m = y_mm * 1e-3, sinTh = y_m / Math.hypot(L, y_m);
    const beta = (Math.PI * a * sinTh) / lam, delta = (Math.PI * d * sinTh) / lam;
    const env = Math.abs(beta) < 1e-12 ? 1 : Math.pow(Math.sin(beta) / beta, 2);
    return { y_mm, I: env * Math.pow(Math.cos(delta), 2), env };
  });
  return {
    mode: 'optics', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { fringeSpacingMm: ((lam * L) / d) * 1e3, centralWidthMm: ((2 * lam * L) / a) * 1e3, missingOrder: d / a, lambda_nm },
    exports: { full: { filename: 'optics_interference_output.csv', label: 'Full (y_mm, I_norm, I_env)', build: () => ['y_mm,I_norm,I_envelope', ...rows.map((r) => `${r.y_mm.toFixed(6)},${r.I.toFixed(6)},${r.env.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 15. Standing Wave */
export function simulateStandingWave(params) {
  const L = Number(params.L), T_ten = Number(params.T_ten), mu = Number(params.mu), n_mode = Math.max(1, Math.floor(Number(params.n_mode) || 1)), A = Number(params.A);
  if (!(L > 0) || !(T_ten > 0) || !(mu > 0) || !(A > 0)) throw new Error('Require L, T, mu, A > 0.');
  const v_wave = Math.sqrt(T_ten / mu), wavelength = (2 * L) / n_mode, f_n = (n_mode * v_wave) / (2 * L);
  const rows = Array.from({ length: 201 }, (_, i) => {
    const x = (L * i) / 200, env = A * Math.sin((n_mode * Math.PI * x) / L);
    return { x, env_pos: env, env_neg: -env, snap_half: env * 0.5 };
  });
  return {
    mode: 'wave', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { v_wave, wavelength, f_n, f1: v_wave / (2 * L), n_mode, nodes: n_mode + 1, antinodes: n_mode },
    exports: { full: { filename: 'standing_wave_output.csv', label: 'x, env+, env-', build: () => ['x,y_envelope_pos,y_envelope_neg', ...rows.map((r) => `${r.x.toFixed(6)},${r.env_pos.toFixed(6)},${r.env_neg.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* 16. Decay */
export function simulateDecay(params) {
  const N0 = Number(params.N0), t_half_A = Number(params.t_half_A), t_half_B = Number(params.t_half_B), dt = Number(params.dt), t_end = Number(params.t_end);
  if (!(N0 > 0) || !(t_half_A > 0) || !(t_half_B > 0)) throw new Error('Require N0, t_half_A, t_half_B > 0.');
  const totalEst = checkSteps(t_end, dt), lA = Math.LN2 / t_half_A, lB = Math.LN2 / t_half_B;
  let t = 0, NA = N0, NB = 0, NC = 0, step = 0, maxB = 0, tMaxB = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalEst + 2) {
    if (NB > maxB) { maxB = NB; tMaxB = t; }
    rows.push({ t, NA, NB, NC, activityA: lA * NA });
    NA += -lA * NA * dt; NB += (lA * NA - lB * NB) * dt; NC += lB * NB * dt; t += dt; step++;
  }
  return {
    mode: 'decay', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { lA, lB, maxB, tMaxB, activity0: lA * N0 },
    exports: { full: { filename: 'radioactive_decay_output.csv', label: 'Full (5 cols)', build: () => ['t,N_A,N_B,N_C,Activity_A', ...rows.map((r) => `${r.t.toFixed(4)},${r.NA.toFixed(4)},${r.NB.toFixed(4)},${r.NC.toFixed(4)},${r.activityA.toFixed(4)}`)].join('\n') + '\n' } },
  };
}

/* 17. Photoelectric */
export function simulatePhotoelectric(params) {
  const work_func_eV = Number(params.work_func_eV), f_min_THz = Number(params.f_min_THz), f_max_THz = Number(params.f_max_THz);
  if (!(work_func_eV > 0) || !(f_min_THz >= 0) || !(f_max_THz > f_min_THz)) throw new Error('Invalid photoelectric parameters.');
  const h_eV_s = 4.135667696e-15, f0_THz = (work_func_eV / h_eV_s) * 1e-12;
  const rows = Array.from({ length: 101 }, (_, i) => {
    const f_THz = f_min_THz + ((f_max_THz - f_min_THz) * i) / 100;
    const K_max = Math.max(0, h_eV_s * (f_THz * 1e12) - work_func_eV);
    return { f_THz, f_Hz: f_THz * 1e12, V_stop: K_max, K_max };
  });
  return {
    mode: 'photoelectric', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { f0_THz, lambda0_nm: 299792.458 / f0_THz, work_func_eV, slope_eV_THz: h_eV_s * 1e12 },
    exports: {
      full: { filename: 'photoelectric_output.csv', label: 'Full', build: () => ['freq_THz,V_stop_V,K_max_eV', ...rows.map((r) => `${r.f_THz.toFixed(6)},${r.V_stop.toFixed(6)},${r.K_max.toFixed(6)}`)].join('\n') + '\n' },
      hz: { filename: 'photoelectric_fHz_V0.csv', label: 'f (Hz), V0 (Recover h!)', build: () => ['f,V0', ...rows.filter((r) => r.V_stop > 0).map((r) => `${r.f_Hz.toExponential(6)},${r.V_stop.toFixed(6)}`)].join('\n') + '\n' },
    },
  };
}

/* 18. Biot-Savart / Helmholtz */
export function simulateMagneticField(params) {
  const mu0 = 4 * Math.PI * 1e-7, N = Math.max(1, Math.floor(Number(params.N) || 100));
  const I = Number(params.I), R = Number(params.R), sep = Math.max(0, Number(params.sep) || R), zMax = Number(params.z_max);
  if (!(I !== 0) || !(R > 0) || !(zMax > 0)) throw new Error('Require I != 0, R > 0, and z_max > 0.');
  const pts = 240, rows = [];
  let bCenterSingle = 0, bCenterHelm = 0;
  for (let i = 0; i <= pts; i++) {
    const z = -zMax + (2 * zMax * i) / pts;
    const d1 = R * R + (z - 0.5 * sep) ** 2, d2 = R * R + (z + 0.5 * sep) ** 2;
    const bSingle = (mu0 * N * I * R * R) / (2 * Math.pow(R * R + z * z, 1.5));
    const bPair = (mu0 * N * I * R * R) / (2 * Math.pow(d1, 1.5)) + (mu0 * N * I * R * R) / (2 * Math.pow(d2, 1.5));
    if (Math.abs(z) <= zMax / pts) { bCenterSingle = bSingle; bCenterHelm = bPair; }
    rows.push({ z, B_single_mT: bSingle * 1e3, B_pair_mT: bPair * 1e3 });
  }
  return {
    mode: 'bfield', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { bCenterSingle_mT: bCenterSingle * 1e3, bCenterHelm_mT: bCenterHelm * 1e3, bHelmIdeal_mT: (mu0 * N * I * Math.pow(0.8, 1.5) / R) * 1e3, sep },
    exports: { full: { filename: 'bfield_biot_savart.csv', label: 'Full (z, B_single, B_pair)', build: () => ['z_m,B_single_mT,B_pair_mT', ...rows.map((r) => `${r.z.toFixed(5)},${r.B_single_mT.toFixed(6)},${r.B_pair_mT.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 19. [3D] EM Wave Propagation (E ⊥ B ⊥ k)
 * ========================================================================= */
export function simulateEmWave3D(params) {
  const E0 = Number(params.E0) || 10;
  const wavelength = Math.max(0.1, Number(params.wavelength) || 2.0);
  const length = Math.max(1, Number(params.length) || 6.0);
  const phaseDeg = Number(params.phase_deg) || 0;
  const polMode = Number(params.pol_mode) || 1;
  const k = (2 * Math.PI) / wavelength;
  const c = 2.99792458e8;
  const freq = c / wavelength;
  const B0 = E0 / c;
  const phi0 = (phaseDeg * Math.PI) / 180;
  const rows = [];
  for (let i = 0; i <= 180; i++) {
    const x = (length * i) / 180;
    const th = k * x + phi0;
    const Ey = E0 * Math.sin(th);
    const Ez = polMode === 2 ? E0 * Math.cos(th) : polMode === 3 ? 0.55 * E0 * Math.cos(th) : 0;
    const By = -Ez / c, Bz = Ey / c;
    rows.push({ x, Ey, Ez, By, Bz, By_scaled: (By / Math.max(B0, 1e-30)) * E0, Bz_scaled: (Bz / Math.max(B0, 1e-30)) * E0 });
  }
  const polLabel = polMode === 2 ? 'Circular' : polMode === 3 ? 'Elliptical' : 'Linear';
  return {
    mode: 'emwave3d', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { E0, B0, wavelength, freq, polLabel },
    exports: { full: { filename: 'em_wave_3d.csv', label: 'Full (x, Ey, Ez, By, Bz)', build: () => ['x_m,Ey_Vm,Ez_Vm,By_T,Bz_T', ...rows.map((r) => `${r.x.toFixed(4)},${r.Ey.toFixed(5)},${r.Ez.toFixed(5)},${r.By.toExponential(5)},${r.Bz.toExponential(5)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 20. [3D] Electric Dipole Field Lines
 * ========================================================================= */
export function simulateDipole3D(params) {
  const q = Number(params.q_nC) || 5;
  const d = Math.max(0.2, Number(params.sep) || 2.0);
  const numLines = Math.max(4, Math.min(20, Math.floor(Number(params.n_lines) || 12)));
  const k = 8.98755179e9, qC = q * 1e-9, pDipole = qC * d;
  const xPos = d / 2, xNeg = -d / 2;
  const fieldLines = [], rows = [];
  const rStart = 0.22, ds = 0.08;

  for (let i = 0; i < numLines; i++) {
    const theta = (Math.PI * (i + 0.5)) / numLines;
    const azCount = i % 2 === 0 ? 2 : 1;
    for (let j = 0; j < azCount; j++) {
      const phi = j * Math.PI + i * 0.65;
      let x = xPos + rStart * Math.sin(theta) * Math.cos(phi);
      let y = rStart * Math.sin(theta) * Math.sin(phi);
      let z = rStart * Math.cos(theta);
      const pts = [{ x, y, z }];
      for (let s = 0; s < 120; s++) {
        const dx1 = x - xPos, dy1 = y, dz1 = z, r1 = Math.hypot(dx1, dy1, dz1);
        const dx2 = x - xNeg, dy2 = y, dz2 = z, r2 = Math.hypot(dx2, dy2, dz2);
        if (r2 < 0.22 || Math.hypot(x, y, z) > d * 2.8) break;
        const ex = dx1 / (r1 ** 3) - dx2 / (r2 ** 3);
        const ey = dy1 / (r1 ** 3) - dy2 / (r2 ** 3);
        const ez = dz1 / (r1 ** 3) - dz2 / (r2 ** 3);
        const emag = Math.hypot(ex, ey, ez);
        if (emag < 1e-9) break;
        x += (ex / emag) * ds; y += (ey / emag) * ds; z += (ez / emag) * ds;
        pts.push({ x, y, z });
        if (s % 4 === 0) rows.push({ x, y, z, Emag: k * qC * emag, V: k * qC * (1 / Math.max(r1, 0.1) - 1 / Math.max(r2, 0.1)) });
      }
      if (pts.length > 3) fieldLines.push(pts);
    }
  }
  return {
    mode: 'dipole3d', totalSteps: rows.length, rows, plotRows: rows, fieldLines,
    charges: [{ x: xPos, y: 0, z: 0, q: +1 }, { x: xNeg, y: 0, z: 0, q: -1 }],
    metrics: { q_nC: q, sep: d, pDipole, lineCount: fieldLines.length },
    exports: { full: { filename: 'dipole_3d_samples.csv', label: 'Full (x, y, z, |E|, V)', build: () => ['x_m,y_m,z_m,E_Vm,V_volt', ...rows.map((r) => `${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(4)},${r.Emag.toExponential(4)},${r.V.toFixed(3)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 21. [3D] Projectile with Wind & Magnus Spin Effect
 * ========================================================================= */
export function simulateProjectile3D(params) {
  const m = Number(params.m) || 0.43, v0 = Number(params.v0) || 28;
  const elevDeg = Number(params.elev_deg) || 28, azimDeg = Number(params.azim_deg) || 0;
  const windZ = Number(params.wind_z) || 3.0, spinY = Number(params.spin_y) || 25.0;
  const drag = Math.max(0, Number(params.drag) || 0.008), magnusK = Math.max(0, Number(params.magnus_k) || 0.0025);
  const dt = Number(params.dt) || 0.02, t_end = Number(params.t_end) || 6.0, g = 9.81;
  if (!(m > 0)) throw new Error('Mass m must be > 0.');
  const totalSteps = checkSteps(t_end, dt);
  const el = (elevDeg * Math.PI) / 180, az = (azimDeg * Math.PI) / 180;
  let s = [0, 0, 0, v0 * Math.cos(el) * Math.cos(az), v0 * Math.sin(el), v0 * Math.cos(el) * Math.sin(az)];
  const derivs = (_, st, ds) => {
    const rvx = st[3], rvy = st[4], rvz = st[5] - windZ, sp = Math.hypot(rvx, rvy, rvz);
    ds[0] = st[3]; ds[1] = st[4]; ds[2] = st[5];
    ds[3] = (-drag * sp * rvx + magnusK * spinY * rvz) / m;
    ds[4] = -g - (drag * sp * rvy) / m;
    ds[5] = (-drag * sp * rvz - magnusK * spinY * rvx) / m;
  };
  let t = 0, step = 0, maxY = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalSteps + 2) {
    maxY = Math.max(maxY, s[1]);
    rows.push({ t, x: s[0], y: s[1], z: s[2], speed: Math.hypot(s[3], s[4], s[5]) });
    s = rk4Step(6, t, s, dt, derivs); t += dt; step++;
    if (t > dt && s[1] < 0) break;
  }
  const last = rows[rows.length - 1] || { x: 0, z: 0, t: 0, speed: 0 };
  return {
    mode: 'proj3d', totalSteps: step, rows, plotRows: downsampleRows(rows, 450),
    metrics: { rangeX: last.x, driftZ: last.z, maxY, flightT: last.t, impactSpeed: last.speed },
    exports: { full: { filename: 'projectile_3d_magnus.csv', label: 'Full 3D (t,x,y,z,speed)', build: () => ['t,x,y,z,speed', ...rows.map((r) => `${r.t.toFixed(4)},${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(4)},${r.speed.toFixed(4)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 22. [3D] Spherical Pendulum
 * ========================================================================= */
export function simulateSphericalPendulum3D(params) {
  const L = Math.max(0.1, Number(params.L) || 1.5), theta0Deg = Math.max(5, Math.min(160, Number(params.theta0_deg) || 45));
  const phiDot0 = Number(params.phi_dot0) || 1.6, b = Math.max(0, Number(params.b) || 0.02);
  const dt = Number(params.dt) || 0.01, t_end = Number(params.t_end) || 18.0, g = 9.81;
  const totalSteps = checkSteps(t_end, dt);
  const stride = totalSteps > 4000 ? Math.floor(totalSteps / 4000) : 1;
  const derivs = (_, st, ds) => {
    const th = st[0], dth = st[2], dph = st[3];
    const sinTh = Math.max(Math.abs(Math.sin(th)), 1e-4) * (Math.sin(th) >= 0 ? 1 : -1);
    ds[0] = dth; ds[1] = dph;
    ds[2] = sinTh * Math.cos(th) * dph * dph - (g / L) * sinTh - b * dth;
    ds[3] = (-2 * Math.cos(th) * dth * dph) / sinTh - b * dph;
  };
  let st = [(theta0Deg * Math.PI) / 180, 0, 0, phiDot0], t = 0, step = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalSteps + 2) {
    if (step % stride === 0) {
      rows.push({ t, x: L * Math.sin(st[0]) * Math.cos(st[1]), y: -L * Math.cos(st[0]), z: L * Math.sin(st[0]) * Math.sin(st[1]), theta_deg: (st[0] * 180) / Math.PI, phi_deg: (st[1] * 180) / Math.PI });
    }
    st = rk4Step(4, t, st, dt, derivs); t += dt; step++;
  }
  return {
    mode: 'sphend3d', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { L, theta0Deg, phiDot0, Lz: L * L * Math.sin((theta0Deg * Math.PI) / 180) ** 2 * phiDot0 },
    exports: { full: { filename: 'spherical_pendulum_3d.csv', label: 'Full 3D (t,x,y,z)', build: () => ['t,x,y,z,theta_deg,phi_deg', ...rows.map((r) => `${r.t.toFixed(4)},${r.x.toFixed(5)},${r.y.toFixed(5)},${r.z.toFixed(5)},${r.theta_deg.toFixed(2)},${r.phi_deg.toFixed(2)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 23. [3D] Inclined Orbit
 * ========================================================================= */
export function simulateOrbital3D(params) {
  const G = 6.67430e-11, M = Number(params.M) || 5.972e24, r0 = Number(params.r0) || 7.2e6, v0 = Number(params.v0) || 8200;
  const inclDeg = Number(params.incl_deg) || 35, dt = Number(params.dt) || 10, t_end = Number(params.t_end) || 12000;
  if (!(M > 0) || !(r0 > 0)) throw new Error('Require M > 0 and r0 > 0.');
  const totalSteps = checkSteps(t_end, dt);
  const stride = totalSteps > 4000 ? Math.floor(totalSteps / 4000) : 1;
  const inc = (inclDeg * Math.PI) / 180;
  const derivs = (_, st, ds) => {
    const r = Math.hypot(st[0], st[1], st[2]), inv = (-G * M) / Math.max(r ** 3, 1e-18);
    ds[0] = st[3]; ds[1] = st[4]; ds[2] = st[5];
    ds[3] = inv * st[0]; ds[4] = inv * st[1]; ds[5] = inv * st[2];
  };
  let st = [r0, 0, 0, 0, v0 * Math.cos(inc), v0 * Math.sin(inc)], t = 0, step = 0, minR = r0, maxR = r0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalSteps + 2) {
    const r = Math.hypot(st[0], st[1], st[2]);
    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    if (step % stride === 0) rows.push({ t, x: st[0], y: st[1], z: st[2], r, speed: Math.hypot(st[3], st[4], st[5]) });
    st = rk4Step(6, t, st, dt, derivs); t += dt; step++;
  }
  return {
    mode: 'orbital3d', totalSteps: step, rows, plotRows: downsampleRows(rows, 500),
    metrics: { vCirc: Math.sqrt((G * M) / r0), vEsc: Math.sqrt((2 * G * M) / r0), minR, maxR, inclDeg },
    exports: { full: { filename: 'orbital_3d.csv', label: 'Full 3D (t,x,y,z,r,v)', build: () => ['t,x,y,z,r,speed', ...rows.map((r) => `${r.t.toExponential(5)},${r.x.toExponential(5)},${r.y.toExponential(5)},${r.z.toExponential(5)},${r.r.toExponential(5)},${r.speed.toFixed(2)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 24. [3D] Lorenz Attractor
 * ========================================================================= */
export function simulateLorenz3D(params) {
  const sigma = Number(params.sigma) || 10, rho = Number(params.rho) || 28, beta = Number(params.beta) || 2.6667;
  const dt = Number(params.dt) || 0.01, t_end = Number(params.t_end) || 35;
  const totalSteps = checkSteps(t_end, dt);
  const stride = totalSteps > 4000 ? Math.floor(totalSteps / 4000) : 1;
  const derivs = (_, st, ds) => {
    ds[0] = sigma * (st[1] - st[0]); ds[1] = st[0] * (rho - st[2]) - st[1]; ds[2] = st[0] * st[1] - beta * st[2];
  };
  let st = [1, 1, 1], t = 0, step = 0;
  const rows = [];
  while (t <= t_end + 1e-9 * dt && step <= totalSteps + 2) {
    if (step % stride === 0) rows.push({ t, x: st[0], y: st[1], z: st[2] });
    st = rk4Step(3, t, st, dt, derivs); t += dt; step++;
  }
  return {
    mode: 'lorenz3d', totalSteps: step, rows, plotRows: downsampleRows(rows, 1000),
    metrics: { sigma, rho, beta, steps: step },
    exports: { full: { filename: 'lorenz_attractor_3d.csv', label: 'Full 3D (t,x,y,z)', build: () => ['t,x,y,z', ...rows.map((r) => `${r.t.toFixed(4)},${r.x.toFixed(5)},${r.y.toFixed(5)},${r.z.toFixed(5)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 25. [3D] Vibrating Membrane Surface z(x,y)
 * ========================================================================= */
export function simulateMembrane3D(params) {
  const mMode = Math.max(1, Math.min(8, Math.floor(Number(params.m_mode) || 2)));
  const nMode = Math.max(1, Math.min(8, Math.floor(Number(params.n_mode) || 3)));
  const A = Number(params.A) || 1.0;
  const grid = 22, rows = [], zGrid = [];
  for (let i = 0; i <= grid; i++) {
    const x = i / grid, rowArr = [];
    for (let j = 0; j <= grid; j++) {
      const y = j / grid, z = A * Math.sin(mMode * Math.PI * x) * Math.sin(nMode * Math.PI * y);
      rowArr.push({ x, y, z }); rows.push({ x, y, z });
    }
    zGrid.push(rowArr);
  }
  return {
    mode: 'membrane3d', totalSteps: rows.length, rows, zGrid,
    metrics: { mMode, nMode, A, nodalLines: (mMode - 1) + (nMode - 1) },
    exports: { full: { filename: 'membrane_2d_surface.csv', label: 'Full (x, y, z)', build: () => ['x,y,z', ...rows.map((r) => `${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(6)}`)].join('\n') + '\n' } },
  };
}

/* =========================================================================
 * 26. [3D] Hydrogen Orbital Point Cloud
 * ========================================================================= */
export function simulateHydrogen3D(params) {
  const orbital = Number(params.orbital) || 2;
  const nPts = Math.max(200, Math.min(1800, Math.floor(Number(params.n_pts) || 900)));
  const rng = new Rng(0x13579BDF2468ACE0n);
  const prob = (x, y, z) => {
    const r = Math.hypot(x, y, z);
    if (r < 1e-6) return 0;
    const cosTh = z / r;
    if (orbital === 1) return Math.exp(-2 * r);
    if (orbital === 2) return (r * r) * Math.exp(-r) * (cosTh * cosTh);
    const poly = 3 * cosTh * cosTh - 1;
    return (r ** 4) * Math.exp((-2 * r) / 3) * (poly * poly) * 0.004;
  };
  const rMax = orbital === 1 ? 4.5 : orbital === 2 ? 10 : 18;
  const maxP = orbital === 1 ? 1.0 : orbital === 2 ? 0.55 : 1.0;
  const rows = [];
  let tries = 0;
  while (rows.length < nPts && tries < nPts * 80) {
    const x = (rng.uniform01() * 2 - 1) * rMax, y = (rng.uniform01() * 2 - 1) * rMax, z = (rng.uniform01() * 2 - 1) * rMax;
    const p = prob(x, y, z);
    if (rng.uniform01() * maxP < p) rows.push({ x, y, z, r: Math.hypot(x, y, z), prob: p });
    tries++;
  }
  const label = orbital === 1 ? '1s (Sphere)' : orbital === 2 ? '2pz (Dumbbell)' : '3dz² (Donut+Lobes)';
  return {
    mode: 'hydrogen3d', totalSteps: rows.length, rows, plotRows: rows,
    metrics: { label, count: rows.length, rMax },
    exports: { full: { filename: 'hydrogen_orbital_3d.csv', label: 'Point Cloud (x,y,z,prob)', build: () => ['x_a0,y_a0,z_a0,r_a0,prob', ...rows.map((r) => `${r.x.toFixed(4)},${r.y.toFixed(4)},${r.z.toFixed(4)},${r.r.toFixed(4)},${r.prob.toExponential(4)}`)].join('\n') + '\n' } },
  };
}