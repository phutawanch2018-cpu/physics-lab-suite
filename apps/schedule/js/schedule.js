(function () {
  const STORAGE_KEY = 'physics_lab_schedule_v1';
  const GEM_KEY_STORAGE = 'physics_lab_gemini_prefs_v1';
  const $ = (id) => document.getElementById(id);

  const DAY_NAMES = {
    th: { MO: 'จันทร์', TU: 'อังคาร', WE: 'พุธ', TH: 'พฤหัสบดี', FR: 'ศุกร์', SA: 'เสาร์', SU: 'อาทิตย์' },
    en: { MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun' },
  };

  const state = {
    lang: 'th',
    theme: 'light',
    gcalUrl: '',
    gcalMode: 'WEEK',
    taskFilter: 'all',
    classes: [
      { id: 'c1', subject: 'Physics II (SC102)', day: 'MO', start: '09:00', end: '11:00', room: 'SCL-204', instructor: 'อ.สมชาย' },
      { id: 'c2', subject: 'Physics Lab II', day: 'WE', start: '13:00', end: '16:00', room: 'Lab 302', instructor: 'อ.วิภา' },
    ],
    exams: [
      { id: 'e1', subject: 'Physics II', type: 'Midterm', date: offsetDate(14), start: '09:00', end: '12:00', room: 'Hall A', instructor: 'อ.สมชาย' },
    ],
    tasks: [
      { id: 't1', title: 'ส่ง Lab Report RLC Circuit', subject: 'Physics Lab II', due: offsetDate(3), time: '23:59', priority: 'urgent', done: false },
    ],
    impImage: null, // { mimeType, data, dataUrl }
  };

  function offsetDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.classes)) state.classes = parsed.classes;
        if (Array.isArray(parsed.exams)) {
          // Clean up buggy fallback 2027-01-07 entries from earlier scan
          state.exams = parsed.exams.filter((ex) => !(
            String(ex.id || '').startsWith('imp-e-') &&
            ex.date === '2027-01-07' &&
            ex.start === '09:00' &&
            ex.end === '12:00'
          ));
        }
        if (Array.isArray(parsed.tasks)) state.tasks = parsed.tasks;
        if (typeof parsed.gcalUrl === 'string') state.gcalUrl = parsed.gcalUrl;
        if (parsed.gcalMode) state.gcalMode = parsed.gcalMode;
      }
    } catch { }
    try {
      const gem = JSON.parse(localStorage.getItem(GEM_KEY_STORAGE) || '{}');
      if (gem.apiKey && $('impApiKey')) $('impApiKey').value = gem.apiKey;
    } catch { }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        classes: state.classes,
        exams: state.exams,
        tasks: state.tasks,
        gcalUrl: state.gcalUrl,
        gcalMode: state.gcalMode,
      }));
    } catch { }
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function nextDateForWeekday(dayCode) {
    const map = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
    const target = map[dayCode] ?? 1;
    const now = new Date();
    const diff = (target - now.getDay() + 7) % 7;
    const d = new Date(now);
    d.setDate(now.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  function toGcalStamp(dateStr, timeStr) {
    const cleanTime = (timeStr || '09:00').replace(':', '').slice(0, 4);
    return `${dateStr.replace(/-/g, '')}T${cleanTime}00`;
  }

  function buildGoogleCalendarLink({ title, date, start, end, location, details, rrule }) {
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: `${toGcalStamp(date, start)}/${toGcalStamp(date, end)}`,
      location: location || '',
      details: details || '',
    });
    if (rrule) params.set('recur', `RRULE:${rrule}`);
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  function normalizeGcalEmbed(input, mode) {
    const val = input.trim();
    if (!val) return '';
    const iframeMatch = val.match(/src=["']([^"']+)["']/i);
    let urlStr = iframeMatch ? iframeMatch[1] : val;
    if (!/^https?:\/\//i.test(urlStr)) {
      urlStr = `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(urlStr)}`;
    }
    try {
      const u = new URL(urlStr);
      if (mode) u.searchParams.set('mode', mode);
      return u.toString();
    } catch {
      return urlStr;
    }
  }

  function renderCountdown() {
    const box = $('countdownStrip');
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const upcomingExams = state.exams
      .filter((ex) => /^\d{4}-\d{2}-\d{2}$/.test(ex.date || ''))
      .map((ex) => {
        const d = new Date(`${ex.date}T00:00:00`);
        const diffDays = Math.round((d - today) / 86400000);
        return { kind: 'exam', ...ex, diffDays };
      })
      .filter((x) => x.diffDays >= 0);

    const upcomingTasks = state.tasks
      .filter((t) => !t.done && t.due)
      .map((t) => {
        const d = new Date(`${t.due}T00:00:00`);
        const diffDays = Math.round((d - today) / 86400000);
        return { kind: 'task', ...t, diffDays };
      })
      .filter((x) => x.diffDays >= 0 && x.diffDays <= 14);

    const combined = [...upcomingExams, ...upcomingTasks].sort((a, b) => a.diffDays - b.diffDays);

    if (combined.length === 0) {
      box.innerHTML = '';
      return;
    }

    box.innerHTML = combined.map((item) => {
      const urgent = item.diffDays <= 5 ? 'urgent' : '';
      const dayLabel = item.diffDays === 0 ? 'วันนี้!' : `อีก ${item.diffDays} วัน`;
      if (item.kind === 'exam') {
        return `
          <div class="cd-pill ${urgent}">
            <div class="cd-days">📝 สอบ · ${dayLabel} (${item.type})</div>
            <div class="cd-name">${escapeHtml(item.subject)}</div>
            <div class="cd-meta">${item.date} · ${item.start}-${item.end}${item.room ? ' · ' + escapeHtml(item.room) : ''}${item.instructor ? ' · ' + escapeHtml(item.instructor) : ''}</div>
          </div>
        `;
      }
      return `
        <div class="cd-pill ${urgent}">
          <div class="cd-days">✅ ส่งงาน · ${dayLabel}</div>
          <div class="cd-name">${escapeHtml(item.title)}</div>
          <div class="cd-meta">${item.due} ${item.time || ''}${item.subject ? ' · ' + escapeHtml(item.subject) : ''}</div>
        </div>
      `;
    }).join('');
  }

  function timeToHourFloat(t) {
    const [h, m] = String(t || '08:00').split(':').map(Number);
    return (Number.isFinite(h) ? h : 8) + ((Number.isFinite(m) ? m : 0) / 60);
  }

  function renderWeeklyTimetable() {
    const grid = $('timetableGrid');
    if (!grid) return;
    const dayKeys = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const dayMap = DAY_NAMES[state.lang] || DAY_NAMES.th;

    let minH = 8;
    let maxH = 18;
    for (const c of state.classes) {
      const sh = Math.floor(timeToHourFloat(c.start));
      const eh = Math.ceil(timeToHourFloat(c.end));
      if (sh < minH) minH = sh;
      if (eh > maxH) maxH = eh;
    }
    minH = Math.max(6, minH);
    maxH = Math.min(22, Math.max(minH + 4, maxH));

    const hours = [];
    for (let h = minH; h < maxH; h++) hours.push(h);

    let html = '<table class="tt-table"><thead><tr><th class="tt-day-col">วัน / เวลา</th>';
    for (const h of hours) {
      const h1 = String(h).padStart(2, '0') + ':00';
      const h2 = String(h + 1).padStart(2, '0') + ':00';
      html += `<th>${h1}-<br>${h2}</th>`;
    }
    html += '</tr></thead><tbody>';

    for (const d of dayKeys) {
      const dayClasses = state.classes
        .filter((c) => c.day === d)
        .sort((a, b) => a.start.localeCompare(b.start));

      // Show Sunday/Saturday only if they have classes, always show Mon-Fri
      if ((d === 'SU' || d === 'SA') && dayClasses.length === 0) continue;

      html += `<tr><td class="tt-day-col">${dayMap[d] || d}</td>`;
      let cursor = minH;
      for (const c of dayClasses) {
        const s = Math.max(minH, Math.floor(timeToHourFloat(c.start)));
        const e = Math.min(maxH, Math.max(s + 1, Math.ceil(timeToHourFloat(c.end))));
        if (s < cursor) continue; // skip overlapping cell
        while (cursor < s) {
          html += '<td class="tt-row-cell"></td>';
          cursor++;
        }
        const span = Math.max(1, e - s);
        const details = c.instructor ? `อาจารย์ผู้สอน: ${c.instructor}` : 'Class Schedule';
        const gcalHref = buildGoogleCalendarLink({
          title: c.subject,
          date: nextDateForWeekday(c.day),
          start: c.start,
          end: c.end,
          location: c.room,
          details,
          rrule: `FREQ=WEEKLY;BYDAY=${c.day}`,
        });
        const tip = `${c.subject} | ${dayMap[d]} ${c.start}-${c.end}${c.room ? ' | ' + c.room : ''}${c.instructor ? ' | ' + c.instructor : ''}`;
        html += `<td class="tt-row-cell" colspan="${span}">
          <a class="tt-block tt-day-${d}" href="${gcalHref}" target="_blank" rel="noopener" title="${escapeHtml(tip)}">
            <div class="tt-subj">${escapeHtml(c.subject)}</div>
            <div class="tt-meta">${c.start}–${c.end}${c.room ? ' · ' + escapeHtml(c.room) : ''}</div>
            ${c.instructor ? `<div class="tt-meta">👨‍🏫 ${escapeHtml(c.instructor)}</div>` : ''}
          </a>
        </td>`;
        cursor = s + span;
      }
      while (cursor < maxH) {
        html += '<td class="tt-row-cell"></td>';
        cursor++;
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    grid.innerHTML = html;
  }

  function renderClasses() {
    const list = $('classList');
    if (state.classes.length === 0) {
      list.innerHTML = `<div style="text-align:center;padding:18px;color:var(--text-subtle)">ยังไม่มีตารางเรียน</div>`;
      return;
    }
    const dayOrder = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };
    const sorted = [...state.classes].sort((a, b) => (dayOrder[a.day] || 9) - (dayOrder[b.day] || 9) || a.start.localeCompare(b.start));
    const dayMap = DAY_NAMES[state.lang] || DAY_NAMES.th;

    list.innerHTML = sorted.map((c) => {
      const details = c.instructor ? `อาจารย์ผู้สอน: ${c.instructor}` : 'Class Schedule';
      const gcalHref = buildGoogleCalendarLink({
        title: c.subject,
        date: nextDateForWeekday(c.day),
        start: c.start,
        end: c.end,
        location: c.room,
        details,
        rrule: `FREQ=WEEKLY;BYDAY=${c.day}`,
      });
      return `
        <div class="sched-item">
          <div class="sched-item-info">
            <div class="sched-item-title">${escapeHtml(c.subject)}</div>
            <div class="sched-item-meta">${dayMap[c.day] || c.day} · ${c.start}–${c.end}${c.room ? ' · 📍 ' + escapeHtml(c.room) : ''}${c.instructor ? ' · 👨‍🏫 ' + escapeHtml(c.instructor) : ''}</div>
          </div>
          <div class="sched-item-actions">
            <a class="btn btn-sm btn-soft" href="${gcalHref}" target="_blank" rel="noopener">+ Google Cal</a>
            <button class="btn btn-sm" data-del-cls="${c.id}">🗑</button>
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-del-cls]').forEach((b) => {
      b.addEventListener('click', () => {
        state.classes = state.classes.filter((x) => x.id !== b.getAttribute('data-del-cls'));
        saveState();
        renderClasses();
        renderWeeklyTimetable();
      });
    });
    renderWeeklyTimetable();
  }

  function examTypeRank(type) {
    const t = String(type || '').toLowerCase();
    if (t.includes('mid')) return 1;
    if (t.includes('quiz') || t.includes('lab')) return 2;
    if (t.includes('final')) return 3;
    return 4;
  }

  function getSortedExams() {
    return [...state.exams].sort((a, b) => {
      const ra = examTypeRank(a.type);
      const rb = examTypeRank(b.type);
      if (ra !== rb) return ra - rb;
      const hasDateA = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '');
      const hasDateB = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '');
      if (hasDateA !== hasDateB) return hasDateA ? -1 : 1;
      if (hasDateA && a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.start || '').localeCompare(b.start || '');
    });
  }

  function renderExamTable() {
    const box = $('examTableGrid');
    if (!box) return;
    const sorted = getSortedExams();
    if (sorted.length === 0) {
      box.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-subtle)">ยังไม่มีตารางสอบ</div>';
      return;
    }

    const datedExams = sorted.filter((ex) => /^\d{4}-\d{2}-\d{2}$/.test(ex.date || ''));
    const tbaExams = sorted.filter((ex) => !/^\d{4}-\d{2}-\d{2}$/.test(ex.date || ''));

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const locale = state.lang === 'en' ? 'en-US' : 'th-TH';

    let html = '';

    if (datedExams.length > 0) {
      const byDate = {};
      let minH = 8;
      let maxH = 18;

      for (const ex of datedExams) {
        if (!byDate[ex.date]) byDate[ex.date] = [];
        byDate[ex.date].push(ex);

        const sh = Math.floor(timeToHourFloat(ex.start || '09:00'));
        const eh = Math.ceil(timeToHourFloat(ex.end || '12:00'));
        if (sh < minH) minH = sh;
        if (eh > maxH) maxH = eh;
      }

      minH = Math.max(6, minH);
      maxH = Math.min(22, Math.max(minH + 4, maxH));

      const hours = [];
      for (let h = minH; h < maxH; h++) hours.push(h);

      html += '<table class="tt-table"><thead><tr><th class="tt-day-col">วันที่สอบ / เวลา</th>';
      for (const h of hours) {
        const h1 = String(h).padStart(2, '0') + ':00';
        const h2 = String(h + 1).padStart(2, '0') + ':00';
        html += `<th>${h1}-<br>${h2}</th>`;
      }
      html += '</tr></thead><tbody>';

      const sortedDates = Object.keys(byDate).sort();
      for (const dateStr of sortedDates) {
        const dayExams = byDate[dateStr].sort((a, b) =>
          (a.start || '09:00').localeCompare(b.start || '09:00')
        );
        const d = new Date(`${dateStr}T00:00:00`);
        const dayName = isNaN(d) ? '' : d.toLocaleDateString(locale, { weekday: 'short' });
        const dateShort = isNaN(d) ? dateStr : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
        const diff = Math.round((d - today) / 86400000);
        const cdText = diff < 0 ? 'สอบแล้ว' : diff === 0 ? 'วันนี้!' : `อีก ${diff} วัน`;
        const countBadge = `${dayExams.length} วิชา`;

        html += `<tr>
          <td class="tt-day-col">
            <div class="ex-day-meta">
              <strong>${escapeHtml(dateShort)}</strong>
              <span class="ex-day-name">${escapeHtml(dayName)} · ${cdText}</span>
              <span class="ex-count-badge ${dayExams.length >= 2 ? 'heavy' : ''}">${countBadge}</span>
            </div>
          </td>`;

        let cursor = minH;
        for (const ex of dayExams) {
          const s = Math.max(minH, Math.floor(timeToHourFloat(ex.start || '09:00')));
          const e = Math.min(maxH, Math.max(s + 1, Math.ceil(timeToHourFloat(ex.end || '12:00'))));
          if (s < cursor) continue;
          while (cursor < s) {
            html += '<td class="tt-row-cell"></td>';
            cursor++;
          }
          const span = Math.max(1, e - s);
          const tLow = String(ex.type || '').toLowerCase();
          const exCls = tLow.includes('mid') ? 'ex-mid' : tLow.includes('final') ? 'ex-fin' : 'ex-quiz';
          const details = ex.instructor ? `อาจารย์/ผู้คุมสอบ: ${ex.instructor}` : 'Exam Schedule';
          const gcalHref = buildGoogleCalendarLink({
            title: `[${ex.type}] ${ex.subject}`,
            date: ex.date,
            start: ex.start || '09:00',
            end: ex.end || '12:00',
            location: ex.room,
            details,
          });
          const tip = `[${ex.type}] ${ex.subject} | ${dateStr} ${ex.start || '09:00'}-${ex.end || '12:00'}${ex.room ? ' | ' + ex.room : ''}${ex.instructor ? ' | ' + ex.instructor : ''}`;

          html += `<td class="tt-row-cell" colspan="${span}">
            <a class="tt-block ${exCls}" href="${gcalHref}" target="_blank" rel="noopener" title="${escapeHtml(tip)}">
              <div class="tt-subj">[${escapeHtml(ex.type)}] ${escapeHtml(ex.subject)}</div>
              <div class="tt-meta">${ex.start || '09:00'}–${ex.end || '12:00'}${ex.room ? ' · ' + escapeHtml(ex.room) : ''}</div>
              ${ex.instructor ? `<div class="tt-meta">👨‍🏫 ${escapeHtml(ex.instructor)}</div>` : ''}
            </a>
          </td>`;
          cursor = s + span;
        }
        while (cursor < maxH) {
          html += '<td class="tt-row-cell"></td>';
          cursor++;
        }
        html += '</tr>';
      }
      html += '</tbody></table>';
    }

    if (tbaExams.length > 0) {
      html += `<div class="ex-tba-wrap">
        <div class="ex-tba-title">📌 จัดสอบเอง / รอกำหนดวันเวลา (${tbaExams.length} วิชา)</div>
        <div class="ex-tba-list">
          ${tbaExams.map((ex) => `
            <div class="ex-tba-chip">
              <strong>[${escapeHtml(ex.type)}]</strong> ${escapeHtml(ex.subject)}
              ${ex.room ? ` · ${escapeHtml(ex.room)}` : ''}
            </div>
          `).join('')}
        </div>
      </div>`;
    }

    box.innerHTML = html;
  }

  function renderExams() {
    const list = $('examList');
    if (state.exams.length === 0) {
      list.innerHTML = `<div style="text-align:center;padding:18px;color:var(--text-subtle)">ยังไม่มีตารางสอบ</div>`;
      renderExamTable();
      return;
    }
    const sorted = getSortedExams();
    list.innerHTML = sorted.map((ex) => {
      const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(ex.date || '');
      const details = ex.instructor ? `อาจารย์/ผู้คุมสอบ: ${ex.instructor}` : 'Exam Schedule';
      const gcalHref = hasDate ? buildGoogleCalendarLink({
        title: `[${ex.type}] ${ex.subject}`,
        date: ex.date,
        start: ex.start || '09:00',
        end: ex.end || '12:00',
        location: ex.room,
        details,
      }) : '#';
      const timeLabel = hasDate
        ? `${ex.date}${ex.start ? ' · ' + ex.start + (ex.end ? '–' + ex.end : '') : ''}`
        : 'จัดสอบเอง / รอกำหนดวันเวลา';
      return `
        <div class="sched-item">
          <div class="sched-item-info">
            <div class="sched-item-title">[${escapeHtml(ex.type)}] ${escapeHtml(ex.subject)}</div>
            <div class="sched-item-meta">${timeLabel}${ex.room ? ' · 📍 ' + escapeHtml(ex.room) : ''}${ex.instructor ? ' · 👨‍🏫 ' + escapeHtml(ex.instructor) : ''}</div>
          </div>
          <div class="sched-item-actions">
            ${hasDate ? `<a class="btn btn-sm btn-soft" href="${gcalHref}" target="_blank" rel="noopener">+ Google Cal</a>` : ''}
            <button class="btn btn-sm" data-del-ex="${ex.id}">🗑</button>
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-del-ex]').forEach((b) => {
      b.addEventListener('click', () => {
        state.exams = state.exams.filter((x) => x.id !== b.getAttribute('data-del-ex'));
        saveState();
        renderExams();
        renderCountdown();
      });
    });
    renderExamTable();
  }

  function renderTasks() {
    const list = $('taskList');
    const pendingCount = state.tasks.filter((t) => !t.done).length;
    $('taskSummary').textContent = `ค้างส่ง ${pendingCount} / ทั้งหมด ${state.tasks.length} งาน`;

    const filtered = state.tasks
      .filter((t) => {
        if (state.taskFilter === 'pending') return !t.done;
        if (state.taskFilter === 'done') return t.done;
        return true;
      })
      .sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '').localeCompare(b.due || ''));

    if (filtered.length === 0) {
      list.innerHTML = `<div style="text-align:center;padding:18px;color:var(--text-subtle)">ไม่มีรายการงานในหมวดนี้</div>`;
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    list.innerHTML = filtered.map((t) => {
      let dueBadge = '';
      if (t.due && !t.done) {
        const diff = Math.round((new Date(`${t.due}T00:00:00`) - today) / 86400000);
        if (diff < 0) dueBadge = `<span class="badge-urgent">เลยกำหนด ${Math.abs(diff)} วัน</span>`;
        else if (diff === 0) dueBadge = `<span class="badge-urgent">ส่งวันนี้!</span>`;
        else if (diff <= 3) dueBadge = `<span class="badge-urgent">อีก ${diff} วัน</span>`;
      }
      const gcalHref = t.due ? buildGoogleCalendarLink({
        title: `[ส่งงาน] ${t.title}`,
        date: t.due,
        start: t.time || '23:00',
        end: t.time || '23:59',
        details: t.subject ? `วิชา: ${t.subject}` : '',
      }) : '#';

      return `
        <div class="sched-item task-item ${t.done ? 'done' : ''}">
          <div class="task-check-wrap">
            <input type="checkbox" class="task-checkbox" data-toggle-task="${t.id}" ${t.done ? 'checked' : ''}>
            <div class="sched-item-info">
              <div class="sched-item-title">
                ${escapeHtml(t.title)}
                ${t.priority === 'urgent' ? '<span class="badge-urgent">ด่วน</span>' : ''}
                ${dueBadge}
              </div>
              <div class="sched-item-meta">${t.subject ? escapeHtml(t.subject) + ' · ' : ''}กำหนดส่ง ${t.due || '-'} ${t.time || ''}</div>
            </div>
          </div>
          <div class="sched-item-actions">
            ${t.due ? `<a class="btn btn-sm btn-soft" href="${gcalHref}" target="_blank" rel="noopener">+ Google Cal</a>` : ''}
            <button class="btn btn-sm" data-del-task="${t.id}">🗑</button>
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-toggle-task]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-toggle-task');
        const target = state.tasks.find((x) => x.id === id);
        if (target) target.done = cb.checked;
        saveState();
        renderTasks();
        renderCountdown();
      });
    });

    list.querySelectorAll('[data-del-task]').forEach((b) => {
      b.addEventListener('click', () => {
        state.tasks = state.tasks.filter((x) => x.id !== b.getAttribute('data-del-task'));
        saveState();
        renderTasks();
        renderCountdown();
      });
    });
  }

  function renderGcalFrame() {
    const iframe = $('gcalIframe');
    const ph = $('gcalPlaceholder');
    $('gcalInput').value = state.gcalUrl;
    if (!state.gcalUrl) {
      iframe.style.display = 'none';
      iframe.src = 'about:blank';
      ph.style.display = 'block';
      return;
    }
    ph.style.display = 'none';
    iframe.style.display = 'block';
    iframe.src = normalizeGcalEmbed(state.gcalUrl, state.gcalMode);
  }

  function exportIcs() {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Physics Lab Suite//Schedule//EN',
    ];
    for (const c of state.classes) {
      const d = nextDateForWeekday(c.day);
      lines.push(
        'BEGIN:VEVENT',
        `UID:cls-${c.id}@physics-lab-suite`,
        `SUMMARY:${c.subject}`,
        `DTSTART:${toGcalStamp(d, c.start)}`,
        `DTEND:${toGcalStamp(d, c.end)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${c.day}`,
        `LOCATION:${c.room || ''}`,
        `DESCRIPTION:${c.instructor ? 'Instructor: ' + c.instructor : ''}`,
        'END:VEVENT'
      );
    }
    for (const ex of state.exams) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ex.date || '')) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:ex-${ex.id}@physics-lab-suite`,
        `SUMMARY:[${ex.type}] ${ex.subject}`,
        `DTSTART:${toGcalStamp(ex.date, ex.start)}`,
        `DTEND:${toGcalStamp(ex.date, ex.end)}`,
        `LOCATION:${ex.room || ''}`,
        `DESCRIPTION:${ex.instructor ? 'Instructor: ' + ex.instructor : ''}`,
        'END:VEVENT'
      );
    }
    for (const t of state.tasks) {
      if (!t.due || t.done) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:task-${t.id}@physics-lab-suite`,
        `SUMMARY:[Due] ${t.title}`,
        `DTSTART:${toGcalStamp(t.due, t.time || '23:00')}`,
        `DTEND:${toGcalStamp(t.due, t.time || '23:59')}`,
        `DESCRIPTION:${t.subject || ''}`,
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'class_exam_tasks_schedule.ics';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Downloaded class_exam_tasks_schedule.ics');
  }

  /* ---------- AI Schedule Image Importer (Gemini Vision) ---------- */
  function loadImpFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      state.impImage = {
        mimeType: file.type || 'image/jpeg',
        data: base64,
        dataUrl,
      };
      $('impPreview').src = dataUrl;
      $('impPreview').style.display = 'block';
      $('impDropLabel').style.display = 'none';
      $('impStatus').textContent = `พร้อมสแกน: ${file.name}`;
    };
    reader.readAsDataURL(file);
  }

  async function scanScheduleWithGemini() {
    if (!state.impImage) {
      toast('กรุณาเลือกรูปตารางเรียนหรือตารางสอบก่อน');
      return;
    }

    const apiKey = $('impApiKey').value.trim();
    if (apiKey) {
      try {
        const prev = JSON.parse(localStorage.getItem(GEM_KEY_STORAGE) || '{}');
        localStorage.setItem(GEM_KEY_STORAGE, JSON.stringify({ ...prev, apiKey }));
      } catch { }
    }

    const modeHint = $('impMode').value;
    const statusEl = $('impStatus');
    const btn = $('btnScanSchedule');
    btn.disabled = true;
    statusEl.textContent = '✨ กำลังอ่านรูปตารางด้วย Gemini Vision...';

    const promptText = `Extract the class schedule and/or exam schedule from this image into strict JSON.
Mode hint: ${modeHint}. Current year: ${new Date().getFullYear()}.
Return ONLY valid JSON with this exact schema:
{
  "classes": [
    { "subject": "string", "day": "MO|TU|WE|TH|FR|SA|SU", "start": "HH:MM", "end": "HH:MM", "room": "string", "instructor": "string" }
  ],
  "exams": [
    { "subject": "string", "type": "Midterm|Final|Quiz", "date": "YYYY-MM-DD", "start": "HH:MM", "end": "HH:MM", "room": "string", "instructor": "string" }
  ]
}
Rules:
- Use 24-hour HH:MM format (e.g. "09:00", "13:30").
- Map Thai/English weekdays to MO, TU, WE, TH, FR, SA, SU.
- If instructor or room is not visible or is "-", set "".
- Convert Thai Buddhist Era years accurately: Gregorian = Buddhist - 543 (e.g. 2569 -> 2026, 2570 -> 2027).
- IMPORTANT: If an exam says "จัดสอบเอง", "TBA", or has no specific date/time, OMIT it or set "date": "", "start": "", "end": "" (NEVER invent a date or time).
- Preserve exact start and end times shown on each row.`;

    const requestBody = {
      contents: [{
        role: 'user',
        parts: [
          { text: promptText },
          { inlineData: { mimeType: state.impImage.mimeType, data: state.impImage.data } },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    };

    try {
      let resp = null;
      let data = null;
      try {
        const proxyRes = await fetch('/api/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: apiKey || undefined, model: 'gemini-3.5-flash-lite', ...requestBody }),
        });
        if (proxyRes.status !== 404 && proxyRes.status !== 405) {
          resp = proxyRes;
          data = await proxyRes.json();
        }
      } catch { }

      if (!resp) {
        if (!apiKey) throw new Error('กรุณาใส่ Gemini API Key ก่อนสแกนรูป');
        resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody) }
        );
        data = await resp.json();
      }

      if (!resp.ok || data?.error) {
        throw new Error(data?.error?.message || data?.message || `HTTP ${resp.status}`);
      }

      let rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      rawText = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(rawText);

      const newClasses = Array.isArray(parsed.classes) ? parsed.classes : [];
      const newExams = Array.isArray(parsed.exams) ? parsed.exams : [];
      const replace = $('impMergeMode').value === 'replace';

      if (newClasses.length > 0) {
        const mapped = newClasses.map((c, idx) => ({
          id: `imp-c-${Date.now()}-${idx}`,
          subject: c.subject || 'Untitled Class',
          day: ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].includes(c.day) ? c.day : 'MO',
          start: c.start || '09:00',
          end: c.end || '11:00',
          room: c.room || '',
          instructor: c.instructor || '',
        }));
        state.classes = replace ? mapped : [...state.classes, ...mapped];
      }

      if (newExams.length > 0) {
        const mapped = newExams.map((ex, idx) => {
          const validDate = /^\d{4}-\d{2}-\d{2}$/.test(ex.date || '') ? ex.date : '';
          return {
            id: `imp-e-${Date.now()}-${idx}`,
            subject: ex.subject || 'Untitled Exam',
            type: ex.type || 'Exam',
            date: validDate,
            start: validDate ? (ex.start || '09:00') : '',
            end: validDate ? (ex.end || '12:00') : '',
            room: ex.room || '',
            instructor: ex.instructor || '',
          };
        });
        state.exams = replace ? mapped : [...state.exams, ...mapped];
      }

      saveState();
      renderClasses();
      renderExams();
      renderCountdown();
      statusEl.textContent = `✓ นำเข้าสำเร็จ: ตารางเรียน ${newClasses.length} วิชา, ตารางสอบ ${newExams.length} วิชา`;
      toast(`นำเข้า ${newClasses.length} วิชาเรียน และ ${newExams.length} วิชาสอบแล้ว`);
    } catch (err) {
      statusEl.textContent = `⚠️ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  }

  // Events
  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.subpane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const sub = btn.dataset.sub;
      const paneId = sub === 'exams' ? 'paneExams' : sub === 'tasks' ? 'paneTasks' : 'paneClasses';
      $(paneId).classList.add('active');
    });
  });

  document.querySelectorAll('[data-tfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-tfilter]').forEach((b) => b.classList.remove('active-filter'));
      btn.classList.add('active-filter');
      state.taskFilter = btn.getAttribute('data-tfilter');
      renderTasks();
    });
  });

  $('btnToggleTimetable')?.addEventListener('click', () => {
    const sc = $('timetableScroll');
    sc.style.display = sc.style.display === 'none' ? 'block' : 'none';
  });

  $('btnViewClassGrid')?.addEventListener('click', () => {
    $('btnViewClassGrid').classList.add('active-filter');
    $('btnViewExamGrid').classList.remove('active-filter');
    $('timetableGrid').style.display = 'block';
    $('examTableGrid').style.display = 'none';
    $('timetableScroll').style.display = 'block';
  });

  $('btnViewExamGrid')?.addEventListener('click', () => {
    $('btnViewExamGrid').classList.add('active-filter');
    $('btnViewClassGrid').classList.remove('active-filter');
    $('timetableGrid').style.display = 'none';
    $('examTableGrid').style.display = 'block';
    $('timetableScroll').style.display = 'block';
  });

  $('btnToggleImporter').addEventListener('click', () => {
    const card = $('importerCard');
    card.style.display = card.style.display === 'none' ? 'block' : 'none';
  });
  $('btnCloseImporter').addEventListener('click', () => { $('importerCard').style.display = 'none'; });
  $('impDropZone').addEventListener('click', () => $('impFileInput').click());
  $('impFileInput').addEventListener('change', (e) => loadImpFile(e.target.files?.[0]));
  $('impDropZone').addEventListener('dragover', (e) => e.preventDefault());
  $('impDropZone').addEventListener('drop', (e) => {
    e.preventDefault();
    loadImpFile(e.dataTransfer?.files?.[0]);
  });
  $('btnScanSchedule').addEventListener('click', scanScheduleWithGemini);

  $('classForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.classes.push({
      id: String(Date.now()),
      subject: $('clsSubject').value.trim(),
      day: $('clsDay').value,
      start: $('clsStart').value,
      end: $('clsEnd').value,
      room: $('clsRoom').value.trim(),
      instructor: $('clsInstructor').value.trim(),
    });
    $('clsSubject').value = '';
    $('clsRoom').value = '';
    $('clsInstructor').value = '';
    saveState();
    renderClasses();
    toast('เพิ่มวิชาเรียนแล้ว');
  });

  $('examForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.exams.push({
      id: String(Date.now()),
      subject: $('exSubject').value.trim(),
      type: $('exType').value,
      date: $('exDate').value,
      start: $('exStart').value,
      end: $('exEnd').value,
      room: $('exRoom').value.trim(),
      instructor: $('exInstructor').value.trim(),
    });
    $('exSubject').value = '';
    $('exRoom').value = '';
    $('exInstructor').value = '';
    saveState();
    renderExams();
    renderCountdown();
    toast('เพิ่มตารางสอบแล้ว');
  });

  $('taskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.tasks.push({
      id: String(Date.now()),
      title: $('taskTitle').value.trim(),
      subject: $('taskSubject').value.trim(),
      due: $('taskDue').value,
      time: $('taskTime').value,
      priority: $('taskPriority').value,
      done: false,
    });
    $('taskTitle').value = '';
    $('taskSubject').value = '';
    saveState();
    renderTasks();
    renderCountdown();
    toast('เพิ่มงาน / การบ้านแล้ว');
  });

  $('gcalForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.gcalUrl = $('gcalInput').value.trim();
    saveState();
    renderGcalFrame();
    toast('อัปเดต Google Calendar แล้ว');
  });

  $('btnClearGcal').addEventListener('click', () => {
    state.gcalUrl = '';
    saveState();
    renderGcalFrame();
  });

  document.querySelectorAll('[data-gmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.gcalMode = btn.getAttribute('data-gmode');
      saveState();
      renderGcalFrame();
    });
  });

  $('btnExportIcs').addEventListener('click', exportIcs);

  // Parent suite sync (theme, lang, Gemini context)
  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'suite-prefs') {
      if (msg.theme === 'dark' || msg.theme === 'light') {
        state.theme = msg.theme;
        document.documentElement.setAttribute('data-theme', msg.theme);
      }
      if (msg.lang === 'th' || msg.lang === 'en') {
        state.lang = msg.lang;
        renderClasses();
        renderCountdown();
      }
    } else if (msg.type === 'request-gemini-context') {
      window.parent.postMessage({
        type: 'gemini-context',
        source: 'schedule',
        context: {
          classes: state.classes,
          exams: state.exams,
          tasks: state.tasks,
          googleCalendarConnected: Boolean(state.gcalUrl),
        },
      }, window.location.origin);
    }
  });

  // Boot
  loadState();
  $('exDate').value = offsetDate(7);
  $('taskDue').value = offsetDate(3);
  renderCountdown();
  renderClasses();
  renderExams();
  renderTasks();
  renderGcalFrame();
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'schedule-ready' }, window.location.origin);
  }
})();
