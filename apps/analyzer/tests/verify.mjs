import assert from 'node:assert/strict';
import {
  parseLabText,
  runFullAnalysis,
  computeBoundedIntegral,
  buildCalculusCsv,
} from '../js/analyzer.js';
import {
  buildSingleYPlotSvg,
  buildDualYPlotSvg,
  buildResidualPlotSvg,
  buildDerivativePlotSvg,
  buildPowerTriangleSvg,
  buildInstPowerSvg,
} from '../js/plotter.js';
import { SAMPLE_DATASETS } from '../js/samples.js';

function approx(a, b, tol = 1e-4, msg = '') {
  const diff = Math.abs(a - b);
  assert.ok(diff <= tol, `${msg}: expected ~${b}, got ${a} (diff=${diff})`);
}

for (const sample of SAMPLE_DATASETS) {
  const ds = parseLabText(sample.csv);
  assert.ok(ds.x.length >= 3, `Sample ${sample.id} should have >= 3 points`);
  const analysis = runFullAnalysis(ds, 'auto');
  assert.ok(analysis, `Analysis failed for ${sample.id}`);

  // Verify SVG generation produces valid-looking XML strings without NaN/undefined
  const singleSvg = buildSingleYPlotSvg(ds, analysis, { showArea: true });
  assert.ok(singleSvg.includes('<svg') && singleSvg.includes('</svg>'), `Single SVG invalid for ${sample.id}`);
  assert.ok(!singleSvg.includes('NaN'), `NaN found in single SVG for ${sample.id}`);

  const residSvg = buildResidualPlotSvg(ds, analysis);
  assert.ok(residSvg.includes('<svg') && !residSvg.includes('NaN'), `Resid SVG invalid for ${sample.id}`);

  const derivSvg = buildDerivativePlotSvg(ds, analysis);
  assert.ok(derivSvg.includes('<svg') && !derivSvg.includes('NaN'), `Deriv SVG invalid for ${sample.id}`);

  if (ds.hasY2) {
    const dualSvg = buildDualYPlotSvg(ds);
    assert.ok(dualSvg.includes('<svg') && !dualSvg.includes('NaN'), `Dual SVG invalid for ${sample.id}`);
    const triSvg = buildPowerTriangleSvg(analysis.elec);
    assert.ok(triSvg.includes('<svg') && !triSvg.includes('NaN'), `Power Triangle SVG invalid for ${sample.id}`);
    const pwrSvg = buildInstPowerSvg(ds, analysis);
    assert.ok(pwrSvg.includes('<svg') && !pwrSvg.includes('NaN'), `Inst Power SVG invalid for ${sample.id}`);
  }

  const csvOut = buildCalculusCsv(ds, analysis);
  assert.ok(csvOut.split('\n').length >= ds.x.length + 1, `CSV export row count mismatch for ${sample.id}`);

  const bounded = computeBoundedIntegral(ds, analysis.stats.min_x, analysis.stats.max_x, analysis, analysis.activeModel);
  approx(bounded.measuredArea, analysis.calculus.totalIntegralY, 1e-4, `Integral mismatch on ${sample.id}`);

  console.log(
    `[OK] ${sample.id.padEnd(12)} | n=${String(ds.x.length).padStart(2)} | best=${analysis.bestModel.padEnd(11)} | R2=${analysis.stats.r_squared.toFixed(4)} | intY=${analysis.calculus.totalIntegralY.toFixed(4)} | cat=${ds.meta.category}`
  );
}

// Specific physics & electrical assertions
const vt = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'vt-motion').csv));
assert.equal(vt.bestModel, 'linear', 'v-t sample should select Linear');
approx(vt.stats.slope_m, 2.0, 0.05, 'v-t acceleration should be ~2 m/s^2');
approx(vt.stats.intercept_c, 1.2, 0.08, 'v-t v0 should be ~1.2 m/s');
approx(vt.calculus.totalIntegralY, 31.0, 0.4, 'v-t displacement should be ~31 m');
assert.equal(vt.physicsCtx.key, 'v-t');

const fx = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'fx-spring').csv));
assert.equal(fx.bestModel, 'linear', 'F-x sample should select Linear');
approx(fx.stats.slope_m, 25.0, 0.3, 'F-x spring constant k should be ~25 N/m');
approx(fx.calculus.totalIntegralY, 0.5, 0.02, 'F-x work should be ~0.5 J');
assert.equal(fx.physicsCtx.key, 'F-x');

const vi = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'vi-ohm').csv));
assert.equal(vi.bestModel, 'linear', 'V-I sample should select Linear');
approx(vi.stats.slope_m, 10.0, 0.2, 'V-I resistance R should be ~10 Ohm');

const xt = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'xt-accel').csv));
assert.equal(xt.bestModel, 'quadratic', 'x-t sample should select Quadratic');
assert.ok(xt.quad.r_squared > 0.9999, 'Quadratic R2 should be > 0.9999');

const rc = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'rc-charge').csv));
assert.equal(rc.bestModel, 'exponential', 'RC sample should select Exponential');
assert.ok(rc.expf.r_squared_y > 0.999, 'Exponential R2 should be > 0.999');

const ac = runFullAnalysis(parseLabText(SAMPLE_DATASETS.find((s) => s.id === 'ac-rlc-dual').csv));
assert.equal(ac.bestModel, 'sinusoidal', 'AC Dual-Y sample should select Sinusoidal');
approx(ac.elec.freq_est_hz, 50.0, 0.5, 'AC frequency should be ~50 Hz');
approx(ac.elec.v_rms, 12 / Math.sqrt(2), 0.15, 'AC V_rms should be ~8.485 V');
approx(ac.elec.i_rms, 0.24 / Math.sqrt(2), 0.01, 'AC I_rms should be ~0.1697 A');
approx(ac.elec.power_factor, Math.cos(36.87 * Math.PI / 180), 0.02, 'AC PF should be ~0.8');
approx(ac.elec.phase_diff_deg, 36.87, 1.5, 'AC phase diff should be ~36.87 deg');
approx(ac.elec.z_mag_ohm, 50.0, 1.0, 'AC |Z| should be ~50 Ohm');

// Test space-separated & tab-separated & comments
const mixed = parseLabText('# comment line\n; another\nI V\n0.1\t1.0\n0.2 2.0\n0.3,3.0\n0.4 4.0');
assert.equal(mixed.x.length, 4);
assert.equal(mixed.meta.col1_raw, 'I');
assert.equal(mixed.meta.col2_raw, 'V');

console.log('\nAll analyzer & plotter assertions passed!');
