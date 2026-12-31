import assert from 'node:assert/strict';
import {
  Rng,
  simulateRlc,
  simulateLorentz,
  simulateRcRl,
  simulateProjectile,
  simulatePendulum,
  simulateCooling,
  simulateRlcSweep,
} from '../js/engine.js';
import {
  buildLineChartSvg,
  buildDualYChartSvg,
  build3DTrajectorySvg,
} from '../js/charts.js';

// Also test round-trip feeding into Lab Analyzer!
import { parseLabText, runFullAnalysis } from '../../analyzer/js/analyzer.js';

function approx(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ~${b}`);
}

// 0. Check BigInt Xorshift64* RNG produces values in [0, 1)
const rng = new Rng();
for (let i = 0; i < 100; i++) {
  const u = rng.uniform01();
  assert.ok(u >= 0 && u < 1, 'RNG uniform out of range');
}

// 1. RLC AC
const rlc = simulateRlc({
  R: 100, L: 0.1, C: 1e-4, V0: 10, freq: 5, waveform: 1,
  h: 0.001, t_end: 0.6, t_start: 0, export_end: 0.6, stride: 1, noise_v: 0, adc_bits: 0,
});
assert.equal(rlc.rows.length, 601);
approx(rlc.metrics.f_res, 50.3292, 0.05, 'RLC f0');
approx(rlc.metrics.e_in, rlc.metrics.heat_r + rlc.metrics.e_lc_end, 0.02, 'RLC energy conservation');
const rlcDualSvg = buildDualYChartSvg({
  title: 'RLC', xlabel: 't', y1label: 'V', y2label: 'I',
  points1: rlc.plotRows.map((r) => ({ x: r.t, y: r.v_source })),
  points2: rlc.plotRows.map((r) => ({ x: r.t, y: r.i })),
});
assert.ok(rlcDualSvg.includes('<svg') && !rlcDualSvg.includes('NaN'));
const rlcAnalyzed = runFullAnalysis(parseLabText(rlc.exports.tvi.build()));
assert.ok(rlcAnalyzed && rlcAnalyzed.elec.has_y2, 'RLC tvi must parse as Dual-Y in Lab Analyzer');
console.log('[OK] RLC AC         | rows=' + rlc.rows.length + ' | f0=' + rlc.metrics.f_res.toFixed(2) + ' Hz | E_err=' + rlc.metrics.energyErr.toExponential(2) + ' J');

// 2. Lorentz 3D (pure B field conserves KE)
const lor = simulateLorentz({
  q: 1.602e-19, m: 1.673e-27,
  Ex: 0, Ey: 0, Ez: 0, Bx: 0, By: 0, Bz: 0.05,
  x0: 0, y0: 0, z0: 0, vx0: 1e5, vy0: 0, vz0: 2e4,
  h: 5e-9, t_end: 3e-6,
});
approx(lor.metrics.keEnd, lor.metrics.ke0, lor.metrics.ke0 * 1e-4, 'Lorentz pure-B KE conservation');
const lorSvg = build3DTrajectorySvg(lor.plotRows, 38, 24);
assert.ok(lorSvg.includes('<svg') && !lorSvg.includes('NaN'));
console.log('[OK] Lorentz 3D     | rows=' + lor.rows.length + ' | fc=' + lor.metrics.cyclotronFreq.toExponential(3) + ' Hz');

// 3. RC Charging -> Lab Analyzer exponential fit
const rc = simulateRcRl({ type: 1, R: 1000, lc: 1e-4, Vs: 10, y0: 0, h: 0.001, t_end: 0.5, noise: 0 });
approx(rc.metrics.tau, 0.1, 1e-9, 'RC tau');
const rcAnalyzed = runFullAnalysis(parseLabText(rc.exports.main.build()));
assert.equal(rcAnalyzed.bestModel, 'exponential', 'RC output must fit Exponential in Lab Analyzer');
approx(-1 / rcAnalyzed.expf.b, 0.1, 0.002, 'Lab Analyzer recovers tau=0.1s');
console.log('[OK] RC/RL          | rows=' + rc.rows.length + ' | tau=' + rc.metrics.tau + ' s | recovered=' + (-1 / rcAnalyzed.expf.b).toFixed(4) + ' s');

// 4. Projectile with drag
const proj = simulateProjectile({ m: 0.5, v0: 25, angle_deg: 45, y0: 0, drag_mode: 2, drag: 0.02, h: 0.005, t_end: 5 });
assert.ok(proj.metrics.rangeX < proj.metrics.idealRange, 'Drag must reduce range');
console.log('[OK] Projectile     | rows=' + proj.rows.length + ' | range=' + proj.metrics.rangeX.toFixed(2) + ' m (ideal ' + proj.metrics.idealRange.toFixed(2) + ' m)');

// 5. Pendulum
const pend = simulatePendulum({ L: 1.0, m: 1.0, b: 0.08, theta0_deg: 30, omega0: 0, h: 0.005, t_end: 10 });
approx(pend.metrics.T0, 2 * Math.PI / Math.sqrt(9.81), 1e-5, 'Pendulum T0');
const pendSvg = buildLineChartSvg({
  title: 'Pendulum', xlabel: 't', ylabel: 'theta',
  series: [{ label: 'theta', colorKey: 'c1', points: pend.plotRows.map((r) => ({ x: r.t, y: r.theta_deg })) }],
});
assert.ok(pendSvg.includes('<svg') && !pendSvg.includes('NaN'));
console.log('[OK] Pendulum       | rows=' + pend.rows.length + ' | T0=' + pend.metrics.T0.toFixed(3) + ' s | regime=' + pend.metrics.regime);

// 6. Newton Cooling -> Lab Analyzer exponential fit
const cool = simulateCooling({ T0: 90, T_env: 25, k: 0.025, h: 0.5, t_end: 120, noise: 0 });
const coolAnalyzed = runFullAnalysis(parseLabText(cool.exports.main.build()));
assert.equal(coolAnalyzed.bestModel, 'exponential', 'Cooling output must fit Exponential');
approx(-coolAnalyzed.expf.b, 0.025, 0.001, 'Lab Analyzer recovers k=0.025');
console.log('[OK] Cooling        | rows=' + cool.rows.length + ' | halfLife=' + cool.metrics.halfLife.toFixed(2) + ' s | recovered k=' + (-coolAnalyzed.expf.b).toFixed(4));

// 7. RLC Frequency Sweep
const sweep = simulateRlcSweep({ R: 100, L: 0.1, C: 1e-4, V0: 10, f_start: 5, f_end: 120, f_step: 1 });
approx(sweep.metrics.f0, 50.3292, 0.05, 'Sweep f0');
console.log('[OK] Freq Sweep     | rows=' + sweep.rows.length + ' | f0=' + sweep.metrics.f0.toFixed(2) + ' Hz | Q=' + sweep.metrics.qFactor.toFixed(2));

console.log('\nAll 7 simulator modes + Lab Analyzer integration checks passed!');
