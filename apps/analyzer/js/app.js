/* =========================================================================
 * app.js - Main Interactive Controller for Lab Analyzer Web App
 * ========================================================================= */

import {
  FitModelType,
  parseLabText,
  rowsToDataset,
  runFullAnalysis,
  computeBoundedIntegral,
  formatSig,
  formatFixed,
  formatModelEquation,
  getModelR2,
  getModelResidualSD,
  buildAutoSummary,
  buildCalculusCsv,
} from './analyzer.js';
import {
  buildSingleYPlotSvg,
  buildDualYPlotSvg,
  buildResidualPlotSvg,
  buildDerivativePlotSvg,
  buildPowerTriangleSvg,
  buildInstPowerSvg,
  escapeXml,
  downloadBlob,
  exportSvgAsPng,
} from './plotter.js';
import { SAMPLE_DATASETS } from './samples.js';
import { I18N } from './i18n.js';

const STORAGE_KEY_SESSIONS = 'lab_analyzer_sessions_v1';
const STORAGE_KEY_PREFS = 'lab_analyzer_prefs_v1';

const state = {
  lang: 'th',
  theme: 'light',
  activeTab: 'overview',
  sampleGroupFilter: 'all',
  modelChoice: 'auto',
  showArea: true,
  connectPoints: false,
  showPointLabels: false,
  showResiduals: false,
  showY2Col: false,
  col1_raw: 't',
  col2_raw: 'vel',
  col3_raw: '',
  customTitle: '',
  rows: [],
  boundA: null,
  boundB: null,
  lastDataset: null,
  lastAnalysis: null,
  simMeta: null,
  report: {
    title: '',
    student: '',
    group: '',
    date: new Date().toISOString().slice(0, 10),
    objective: '',
    conclusion: '',
    conclusionEdited: false,
  },
};

const $ = (id) => document.getElementById(id);

function t(key) {
  return I18N[state.lang]?.[key] ?? I18N.en[key] ?? key;
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 2400);
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFS);
    if (raw) {
      const prefs = JSON.parse(raw);
      if (prefs.lang === 'en' || prefs.lang === 'th') state.lang = prefs.lang;
      if (prefs.theme === 'dark' || prefs.theme === 'light') state.theme = prefs.theme;
    }
  } catch {}
}

function savePrefs() {
  try {
    localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify({ lang: state.lang, theme: state.theme }));
  } catch {}
}

function applyThemeAndLang() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.documentElement.setAttribute('lang', state.lang);
  $('btnTheme').textContent = state.theme === 'dark' ? '☀️' : '🌙';
  $('btnLang').textContent = state.lang.toUpperCase();

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
}

function setActiveTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabId}`);
  });
  renderAll();
}

function openModal(id) {
  $(id).classList.add('open');
}

function closeModal(id) {
  $(id).classList.remove('open');
}

function formatSimMetaText(simMeta) {
  if (!simMeta) return '';
  const bits = [];
  if (simMeta.source) bits.push(simMeta.source);
  if (simMeta.model) bits.push(simMeta.model);
  if (simMeta.solver) bits.push(`Solver: ${simMeta.solver}`);
  if (simMeta.filename) bits.push(simMeta.filename);
  if (simMeta.params && typeof simMeta.params === 'object') {
    const pStr = Object.entries(simMeta.params)
      .filter(([k]) => !['source', 'sim_source', 'app', 'model', 'mode', 'sim_mode', 'experiment', 'solver', 'method', 'integrator'].includes(k))
      .slice(0, 6)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    if (pStr) bits.push(pStr);
  }
  return bits.join(' · ');
}

function renderSimBanner() {
  const host = $('eqBannerSlot');
  if (!host) return;
  let banner = $('simSourceBanner');
  if (!state.simMeta) {
    if (banner) banner.remove();
    return;
  }
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'simSourceBanner';
    banner.className = 'notice-banner';
    banner.style.marginBottom = '10px';
    host.parentNode.insertBefore(banner, host);
  }
  const detail = formatSimMetaText(state.simMeta);
  const ts = state.simMeta.importedAt ? ` · ${new Date(state.simMeta.importedAt).toLocaleTimeString()}` : '';
  banner.innerHTML = `
    <div>
      <h4>🧪 ${escapeXml(t('simSourceBadge'))}${ts ? `<span style="font-weight:400;opacity:0.8">${escapeXml(ts)}</span>` : ''}</h4>
      <p style="margin:0">${escapeXml(detail || 'Imported simulation dataset')}</p>
    </div>
    <button class="btn btn-sm" id="btnClearSimMeta">${escapeXml(t('clearSimMeta'))}</button>
  `;
  $('btnClearSimMeta')?.addEventListener('click', () => {
    state.simMeta = null;
    renderSimBanner();
  });
}

function loadCsvString(csvText, resetBounds = true, labelToast = null, simMetaOverride = null) {
  const parsed = parseLabText(csvText);
  state.col1_raw = parsed.meta.col1_raw;
  state.col2_raw = parsed.meta.col2_raw;
  state.col3_raw = parsed.hasY2 ? (parsed.meta.col3_raw || 'y2') : '';
  state.showY2Col = parsed.hasY2;
  state.customTitle = '';
  state.rows = parsed.x.map((xv, i) => ({
    x: String(xv),
    y: String(parsed.y[i]),
    y2: parsed.hasY2 ? String(parsed.y2[i]) : '',
  }));
  if (resetBounds) {
    state.boundA = null;
    state.boundB = null;
  }
  state.report.conclusionEdited = false;
  state.report.title = '';

  if (simMetaOverride) {
    state.simMeta = { ...simMetaOverride, importedAt: Date.now() };
  } else if (parsed.simMeta?.isSimulation) {
    state.simMeta = { ...parsed.simMeta, importedAt: Date.now() };
  } else if (resetBounds) {
    state.simMeta = null;
  }

  $('col1Input').value = state.col1_raw;
  $('col2Input').value = state.col2_raw;
  $('col3Input').value = state.col3_raw;
  $('customTitleInput').value = '';

  renderDataTable();
  renderAll();
  renderSimBanner();
  if (labelToast) showToast(labelToast);
}

/* =========================================================================
 * Editable Data Table Renderer
 * ========================================================================= */
function renderDataTable() {
  const tbody = $('dataTableBody');
  const showY2 = state.showY2Col || Boolean(state.col3_raw);
  $('thX').textContent = state.col1_raw || 'x';
  $('thY').textContent = state.col2_raw || 'y';
  $('thY2').textContent = state.col3_raw || 'y2';
  $('thY2').style.display = showY2 ? '' : 'none';

  const frag = document.createDocumentFragment();
  state.rows.forEach((row, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="row-num">${idx + 1}</td>
      <td><input type="text" inputmode="decimal" data-idx="${idx}" data-col="x" value="${escapeXml(row.x)}"></td>
      <td><input type="text" inputmode="decimal" data-idx="${idx}" data-col="y" value="${escapeXml(row.y)}"></td>
      ${showY2 ? `<td><input type="text" inputmode="decimal" data-idx="${idx}" data-col="y2" value="${escapeXml(row.y2 ?? '')}"></td>` : ''}
      <td><button class="del-row-btn" data-del="${idx}" title="Delete row">×</button></td>
    `;
    frag.appendChild(tr);
  });
  tbody.innerHTML = '';
  tbody.appendChild(frag);
}

/* =========================================================================
 * Main Render Pipeline
 * ========================================================================= */
function renderAll() {
  const ds = rowsToDataset(state.rows, {
    col1_raw: state.col1_raw,
    col2_raw: state.col2_raw,
    col3_raw: state.showY2Col ? (state.col3_raw || 'y2') : '',
    customTitle: state.customTitle,
  });
  const analysis = runFullAnalysis(ds, state.modelChoice);

  state.lastDataset = ds;
  state.lastAnalysis = analysis;

  $('pointCountBadge').textContent = `${ds.x.length} ${t('points')}`;
  $('elecBadge').textContent = ds.hasY2 ? '2CH' : '1CH';

  const pill = $('datasetModePill');
  pill.textContent = ds.hasY2 ? t('dualYActive') : t('singleYActive');
  pill.classList.toggle('dual', ds.hasY2);

  if (!analysis) {
    renderEmptyStates();
    renderSimBanner();
    return;
  }

  if (state.boundA === null || !Number.isFinite(state.boundA)) state.boundA = analysis.stats.min_x;
  if (state.boundB === null || !Number.isFinite(state.boundB)) state.boundB = analysis.stats.max_x;

  const bounded = computeBoundedIntegral(ds, state.boundA, state.boundB, analysis, analysis.activeModel);

  document.querySelectorAll('#modelPills .pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.model === state.modelChoice);
  });

  renderOverview(ds, analysis, bounded);
  renderSimBanner();
  renderPhysicsTab(ds, analysis, bounded);
  renderLaserTab(ds, analysis);
  renderElectricalTab(ds, analysis);
  renderReportTab(ds, analysis);
  renderPrintReport(ds, analysis, bounded);
}

function renderEmptyStates() {
  const msg = `<div class="empty-state"><h3>${t('needMorePoints')}</h3><p>Tip: Click "${t('loadSample')}" to try a Physics, Laser, or Electrical dataset instantly.</p></div>`;
  $('overviewKpis').innerHTML = '';
  $('eqBannerSlot').innerHTML = '';
  $('mainPlotContainer').innerHTML = msg;
  $('overviewDualYCard').style.display = 'none';
  $('overviewResidWrap').style.display = 'none';
  $('physicsContent').innerHTML = `<div class="card">${msg}</div>`;
  $('laserContent').innerHTML = `<div class="card">${msg}</div>`;
  $('electricalContent').innerHTML = `<div class="card">${msg}</div>`;
  $('calculusTableWrap').innerHTML = msg;
}

function renderOverview(ds, analysis, bounded) {
  const { stats, quad, expf, sinef, gaussf, bestModel, activeModel, calculus, physicsCtx } = analysis;
  const r2 = getModelR2(activeModel, stats, quad, expf, sinef, gaussf);
  const resSd = getModelResidualSD(activeModel, stats, quad, expf, sinef, gaussf);
  const eq = formatModelEquation(activeModel, stats, quad, expf, sinef, gaussf);

  const modelLabels = {
    linear: state.lang === 'th' ? 'เชิงเส้น (Linear)' : 'Linear',
    quadratic: state.lang === 'th' ? 'กำลังสอง (Quadratic)' : 'Quadratic',
    exponential: state.lang === 'th' ? 'เอ็กซ์โปเนนเชียล (Exponential)' : 'Exponential',
    gaussian: state.lang === 'th' ? 'เกาส์เซียน (Gaussian)' : 'Gaussian',
    sinusoidal: state.lang === 'th' ? 'ไซน์ (Sinusoidal)' : 'Sinusoidal',
  };

  $('plotCardTitle').textContent = ds.meta.title;
  $('plotAxesSubtitle').textContent = ds.hasY2
    ? `X = ${ds.meta.xlabel}  |  Y1 = ${ds.meta.ylabel}  |  Y2 = ${ds.meta.y2label}`
    : `X = ${ds.meta.xlabel}  |  Y = ${ds.meta.ylabel}`;
  $('detectedMetaHint').textContent = `${t('bestFitBadge')}: ${modelLabels[bestModel]}`;

  $('overviewKpis').innerHTML = `
    <div class="kpi-card blue">
      <div class="kpi-label">${t('slopeLabel')} (Linear)</div>
      <div class="kpi-value">${formatSig(stats.slope_m, 5)}</div>
      <div class="kpi-sub">± ${formatSig(stats.err_m, 3)} ${escapeXml(physicsCtx.slopeUnit)}</div>
    </div>
    <div class="kpi-card red">
      <div class="kpi-label">R² (${escapeXml(modelLabels[activeModel])})</div>
      <div class="kpi-value">${formatFixed(r2, 5)}</div>
      <div class="kpi-sub">Res SD = ${formatSig(resSd, 4)}</div>
    </div>
    <div class="kpi-card green">
      <div class="kpi-label">${t('areaLabel')} (∫y dx)</div>
      <div class="kpi-value">${formatSig(calculus.totalIntegralY, 5)}</div>
      <div class="kpi-sub">${escapeXml(physicsCtx.areaUnit)}</div>
    </div>
    <div class="kpi-card purple">
      <div class="kpi-label">${t('interceptLabel')} (c)</div>
      <div class="kpi-value">${formatSig(stats.intercept_c, 5)}</div>
      <div class="kpi-sub">± ${formatSig(stats.err_c, 3)} ${escapeXml(physicsCtx.interceptUnit)}</div>
    </div>
  `;

  $('eqBannerSlot').innerHTML = `
    <div class="eq-banner">
      <div>
        <div style="font-size:11px;font-weight:700;color:var(--text-subtle);text-transform:uppercase">${t('equationLabel')} — ${escapeXml(modelLabels[activeModel])}</div>
        <div class="eq-text">${escapeXml(eq)}</div>
      </div>
      <div class="eq-meta">n = ${stats.n} &nbsp;|&nbsp; R² = ${formatFixed(r2, 6)} &nbsp;|&nbsp; Best: <strong>${escapeXml(modelLabels[bestModel])}</strong></div>
    </div>
  `;

  const mainSvg = buildSingleYPlotSvg(ds, analysis, {
    theme: state.theme,
    standalone: false,
    showArea: state.showArea,
    connectPoints: state.connectPoints,
    showPointLabels: state.showPointLabels,
    bounded,
    activeModel,
  });
  $('mainPlotContainer').innerHTML = mainSvg;
  attachPlotHover($('mainPlotContainer'), ds, analysis);

  $('overviewResidWrap').style.display = state.showResiduals ? 'block' : 'none';
  if (state.showResiduals) {
    $('overviewResidContainer').innerHTML = buildResidualPlotSvg(ds, analysis, state.theme);
  }

  $('btnExportDualSvg').style.display = ds.hasY2 ? 'inline-flex' : 'none';
  $('overviewDualYCard').style.display = ds.hasY2 ? 'block' : 'none';
  if (ds.hasY2) {
    $('dualYSub').textContent = `Left (Blue): ${ds.meta.ylabel}  |  Right (Orange): ${ds.meta.y2label}`;
    $('overviewDualYContainer').innerHTML = buildDualYPlotSvg(ds, { theme: state.theme, standalone: false });
  }
}

function attachPlotHover(container, ds, analysis) {
  const svg = container.querySelector('svg');
  const tooltip = $('plotTooltip');
  if (!svg || !tooltip) return;

  const minX = Number(svg.dataset.minx);
  const maxX = Number(svg.dataset.maxx);
  const minY = Number(svg.dataset.miny);
  const maxY = Number(svg.dataset.maxy);
  const padL = Number(svg.dataset.padl);
  const padT = Number(svg.dataset.padt);
  const plotW = Number(svg.dataset.plotw);
  const plotH = Number(svg.dataset.ploth);
  const chGroup = svg.querySelector('.plot-crosshair');
  const chLine = svg.querySelector('.ch-v');
  const chDot = svg.querySelector('.ch-dot');

  const rows = analysis.calculus.rows;

  svg.addEventListener('mousemove', (e) => {
    const rect = svg.getBoundingClientRect();
    const viewW = svg.viewBox.baseVal.width;
    const viewH = svg.viewBox.baseVal.height;
    const sx = ((e.clientX - rect.left) / rect.width) * viewW;
    const sy = ((e.clientY - rect.top) / rect.height) * viewH;

    if (sx < padL || sx > padL + plotW || sy < padT || sy > padT + plotH) {
      tooltip.style.display = 'none';
      if (chGroup) chGroup.style.display = 'none';
      return;
    }

    const dataX = minX + ((sx - padL) / plotW) * (maxX - minX);
    let nearest = rows[0];
    let bestDist = Infinity;
    for (const r of rows) {
      const d = Math.abs(r.x - dataX);
      if (d < bestDist) {
        bestDist = d;
        nearest = r;
      }
    }

    const px = padL + ((nearest.x - minX) / (maxX - minX)) * plotW;
    const py = padT + plotH - ((nearest.y - minY) / (maxY - minY)) * plotH;

    if (chGroup && chLine && chDot) {
      chGroup.style.display = '';
      chLine.setAttribute('x1', px);
      chLine.setAttribute('x2', px);
      chDot.setAttribute('cx', px);
      chDot.setAttribute('cy', py);
    }

    tooltip.innerHTML = [
      `<strong>#${nearest.i + 1}</strong>`,
      `x = ${formatSig(nearest.x, 5)}`,
      `y = ${formatSig(nearest.y, 5)}`,
      nearest.y2 !== null ? `y₂ = ${formatSig(nearest.y2, 5)}` : '',
      `ŷ = ${formatSig(nearest.y_best_fit, 5)}`,
      `res = ${formatSig(nearest.residual_best, 4)}`,
      `dy/dx = ${formatSig(nearest.dy_dx, 4)}`,
      `∫y dx = ${formatSig(nearest.cum_integral_y, 5)}`,
    ].filter(Boolean).join('<br>');

    tooltip.style.display = 'block';
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const flip = localX > rect.width * 0.68;
    tooltip.style.left = flip ? `${localX - tooltip.offsetWidth - 14}px` : `${localX + 14}px`;
    tooltip.style.top = `${Math.max(8, localY - 24)}px`;
  });

  svg.addEventListener('mouseleave', () => {
    tooltip.style.display = 'none';
    if (chGroup) chGroup.style.display = 'none';
  });
}

/* =========================================================================
 * TAB 2: Physics, Curve Fitting & Calculus
 * ========================================================================= */
function renderPhysicsTab(ds, analysis, bounded) {
  const { stats, quad, expf, sinef, gaussf, bestModel, activeModel, calculus, physicsCtx } = analysis;
  const th = state.lang === 'th';

  const models = [
    {
      id: FitModelType.LINEAR,
      name: th ? 'เชิงเส้น (Linear)' : 'Linear',
      valid: true,
      r2: stats.r_squared,
      resSd: stats.residual_sd,
      eq: formatModelEquation(FitModelType.LINEAR, stats, quad, expf, sinef, gaussf),
      extra: `m = ${formatSig(stats.slope_m, 4)} ± ${formatSig(stats.err_m, 2)}<br>c = ${formatSig(stats.intercept_c, 4)} ± ${formatSig(stats.err_c, 2)}`,
    },
    {
      id: FitModelType.QUADRATIC,
      name: th ? 'กำลังสอง (Quadratic)' : 'Quadratic',
      valid: quad.valid,
      r2: quad.r_squared,
      resSd: quad.residual_sd,
      eq: formatModelEquation(FitModelType.QUADRATIC, stats, quad, expf, sinef, gaussf),
      extra: quad.valid ? `a = ${formatSig(quad.a, 4)}<br>b = ${formatSig(quad.b, 4)}, c = ${formatSig(quad.c, 4)}` : 'Need ≥ 4 points',
    },
    {
      id: FitModelType.EXPONENTIAL,
      name: th ? 'เอ็กซ์โปเนนเชียล (Exp)' : 'Exponential',
      valid: expf.valid,
      r2: expf.r_squared_y,
      resSd: expf.residual_sd_y,
      eq: formatModelEquation(FitModelType.EXPONENTIAL, stats, quad, expf, sinef, gaussf),
      extra: expf.valid
        ? `R²(ln|y−C|) = ${formatFixed(expf.r_squared_log, 4)}<br>Used ${expf.used_points}/${stats.n} pts`
        : 'Need ≥ 3 valid points',
    },
    {
      id: FitModelType.GAUSSIAN,
      name: th ? 'เกาส์เซียน (Gaussian)' : 'Gaussian',
      valid: Boolean(gaussf?.valid),
      r2: gaussf?.r_squared ?? -Infinity,
      resSd: gaussf?.residual_sd ?? NaN,
      eq: formatModelEquation(FitModelType.GAUSSIAN, stats, quad, expf, sinef, gaussf),
      extra: gaussf?.valid
        ? `x₀ = ${formatSig(gaussf.x0, 4)}, σ = ${formatSig(gaussf.sigma, 4)}<br>FWHM = ${formatSig(gaussf.fwhm, 4)}, y₀ = ${formatSig(gaussf.y0, 3)}`
        : 'Need ≥ 5 peak pts',
    },
    {
      id: FitModelType.SINUSOIDAL,
      name: th ? 'ไซน์ (Sinusoidal)' : 'Sinusoidal',
      valid: sinef.valid,
      r2: sinef.r_squared,
      resSd: sinef.residual_sd,
      eq: formatModelEquation(FitModelType.SINUSOIDAL, stats, quad, expf, sinef, gaussf),
      extra: sinef.valid
        ? `f = ${formatSig(sinef.freq_hz, 4)} Hz, φ = ${formatFixed(sinef.phase_deg, 1)}°<br>A = ${formatSig(sinef.A, 4)}, C = ${formatSig(sinef.offset_c, 4)}`
        : 'Need ≥ 12 periodic pts',
    },
  ];

  const html = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🧭 ${t('physMeaningTitle')}</h2>
          <p class="card-subtitle">${escapeXml(ds.meta.title)} &nbsp;·&nbsp; <code>${escapeXml(physicsCtx.formula)}</code></p>
        </div>
      </div>
      <div class="phys-grid">
        <div class="phys-box slope">
          <div class="phys-k">${th ? 'ความชัน (Slope m)' : 'Slope (m)'}</div>
          <div class="phys-v">${escapeXml(th ? physicsCtx.slopeLabelTh : physicsCtx.slopeLabelEn)}</div>
          <div class="phys-num">${formatSig(stats.slope_m, 5)} ± ${formatSig(stats.err_m, 3)} ${escapeXml(physicsCtx.slopeUnit)}</div>
        </div>
        <div class="phys-box intercept">
          <div class="phys-k">${th ? 'จุดตัดแกน Y (Intercept c)' : 'Y-Intercept (c)'}</div>
          <div class="phys-v">${escapeXml(th ? physicsCtx.interceptLabelTh : physicsCtx.interceptLabelEn)}</div>
          <div class="phys-num">${formatSig(stats.intercept_c, 5)} ± ${formatSig(stats.err_c, 3)} ${escapeXml(physicsCtx.interceptUnit)}</div>
        </div>
        <div class="phys-box area">
          <div class="phys-k">${th ? 'พื้นที่ใต้กราฟ (Integral ∫y dx)' : 'Area Under Curve (∫y dx)'}</div>
          <div class="phys-v">${escapeXml(th ? physicsCtx.areaLabelTh : physicsCtx.areaLabelEn)}</div>
          <div class="phys-num">${formatSig(calculus.totalIntegralY, 6)} ${escapeXml(physicsCtx.areaUnit)}</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">📈 ${t('modelCompareTitle')}</h2>
          <p class="card-subtitle">${th ? 'คำนวณครบทั้ง 5 โมเดลและเลือกอัตโนมัติตามเกณฑ์ในโค้ด' : 'All 5 regression models computed with automatic best-fit selection'}</p>
        </div>
      </div>
      <div class="model-grid">
        ${models.map((m) => `
          <div class="model-card ${activeModel === m.id ? 'active' : ''} ${bestModel === m.id ? 'best' : ''}">
            <div>
              <div class="model-name">
                <span>${m.name}</span>
                ${bestModel === m.id ? `<span class="badge-best">BEST</span>` : ''}
              </div>
              <div class="model-eq" style="margin-top:6px">${escapeXml(m.eq)}</div>
              <div class="model-metrics" style="margin-top:6px">
                <div>R² = <strong>${m.valid ? formatFixed(m.r2, 6) : 'N/A'}</strong></div>
                <div>Res SD = ${m.valid ? formatSig(m.resSd, 4) : 'N/A'}</div>
                <div>${m.extra}</div>
              </div>
            </div>
            <button class="btn btn-sm ${activeModel === m.id ? 'btn-primary' : ''}" data-pick-model="${m.id}" ${!m.valid ? 'disabled' : ''}>
              ${activeModel === m.id ? t('selected') : t('selectForPlot')}
            </button>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">∫ ${t('integralCalcTitle')}</h2>
          <p class="card-subtitle">${th ? 'กำหนดช่วง [a, b] เพื่อคำนวณพื้นที่ใต้กราฟเฉพาะช่วง (อัปเดตแรเงาบนกราฟหลักอัตโนมัติ)' : 'Adjust bounds [a, b] to integrate a specific interval (also updates shading on the main plot)'}</p>
        </div>
      </div>
      <div class="bound-controls">
        <div class="bound-field">
          <label>${t('lowerBound')}</label>
          <input class="input" type="number" step="any" id="boundAInput" value="${state.boundA}">
        </div>
        <div class="bound-field">
          <label>${t('upperBound')}</label>
          <input class="input" type="number" step="any" id="boundBInput" value="${state.boundB}">
        </div>
        <button class="btn btn-primary btn-sm" id="btnApplyBounds">${th ? 'คำนวณช่วงนี้' : 'Apply Bounds'}</button>
        <button class="btn btn-sm" id="btnResetBounds">${t('resetBounds')}</button>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card green">
          <div class="kpi-label">${t('measuredArea')}</div>
          <div class="kpi-value">${formatSig(bounded.measuredArea, 6)}</div>
          <div class="kpi-sub">${escapeXml(physicsCtx.areaUnit)}</div>
        </div>
        <div class="kpi-card blue">
          <div class="kpi-label">${t('modelArea')}</div>
          <div class="kpi-value">${formatSig(bounded.modelArea, 6)}</div>
          <div class="kpi-sub">${escapeXml(physicsCtx.areaUnit)}</div>
        </div>
        <div class="kpi-card teal">
          <div class="kpi-label">${t('absArea')}</div>
          <div class="kpi-value">${formatSig(bounded.absArea, 6)}</div>
          <div class="kpi-sub">${escapeXml(physicsCtx.areaUnit)}</div>
        </div>
        <div class="kpi-card orange">
          <div class="kpi-label">${t('posNegArea')}</div>
          <div class="kpi-value">+${formatSig(bounded.positiveArea, 4)}</div>
          <div class="kpi-sub">Neg: ${formatSig(bounded.negativeArea, 4)}</div>
        </div>
      </div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">∂ ${t('derivChartTitle')}</h2>
            <p class="card-subtitle">${th ? 'Central-difference derivative จากข้อมูลจริง' : 'Central-difference numerical derivative from measured points'}</p>
          </div>
        </div>
        <div class="svg-box">${buildDerivativePlotSvg(ds, analysis, state.theme)}</div>
      </div>
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">± ${t('residChartTitle')}</h2>
            <p class="card-subtitle">${th ? 'ตรวจดูการกระจายรอบเส้นศูนย์เพื่อประเมินความเหมาะสมของโมเดล' : 'Check random scatter around zero to validate model fit'}</p>
          </div>
        </div>
        <div class="svg-box">${buildResidualPlotSvg(ds, analysis, state.theme)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">∑ ${t('statsSummary')}</h2>
      </div>
      <table class="stats-table">
        <thead>
          <tr>
            <th>Variable</th>
            <th style="text-align:right">Min</th>
            <th style="text-align:right">Max</th>
            <th style="text-align:right">Mean</th>
            <th style="text-align:right">SD (Sample)</th>
            <th style="text-align:right">SE (Mean)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>X</strong> (${escapeXml(ds.meta.xlabel)})</td>
            <td class="num">${formatSig(stats.min_x, 6)}</td>
            <td class="num">${formatSig(stats.max_x, 6)}</td>
            <td class="num">${formatSig(stats.mean_x, 6)}</td>
            <td class="num">${formatSig(stats.sd_x, 6)}</td>
            <td class="num">${formatSig(stats.se_x, 5)}</td>
          </tr>
          <tr>
            <td><strong>Y1</strong> (${escapeXml(ds.meta.ylabel)})</td>
            <td class="num">${formatSig(stats.min_y, 6)}</td>
            <td class="num">${formatSig(stats.max_y, 6)}</td>
            <td class="num">${formatSig(stats.mean_y, 6)}</td>
            <td class="num">${formatSig(stats.sd_y, 6)}</td>
            <td class="num">${formatSig(stats.se_y, 5)}</td>
          </tr>
          ${ds.hasY2 ? `
          <tr>
            <td><strong>Y2</strong> (${escapeXml(ds.meta.y2label)})</td>
            <td class="num">${formatSig(stats.min_y2, 6)}</td>
            <td class="num">${formatSig(stats.max_y2, 6)}</td>
            <td class="num">${formatSig(stats.mean_y2, 6)}</td>
            <td class="num">${formatSig(stats.sd_y2, 6)}</td>
            <td class="num">${formatSig(stats.se_y2, 5)}</td>
          </tr>` : ''}
        </tbody>
      </table>
    </div>
  `;

  $('physicsContent').innerHTML = html;

  $('physicsContent').querySelectorAll('[data-pick-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.modelChoice = btn.dataset.pickModel;
      renderAll();
      showToast(`Model: ${state.modelChoice}`);
    });
  });

  $('btnApplyBounds')?.addEventListener('click', () => {
    const a = Number($('boundAInput').value);
    const b = Number($('boundBInput').value);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      state.boundA = a;
      state.boundB = b;
      state.showArea = true;
      $('optArea').checked = true;
      renderAll();
    }
  });

  $('btnResetBounds')?.addEventListener('click', () => {
    state.boundA = analysis.stats.min_x;
    state.boundB = analysis.stats.max_x;
    renderAll();
  });
}

/* =========================================================================
 * TAB 2.5: Laser & Optics Section
 * ========================================================================= */
function renderLaserTab(ds, analysis) {
  const { laser, calculus } = analysis;
  const th = state.lang === 'th';

  const presets = SAMPLE_DATASETS.filter((s) => s.group === 'laser');

  const html = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🔦 ${t('laserSummaryTitle')}</h2>
          <p class="card-subtitle">${t('laserHint')}</p>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${presets.map((p) => `
            <button class="btn btn-sm btn-soft" data-laser-preset="${p.id}">
              ${escapeXml(th ? p.nameTh : p.nameEn)}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card blue">
          <div class="kpi-label">${t('laserPeakLabel')}</div>
          <div class="kpi-value">${laser.valid ? formatSig(laser.peakY, 5) : 'N/A'}</div>
          <div class="kpi-sub">at x = ${laser.valid ? formatSig(laser.peakX, 4) : '—'}</div>
        </div>
        <div class="kpi-card purple">
          <div class="kpi-label">${t('laserFwhmLabel')}</div>
          <div class="kpi-value">${Number.isFinite(laser.fwhm) ? formatSig(laser.fwhm, 4) : 'N/A'}</div>
          <div class="kpi-sub">${escapeXml(ds.meta.xlabel)}</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">${t('laserCentroidLabel')}</div>
          <div class="kpi-value">${laser.valid ? formatSig(laser.centroidX, 4) : 'N/A'}</div>
          <div class="kpi-sub">${escapeXml(ds.meta.xlabel)}</div>
        </div>
        <div class="kpi-card orange">
          <div class="kpi-label">${t('laserIntegralLabel')}</div>
          <div class="kpi-value">${formatSig(calculus.totalIntegralY, 5)}</div>
          <div class="kpi-sub">(${escapeXml(ds.meta.ylabel)})·(${escapeXml(ds.meta.xlabel)})</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeXml(ds.meta.title)}</h2>
          <p class="card-subtitle">${laser.isLaser ? (th ? 'ตรวจพบชุดข้อมูลเลเซอร์/ออปติกส์' : 'Laser / optics dataset detected') : (th ? 'กำลังแสดงข้อมูลปัจจุบัน — กดปุ่มตัวอย่างเลเซอร์ด้านบนเพื่อสลับชุดทดสอบ' : 'Showing active dataset — click a laser preset above to test')}</p>
        </div>
      </div>
      <div class="svg-box">
        ${ds.hasY2
          ? buildDualYPlotSvg(ds, { theme: state.theme, standalone: false })
          : buildSingleYPlotSvg(ds, analysis, {
            theme: state.theme,
            standalone: false,
            showArea: state.showArea,
            connectPoints: true,
            activeModel: analysis.activeModel,
          })}
      </div>
    </div>
  `;

  $('laserContent').innerHTML = html;

  $('laserContent').querySelectorAll('[data-laser-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = SAMPLE_DATASETS.find((x) => x.id === btn.dataset.laserPreset);
      if (s) {
        state.modelChoice = 'auto';
        loadCsvString(s.csv, true, `Loaded: ${th ? s.nameTh : s.nameEn}`);
      }
    });
  });
}

/* =========================================================================
 * TAB 3: Dedicated Electrical & AC/DC Section
 * ========================================================================= */
function renderElectricalTab(ds, analysis) {
  const { elec: em, sinef } = analysis;
  const th = state.lang === 'th';

  const primaryTiles = [
    { k: 'DC Offset / Mean', v: formatSig(em.v_dc, 5), u: ds.meta.ylabel },
    { k: 'Total RMS', v: formatSig(em.v_rms, 5), u: ds.meta.ylabel },
    { k: 'AC RMS (no DC)', v: formatSig(em.v_ac_rms, 5), u: ds.meta.ylabel },
    { k: 'Peak-to-Peak (P-P)', v: formatSig(em.v_pp, 5), u: ds.meta.ylabel },
    { k: 'Peak (+ / −)', v: `${formatSig(em.v_peak_pos, 4)} / ${formatSig(em.v_peak_neg, 4)}`, u: `Max |Y| = ${formatSig(em.v_peak, 4)}` },
    { k: 'Crest Factor (Pk/RMS)', v: formatFixed(em.v_crest, 4), u: 'Sine ≈ 1.4142' },
    { k: 'Form Factor (RMS/|Avg|)', v: formatFixed(em.v_form, 4), u: 'Sine ≈ 1.1107' },
    { k: 'Est. Freq / Period', v: em.freq_est_hz > 0 ? `${formatSig(em.freq_est_hz, 4)} Hz` : 'DC / N/A', u: em.period_est_s > 0 ? `T = ${formatSig(em.period_est_s, 4)} s` : '—' },
    { k: 'Integral ∫Y₁ dx', v: formatSig(em.energy_j, 5), u: `${ds.meta.ylabel}·${ds.meta.xlabel}` },
  ];

  const htmlParts = [];

  if (!ds.hasY2) {
    htmlParts.push(`
      <div class="notice-banner">
        <div>
          <h4>⚡ ${t('noY2NoticeTitle')}</h4>
          <p>${t('noY2NoticeBody')}</p>
        </div>
        <button class="btn btn-primary btn-sm" id="btnLoadAcPreset">${t('loadAcSample')}</button>
      </div>
    `);
  }

  htmlParts.push(`
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">〰️ ${t('elecPrimaryTitle')}</h2>
          <p class="card-subtitle">${escapeXml(ds.meta.ylabel)} vs ${escapeXml(ds.meta.xlabel)}${sinef.valid ? ` · Sine Fit R² = ${formatFixed(sinef.r_squared, 5)}` : ''}</p>
        </div>
      </div>
      <div class="elec-metrics-grid">
        ${primaryTiles.map((tile) => `
          <div class="elec-tile">
            <div class="k">${tile.k}</div>
            <div class="v">${tile.v}</div>
            <div class="u">${escapeXml(tile.u)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `);

  if (ds.hasY2) {
    const zLabel = (!em.col2_is_current && em.col3_is_current)
      ? 'Impedance |Z|'
      : (em.col2_is_current && !em.col3_is_current)
        ? 'Admittance |Y|'
        : 'Ratio Y₁_rms / Y₂_rms';

    htmlParts.push(`
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🔌 ${t('elecSecondaryTitle')}</h2>
            <p class="card-subtitle">${escapeXml(ds.meta.ylabel)} &amp; ${escapeXml(ds.meta.y2label)} (${th ? 'คำนวณกำลังไฟฟ้า เฟส และอิมพีแดนซ์' : 'Power, phase shift, and impedance metrics'})</p>
          </div>
        </div>

        <div class="kpi-grid" style="margin-bottom:14px">
          <div class="kpi-card green">
            <div class="kpi-label">Real / Avg Power (P)</div>
            <div class="kpi-value">${formatSig(em.p_avg_w, 5)} W</div>
            <div class="kpi-sub">P = (1/N) Σ v·i</div>
          </div>
          <div class="kpi-card blue">
            <div class="kpi-label">Apparent Power (S)</div>
            <div class="kpi-value">${formatSig(em.p_app_va, 5)} VA</div>
            <div class="kpi-sub">S = V_rms · I_rms</div>
          </div>
          <div class="kpi-card orange">
            <div class="kpi-label">Reactive Power (Q)</div>
            <div class="kpi-value">${formatSig(em.p_react_var, 5)} var</div>
            <div class="kpi-sub">Q = √(S² − P²)</div>
          </div>
          <div class="kpi-card red">
            <div class="kpi-label">Power Factor &amp; Phase</div>
            <div class="kpi-value">${formatFixed(em.power_factor, 4)}</div>
            <div class="kpi-sub">φ = ${formatFixed(em.phase_diff_deg, 2)}°</div>
          </div>
        </div>

        <div class="elec-metrics-grid">
          <div class="elec-tile"><div class="k">Y2 DC / Mean</div><div class="v">${formatSig(em.i_dc, 5)}</div><div class="u">${escapeXml(ds.meta.y2label)}</div></div>
          <div class="elec-tile"><div class="k">Y2 RMS (Total)</div><div class="v">${formatSig(em.i_rms, 5)}</div><div class="u">AC RMS: ${formatSig(em.i_ac_rms, 4)}</div></div>
          <div class="elec-tile"><div class="k">Y2 Peak-to-Peak</div><div class="v">${formatSig(em.i_pp, 5)}</div><div class="u">+${formatSig(em.i_peak_pos, 3)} / ${formatSig(em.i_peak_neg, 3)}</div></div>
          <div class="elec-tile"><div class="k">Y2 Crest / Form</div><div class="v">${formatFixed(em.i_crest, 3)} / ${formatFixed(em.i_form, 3)}</div><div class="u">Sine ≈ 1.414 / 1.111</div></div>
          <div class="elec-tile"><div class="k">Integral ∫Y₂ dx</div><div class="v">${formatSig(em.charge_c, 5)}</div><div class="u">${em.col3_is_current ? 'Charge (C)' : 'Area Y₂'}</div></div>
          <div class="elec-tile"><div class="k">${zLabel}</div><div class="v">${em.z_mag_ohm > 0 ? formatSig(em.z_mag_ohm, 5) : 'N/A'}</div><div class="u">${(!em.col2_is_current && em.col3_is_current) ? 'Ω' : 'S'}</div></div>
          <div class="elec-tile"><div class="k">R_eff (Z·PF)</div><div class="v">${em.r_eff_ohm > 0 ? formatSig(em.r_eff_ohm, 5) : 'N/A'}</div><div class="u">Ω</div></div>
          <div class="elec-tile"><div class="k">X_eff (√(Z²−R²))</div><div class="v">${em.x_eff_ohm > 0 ? formatSig(em.x_eff_ohm, 5) : 'N/A'}</div><div class="u">Ω</div></div>
        </div>
      </div>

      <div class="two-col">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">△ ${t('powerTriangleTitle')}</h2>
          </div>
          <div class="svg-box">${buildPowerTriangleSvg(em, state.theme)}</div>
        </div>
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">⚡ ${t('instPowerTitle')}</h2>
          </div>
          <div class="svg-box">${buildInstPowerSvg(ds, analysis, state.theme)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Dual-Y Waveform (${escapeXml(ds.meta.ylabel)} &amp; ${escapeXml(ds.meta.y2label)})</h2>
          <button class="btn btn-sm" id="btnExportDualElec">Export Dual-Y SVG</button>
        </div>
        <div class="svg-box">${buildDualYPlotSvg(ds, { theme: state.theme, standalone: false })}</div>
      </div>
    `);
  }

  $('electricalContent').innerHTML = htmlParts.join('\n');

  $('btnLoadAcPreset')?.addEventListener('click', () => {
    const sample = SAMPLE_DATASETS.find((s) => s.id === 'ac-rlc-dual');
    if (sample) loadCsvString(sample.csv, true, `Loaded: ${sample.nameEn}`);
  });

  $('btnExportDualElec')?.addEventListener('click', () => {
    const svg = buildDualYPlotSvg(ds, { theme: 'light', standalone: true });
    downloadBlob(svg, 'lab_plot_dual_y.svg', 'image/svg+xml;charset=utf-8');
    showToast('Exported lab_plot_dual_y.svg');
  });
}

/* =========================================================================
 * TAB 4: Calculus Table & Report Builder
 * ========================================================================= */
function renderReportTab(ds, analysis) {
  const rows = analysis.calculus.rows;
  const maxShow = 250;
  const slice = rows.slice(0, maxShow);

  const tableHtml = `
    <table class="report-table">
      <thead>
        <tr>
          <th>#</th>
          <th>x</th>
          <th>y_meas</th>
          ${ds.hasY2 ? '<th>y2_meas</th>' : ''}
          <th>y_linear</th>
          <th>y_best</th>
          <th>residual</th>
          <th>dy/dx</th>
          <th>∫y dx</th>
          ${ds.hasY2 ? '<th>∫y2 dx</th><th>y·y2</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${slice.map((r) => `
          <tr>
            <td>${r.i + 1}</td>
            <td>${formatFixed(r.x, 4)}</td>
            <td>${formatFixed(r.y, 4)}</td>
            ${ds.hasY2 ? `<td>${formatFixed(r.y2, 4)}</td>` : ''}
            <td>${formatFixed(r.y_linear_fit, 4)}</td>
            <td>${formatFixed(r.y_best_fit, 4)}</td>
            <td>${formatFixed(r.residual_best, 4)}</td>
            <td>${formatFixed(r.dy_dx, 4)}</td>
            <td>${formatFixed(r.cum_integral_y, 5)}</td>
            ${ds.hasY2 ? `<td>${formatFixed(r.cum_integral_y2, 5)}</td><td>${formatFixed(r.product_y_y2, 4)}</td>` : ''}
          </tr>
        `).join('')}
      </tbody>
    </table>
    ${rows.length > maxShow ? `<div style="padding:8px 12px;font-size:12px;color:var(--text-subtle)">Showing first ${maxShow} of ${rows.length} rows. Export CSV to download all rows.</div>` : ''}
  `;
  $('calculusTableWrap').innerHTML = tableHtml;

  if (!$('repTitle').value) $('repTitle').value = state.report.title || ds.meta.title;
  $('repDate').value = state.report.date;
  if (!state.report.conclusionEdited) {
    state.report.conclusion = buildAutoSummary(ds, analysis, analysis.activeModel, state.lang);
    $('repConclusion').value = state.report.conclusion;
  }
}

/* =========================================================================
 * Print-Only A4 Lab Report Layout
 * ========================================================================= */
function renderPrintReport(ds, analysis, bounded) {
  const { stats, quad, expf, sinef, gaussf, activeModel, elec, physicsCtx } = analysis;
  const eq = formatModelEquation(activeModel, stats, quad, expf, sinef, gaussf);
  const r2 = getModelR2(activeModel, stats, quad, expf, sinef, gaussf);
  const printSvg = buildSingleYPlotSvg(ds, analysis, {
    theme: 'light',
    standalone: true,
    showArea: state.showArea,
    connectPoints: state.connectPoints,
    bounded,
    activeModel,
  });

  const rows = analysis.calculus.rows.slice(0, 80);
  const title = state.report.title || ds.meta.title;
  const simText = state.simMeta ? formatSimMetaText(state.simMeta) : '';

  $('printReportArea').innerHTML = `
    <div class="print-header">
      <h1>${escapeXml(title)}</h1>
      <div class="print-meta">
        <div><strong>Student:</strong> ${escapeXml(state.report.student || '—')}</div>
        <div><strong>Group/Sec:</strong> ${escapeXml(state.report.group || '—')}</div>
        <div><strong>Date:</strong> ${escapeXml(state.report.date || '—')}</div>
      </div>
      ${simText ? `<div style="margin-top:6px;font-size:12px"><strong>Simulation Source:</strong> ${escapeXml(simText)}</div>` : ''}
    </div>

    ${state.report.objective ? `
      <div class="print-section">
        <h2>1. Objective / Theory</h2>
        <p style="margin:0;white-space:pre-line">${escapeXml(state.report.objective)}</p>
      </div>
    ` : ''}

    <div class="print-section">
      <h2>Graph &amp; Curve Fit</h2>
      <div class="print-plot">${printSvg}</div>
      ${ds.hasY2 ? `<div class="print-plot" style="margin-top:8px">${buildDualYPlotSvg(ds, { theme: 'light', standalone: true })}</div>` : ''}
    </div>

    <div class="print-section">
      <h2>Statistical &amp; Calculus Summary</h2>
      <table class="print-table">
        <tr>
          <th style="text-align:left">Metric</th>
          <th style="text-align:left">Value</th>
          <th style="text-align:left">Meaning</th>
        </tr>
        <tr>
          <td style="text-align:left">Selected Model Equation</td>
          <td style="text-align:left">${escapeXml(eq)}</td>
          <td style="text-align:left">R² = ${formatFixed(r2, 6)} (n = ${stats.n})</td>
        </tr>
        <tr>
          <td style="text-align:left">Linear Slope (m)</td>
          <td style="text-align:left">${formatSig(stats.slope_m, 5)} ± ${formatSig(stats.err_m, 3)} ${escapeXml(physicsCtx.slopeUnit)}</td>
          <td style="text-align:left">${escapeXml(state.lang === 'th' ? physicsCtx.slopeLabelTh : physicsCtx.slopeLabelEn)}</td>
        </tr>
        <tr>
          <td style="text-align:left">Linear Intercept (c)</td>
          <td style="text-align:left">${formatSig(stats.intercept_c, 5)} ± ${formatSig(stats.err_c, 3)} ${escapeXml(physicsCtx.interceptUnit)}</td>
          <td style="text-align:left">${escapeXml(state.lang === 'th' ? physicsCtx.interceptLabelTh : physicsCtx.interceptLabelEn)}</td>
        </tr>
        <tr>
          <td style="text-align:left">Integral ∫y dx</td>
          <td style="text-align:left">${formatSig(analysis.calculus.totalIntegralY, 6)} ${escapeXml(physicsCtx.areaUnit)}</td>
          <td style="text-align:left">${escapeXml(state.lang === 'th' ? physicsCtx.areaLabelTh : physicsCtx.areaLabelEn)}</td>
        </tr>
        ${ds.hasY2 && elec.valid ? `
        <tr>
          <td style="text-align:left">AC Power / PF / Phase</td>
          <td style="text-align:left">P=${formatSig(elec.p_avg_w, 4)} W, S=${formatSig(elec.p_app_va, 4)} VA, Q=${formatSig(elec.p_react_var, 4)} var</td>
          <td style="text-align:left">PF=${formatFixed(elec.power_factor, 4)}, φ=${formatFixed(elec.phase_diff_deg, 2)}°</td>
        </tr>` : ''}
      </table>
    </div>

    <div class="print-section">
      <h2>Data Table &amp; Analysis (Point-by-Point)</h2>
      <table class="print-table">
        <thead>
          <tr>
            <th>#</th><th>x</th><th>y</th>${ds.hasY2 ? '<th>y₂</th>' : ''}<th>ŷ</th><th>res</th><th>dy/dx</th><th>∫y dx</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${r.i + 1}</td>
              <td>${formatFixed(r.x, 4)}</td>
              <td>${formatFixed(r.y, 4)}</td>
              ${ds.hasY2 ? `<td>${formatFixed(r.y2, 4)}</td>` : ''}
              <td>${formatFixed(r.y_best_fit, 4)}</td>
              <td>${formatFixed(r.residual_best, 4)}</td>
              <td>${formatFixed(r.dy_dx, 4)}</td>
              <td>${formatFixed(r.cum_integral_y, 5)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>

    <div class="print-section">
      <h2>Conclusion &amp; Discussion</h2>
      <p style="margin:0;white-space:pre-line">${escapeXml(state.report.conclusion || '')}</p>
    </div>
  `;
}

/* =========================================================================
 * Saved Sessions (localStorage)
 * ========================================================================= */
function getSavedSessions() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY_SESSIONS) || '[]');
  } catch {
    return [];
  }
}

function setSavedSessions(list) {
  localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(list));
}

function renderSavedModal() {
  const list = getSavedSessions();
  const container = $('savedList');
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-state" style="padding:20px">No saved labs yet.</div>`;
    return;
  }
  container.innerHTML = list.map((item, idx) => `
    <div class="saved-item">
      <div>
        <div style="font-weight:700;font-size:13.5px">${escapeXml(item.name)}</div>
        <div style="font-size:11.5px;color:var(--text-subtle)">${item.rows.length} pts · ${escapeXml(item.col1_raw)} vs ${escapeXml(item.col2_raw)} · ${new Date(item.savedAt).toLocaleString()}</div>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm btn-soft" data-load-saved="${idx}">${t('load')}</button>
        <button class="btn btn-sm btn-danger-soft" data-del-saved="${idx}">${t('delete')}</button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('[data-load-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = list[Number(btn.dataset.loadSaved)];
      if (!s) return;
      state.col1_raw = s.col1_raw;
      state.col2_raw = s.col2_raw;
      state.col3_raw = s.col3_raw || '';
      state.showY2Col = Boolean(s.col3_raw);
      state.customTitle = s.customTitle || '';
      state.rows = s.rows;
      state.simMeta = s.simMeta || null;
      state.boundA = null;
      state.boundB = null;
      $('col1Input').value = state.col1_raw;
      $('col2Input').value = state.col2_raw;
      $('col3Input').value = state.col3_raw;
      $('customTitleInput').value = state.customTitle;
      renderDataTable();
      renderAll();
      closeModal('modalSaved');
      showToast(`Opened: ${s.name}`);
    });
  });

  container.querySelectorAll('[data-del-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const updated = list.filter((_, i) => i !== Number(btn.dataset.delSaved));
      setSavedSessions(updated);
      renderSavedModal();
    });
  });
}

function renderSampleModal() {
  const container = $('sampleList');
  const filtered = state.sampleGroupFilter === 'all'
    ? SAMPLE_DATASETS
    : SAMPLE_DATASETS.filter((s) => s.group === state.sampleGroupFilter);

  document.querySelectorAll('[data-sample-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sampleFilter === state.sampleGroupFilter);
  });

  container.innerHTML = filtered.map((s) => `
    <div class="sample-item" data-sample="${s.id}">
      <div>
        <h4>${escapeXml(state.lang === 'th' ? s.nameTh : s.nameEn)}</h4>
        <p>${escapeXml(state.lang === 'th' ? s.descTh : s.descEn)}</p>
      </div>
      <span class="badge-sample">${escapeXml(s.badge)}</span>
    </div>
  `).join('');

  container.querySelectorAll('[data-sample]').forEach((el) => {
    el.addEventListener('click', () => {
      const s = SAMPLE_DATASETS.find((x) => x.id === el.dataset.sample);
      if (s) {
        state.modelChoice = 'auto';
        loadCsvString(s.csv, true, `Loaded: ${state.lang === 'th' ? s.nameTh : s.nameEn}`);
        closeModal('modalSamples');
      }
    });
  });
}

/* =========================================================================
 * Event Bindings & Bootstrap
 * ========================================================================= */
function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  $('btnTheme').addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    savePrefs();
    applyThemeAndLang();
    renderAll();
  });
  $('btnLang').addEventListener('click', () => {
    state.lang = state.lang === 'th' ? 'en' : 'th';
    savePrefs();
    applyThemeAndLang();
    renderSampleModal();
    renderAll();
  });

  $('btnOpenSamples').addEventListener('click', () => {
    renderSampleModal();
    openModal('modalSamples');
  });
  $('btnLoadLaserQuick')?.addEventListener('click', () => {
    const sample = SAMPLE_DATASETS.find((s) => s.id === 'laser-gaussian-beam');
    if (sample) {
      state.modelChoice = 'auto';
      loadCsvString(sample.csv, true, `Loaded: ${state.lang === 'th' ? sample.nameTh : sample.nameEn}`);
      setActiveTab('laser');
    }
  });
  document.querySelectorAll('[data-sample-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sampleGroupFilter = btn.dataset.sampleFilter;
      renderSampleModal();
    });
  });
  $('btnPasteCsv').addEventListener('click', () => openModal('modalPaste'));
  $('btnSaveSession').addEventListener('click', () => {
    $('saveNameInput').value = state.report.title || state.lastDataset?.meta.title || 'My Lab';
    openModal('modalSave');
  });
  $('btnOpenSaved').addEventListener('click', () => {
    renderSavedModal();
    openModal('modalSaved');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });

  $('btnConfirmSave').addEventListener('click', () => {
    const name = $('saveNameInput').value.trim() || 'Untitled Lab';
    const list = getSavedSessions();
    list.unshift({
      name,
      col1_raw: state.col1_raw,
      col2_raw: state.col2_raw,
      col3_raw: state.showY2Col ? state.col3_raw : '',
      customTitle: state.customTitle,
      simMeta: state.simMeta,
      rows: state.rows,
      savedAt: Date.now(),
    });
    setSavedSessions(list.slice(0, 30));
    closeModal('modalSave');
    showToast(`Saved: ${name}`);
  });

  $('btnApplyPaste').addEventListener('click', () => {
    const text = $('pasteTextarea').value.trim();
    if (!text) return;
    loadCsvString(text, true, 'Imported pasted table');
    closeModal('modalPaste');
  });

  $('btnImportCsv').addEventListener('click', () => $('csvFileInput').click());
  $('dropZone').addEventListener('click', () => $('csvFileInput').click());
  $('csvFileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => loadCsvString(txt, true, `Loaded ${file.name}`));
    e.target.value = '';
  });

  const dz = $('dropZone');
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) file.text().then((txt) => loadCsvString(txt, true, `Loaded ${file.name}`));
  });

  $('col1Input').addEventListener('input', (e) => {
    state.col1_raw = e.target.value;
    $('thX').textContent = state.col1_raw || 'x';
    renderAll();
  });
  $('col2Input').addEventListener('input', (e) => {
    state.col2_raw = e.target.value;
    $('thY').textContent = state.col2_raw || 'y';
    renderAll();
  });
  $('col3Input').addEventListener('input', (e) => {
    state.col3_raw = e.target.value;
    state.showY2Col = Boolean(state.col3_raw.trim());
    renderDataTable();
    renderAll();
  });
  $('customTitleInput').addEventListener('input', (e) => {
    state.customTitle = e.target.value;
    renderAll();
  });

  $('dataTableBody').addEventListener('input', (e) => {
    const inp = e.target;
    if (inp.tagName !== 'INPUT') return;
    const idx = Number(inp.dataset.idx);
    const col = inp.dataset.col;
    if (state.rows[idx]) {
      state.rows[idx][col] = inp.value;
      renderAll();
    }
  });
  $('dataTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del]');
    if (!btn) return;
    const idx = Number(btn.dataset.del);
    state.rows.splice(idx, 1);
    renderDataTable();
    renderAll();
  });

  $('btnAddRow').addEventListener('click', () => {
    state.rows.push({ x: '', y: '', y2: '' });
    renderDataTable();
  });
  $('btnSortX').addEventListener('click', () => {
    state.rows.sort((a, b) => Number(a.x) - Number(b.x));
    renderDataTable();
    renderAll();
    showToast('Sorted by X');
  });
  $('btnToggleY2').addEventListener('click', () => {
    state.showY2Col = !state.showY2Col;
    if (state.showY2Col && !state.col3_raw) {
      state.col3_raw = 'I';
      $('col3Input').value = 'I';
    }
    if (!state.showY2Col) {
      state.col3_raw = '';
      $('col3Input').value = '';
    }
    renderDataTable();
    renderAll();
  });
  $('btnClearData').addEventListener('click', () => {
    state.rows = [
      { x: '', y: '', y2: '' },
      { x: '', y: '', y2: '' },
      { x: '', y: '', y2: '' },
    ];
    state.boundA = null;
    state.boundB = null;
    state.simMeta = null;
    renderDataTable();
    renderAll();
  });

  document.querySelectorAll('#modelPills .pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.modelChoice = pill.dataset.model;
      renderAll();
    });
  });

  $('optArea').addEventListener('change', (e) => { state.showArea = e.target.checked; renderAll(); });
  $('optConnect').addEventListener('change', (e) => { state.connectPoints = e.target.checked; renderAll(); });
  $('optLabels').addEventListener('change', (e) => { state.showPointLabels = e.target.checked; renderAll(); });
  $('optResid').addEventListener('change', (e) => { state.showResiduals = e.target.checked; renderAll(); });

  const doExportSvg = () => {
    if (!state.lastAnalysis) return;
    const bounded = computeBoundedIntegral(state.lastDataset, state.boundA, state.boundB, state.lastAnalysis, state.lastAnalysis.activeModel);
    const svg = buildSingleYPlotSvg(state.lastDataset, state.lastAnalysis, {
      theme: 'light',
      standalone: true,
      showArea: state.showArea,
      connectPoints: state.connectPoints,
      showPointLabels: state.showPointLabels,
      bounded,
      activeModel: state.lastAnalysis.activeModel,
    });
    downloadBlob(svg, 'lab_plot.svg', 'image/svg+xml;charset=utf-8');
    showToast('Exported lab_plot.svg');
  };
  const doExportDualSvg = () => {
    if (!state.lastDataset?.hasY2) return;
    const svg = buildDualYPlotSvg(state.lastDataset, { theme: 'light', standalone: true });
    downloadBlob(svg, 'lab_plot_dual_y.svg', 'image/svg+xml;charset=utf-8');
    showToast('Exported lab_plot_dual_y.svg');
  };
  const doExportPng = async () => {
    if (!state.lastAnalysis) return;
    const bounded = computeBoundedIntegral(state.lastDataset, state.boundA, state.boundB, state.lastAnalysis, state.lastAnalysis.activeModel);
    const svg = buildSingleYPlotSvg(state.lastDataset, state.lastAnalysis, {
      theme: 'light',
      standalone: true,
      showArea: state.showArea,
      connectPoints: state.connectPoints,
      showPointLabels: state.showPointLabels,
      bounded,
      activeModel: state.lastAnalysis.activeModel,
    });
    try {
      await exportSvgAsPng(svg, 'lab_plot.png', 2);
      showToast('Exported lab_plot.png (2x)');
    } catch {
      showToast('PNG export failed');
    }
  };
  const doExportCsv = () => {
    if (!state.lastAnalysis) return;
    const csv = buildCalculusCsv(state.lastDataset, state.lastAnalysis);
    downloadBlob(csv, 'lab_analysis_report.csv', 'text/csv;charset=utf-8');
    showToast('Exported lab_analysis_report.csv');
  };

  $('btnExportSvg').addEventListener('click', doExportSvg);
  $('btnExportDualSvg').addEventListener('click', doExportDualSvg);
  $('btnExportDualSvg2').addEventListener('click', doExportDualSvg);
  $('btnExportPng').addEventListener('click', doExportPng);
  $('btnExportCsvQuick').addEventListener('click', doExportCsv);
  $('btnExportCsvTab').addEventListener('click', doExportCsv);

  $('repTitle').addEventListener('input', (e) => {
    state.report.title = e.target.value;
    if (!state.lastAnalysis || !state.lastDataset) return;
    renderPrintReport(
      state.lastDataset,
      state.lastAnalysis,
      computeBoundedIntegral(state.lastDataset, state.boundA, state.boundB, state.lastAnalysis, state.lastAnalysis.activeModel)
    );
  });
  $('repStudent').addEventListener('input', (e) => { state.report.student = e.target.value; renderAll(); });
  $('repGroup').addEventListener('input', (e) => { state.report.group = e.target.value; renderAll(); });
  $('repDate').addEventListener('input', (e) => { state.report.date = e.target.value; renderAll(); });
  $('repObjective').addEventListener('input', (e) => { state.report.objective = e.target.value; renderAll(); });
  $('repConclusion').addEventListener('input', (e) => {
    state.report.conclusion = e.target.value;
    state.report.conclusionEdited = true;
    if (!state.lastAnalysis || !state.lastDataset) return;
    renderPrintReport(
      state.lastDataset,
      state.lastAnalysis,
      computeBoundedIntegral(state.lastDataset, state.boundA, state.boundB, state.lastAnalysis, state.lastAnalysis.activeModel)
    );
  });
  $('btnAutoSummary').addEventListener('click', () => {
    if (!state.lastAnalysis) return;
    state.report.conclusionEdited = false;
    state.report.conclusion = buildAutoSummary(state.lastDataset, state.lastAnalysis, state.lastAnalysis.activeModel, state.lang);
    $('repConclusion').value = state.report.conclusion;
    renderPrintReport(state.lastDataset, state.lastAnalysis, computeBoundedIntegral(state.lastDataset, state.boundA, state.boundB, state.lastAnalysis, state.lastAnalysis.activeModel));
    showToast('Generated summary');
  });

  const doPrint = () => {
    renderAll();
    setTimeout(() => window.print(), 80);
  };
  $('btnPrint').addEventListener('click', doPrint);
  $('btnPrintTab').addEventListener('click', doPrint);
}

function base64UrlToUtf8(b64url) {
  const b64 = b64url.replaceAll('-', '+').replaceAll('_', '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function tryImportFromHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#import=')) return false;
  try {
    const params = new URLSearchParams(hash.slice(1));
    const encoded = params.get('import');
    const name = params.get('name') || 'simulated_data.csv';
    const simMode = params.get('mode') || params.get('model') || '';
    const solver = params.get('solver') || '';
    if (!encoded) return false;
    const csvText = base64UrlToUtf8(encoded);
    loadCsvString(csvText, true, `Imported from Simulator: ${name}`, {
      isSimulation: true,
      source: 'Physics II Simulator',
      model: simMode,
      solver,
      filename: name,
    });
    history.replaceState(null, '', window.location.pathname);
    return true;
  } catch (err) {
    console.warn('Hash import failed:', err);
    return false;
  }
}

function routeTabByDatasetCategory(category) {
  if (category === 'laser') return 'laser';
  if (category === 'electrical') return 'electrical';
  return 'overview';
}

const IS_EMBEDDED = new URLSearchParams(window.location.search).has('embedded') || window.parent !== window;
if (IS_EMBEDDED) document.documentElement.classList.add('embedded');

window.addEventListener('message', (e) => {
  if (e.origin !== window.location.origin) return;
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'suite-prefs') {
    if (msg.lang === 'th' || msg.lang === 'en') state.lang = msg.lang;
    if (msg.theme === 'dark' || msg.theme === 'light') state.theme = msg.theme;
    applyThemeAndLang();
    renderSampleModal();
    renderAll();
  } else if (msg.type === 'load-csv' && typeof msg.csv === 'string') {
    state.modelChoice = msg.modelChoice || 'auto';
    const simMeta = {
      isSimulation: true,
      source: msg.source || 'Physics II Simulator',
      model: msg.mode || msg.model || '',
      solver: msg.solver || '',
      filename: msg.filename || 'data.csv',
      params: msg.params || {},
    };
    loadCsvString(msg.csv, true, `Loaded from Simulator: ${msg.filename || 'data.csv'}`, simMeta);
    const targetTab = msg.targetTab || routeTabByDatasetCategory(state.lastDataset?.meta?.category);
    setActiveTab(targetTab);
  } else if (msg.type === 'request-gemini-context') {
    const a = state.lastAnalysis;
    const ds = state.lastDataset;
    window.parent.postMessage({
      type: 'gemini-context',
      source: 'analyzer',
      context: {
        title: ds?.meta?.title || 'Lab Dataset',
        columns: ds ? [ds.meta.col1_raw, ds.meta.col2_raw, ds.meta.col3_raw].filter(Boolean) : [],
        pointCount: ds?.x?.length || 0,
        bestModel: a?.bestModel || null,
        linear: a?.linear || null,
        quad: a?.quad?.valid ? a.quad : null,
        exp: a?.exp?.valid ? a.exp : null,
        sine: a?.sine?.valid ? a.sine : null,
        electrical: a?.electrical || null,
        calculus: a?.calculus || null,
        domain: a?.domain || null,
      },
    }, window.location.origin);
  }
});

loadPrefs();
applyThemeAndLang();
bindEvents();
renderSampleModal();
if (!tryImportFromHash()) {
  loadCsvString(SAMPLE_DATASETS[0].csv, true);
}
window.addEventListener('hashchange', () => {
  tryImportFromHash();
});
if (IS_EMBEDDED) {
  window.parent.postMessage({ type: 'analyzer-ready' }, window.location.origin);
}