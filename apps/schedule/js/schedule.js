(function () {
  const STORAGE_KEY = 'physics_lab_schedule_v1';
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
    classes: [
      { id: 'c1', subject: 'Physics II (SC102)', day: 'MO', start: '09:00', end: '11:00', room: 'SCL-204' },
      { id: 'c2', subject: 'Physics Lab II', day: 'WE', start: '13:00', end: '16:00', room: 'Lab 302' },
    ],
    exams: [
      { id: 'e1', subject: 'Physics II', type: 'Midterm', date: offsetDate(14), start: '09:00', end: '12:00', room: 'Hall A' },
    ],
  };

  function offsetDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.classes)) state.classes = parsed.classes;
      if (Array.isArray(parsed.exams)) state.exams = parsed.exams;
      if (typeof parsed.gcalUrl === 'string') state.gcalUrl = parsed.gcalUrl;
      if (parsed.gcalMode) state.gcalMode = parsed.gcalMode;
    } catch {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        classes: state.classes,
        exams: state.exams,
        gcalUrl: state.gcalUrl,
        gcalMode: state.gcalMode,
      }));
    } catch {}
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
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
    return `${dateStr.replace(/-/g, '')}T${timeStr.replace(':', '')}00`;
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
    // If user pasted full <iframe src="..."> tag, extract src
    const iframeMatch = val.match(/src=["']([^"']+)["']/i);
    let urlStr = iframeMatch ? iframeMatch[1] : val;

    // If user entered a raw email or calendar ID (e.g. abc@gmail.com)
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

    const upcoming = state.exams
      .map((ex) => {
        const d = new Date(`${ex.date}T00:00:00`);
        const diffDays = Math.round((d - today) / 86400000);
        return { ...ex, diffDays };
      })
      .filter((x) => x.diffDays >= 0)
      .sort((a, b) => a.diffDays - b.diffDays);

    if (upcoming.length === 0) {
      box.innerHTML = '';
      return;
    }

    box.innerHTML = upcoming.map((ex) => {
      const urgent = ex.diffDays <= 7 ? 'urgent' : '';
      const dayLabel = ex.diffDays === 0
        ? (state.lang === 'th' ? 'วันนี้!' : 'Today!')
        : (state.lang === 'th' ? `อีก ${ex.diffDays} วัน` : `In ${ex.diffDays} days`);
      return `
        <div class="cd-pill ${urgent}">
          <div class="cd-days">⏳ ${dayLabel} · ${ex.type}</div>
          <div class="cd-name">${escapeHtml(ex.subject)}</div>
          <div class="cd-meta">${ex.date} · ${ex.start}-${ex.end} ${ex.room ? '· ' + escapeHtml(ex.room) : ''}</div>
        </div>
      `;
    }).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderClasses() {
    const list = $('classList');
    if (state.classes.length === 0) {
      list.innerHTML = `<div style="text-align:center;padding:18px;color:var(--text-subtle)">ยังไม่มีตารางเรียน</div>`;
      return;
    }
    const dayMap = DAY_NAMES[state.lang] || DAY_NAMES.th;
    list.innerHTML = state.classes.map((c) => {
      const gcalHref = buildGoogleCalendarLink({
        title: c.subject,
        date: nextDateForWeekday(c.day),
        start: c.start,
        end: c.end,
        location: c.room,
        details: 'Class Schedule from Physics Lab Suite',
        rrule: `FREQ=WEEKLY;BYDAY=${c.day}`,
      });
      return `
        <div class="sched-item">
          <div class="sched-item-info">
            <div class="sched-item-title">${escapeHtml(c.subject)}</div>
            <div class="sched-item-meta">${dayMap[c.day] || c.day} · ${c.start}–${c.end} ${c.room ? '· ' + escapeHtml(c.room) : ''}</div>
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
      });
    });
  }

  function renderExams() {
    const list = $('examList');
    if (state.exams.length === 0) {
      list.innerHTML = `<div style="text-align:center;padding:18px;color:var(--text-subtle)">ยังไม่มีตารางสอบ</div>`;
      return;
    }
    const sorted = [...state.exams].sort((a, b) => a.date.localeCompare(b.date));
    list.innerHTML = sorted.map((ex) => {
      const gcalHref = buildGoogleCalendarLink({
        title: `[${ex.type}] ${ex.subject}`,
        date: ex.date,
        start: ex.start,
        end: ex.end,
        location: ex.room,
        details: 'Exam Schedule from Physics Lab Suite',
      });
      return `
        <div class="sched-item">
          <div class="sched-item-info">
            <div class="sched-item-title">[${escapeHtml(ex.type)}] ${escapeHtml(ex.subject)}</div>
            <div class="sched-item-meta">${ex.date} · ${ex.start}–${ex.end} ${ex.room ? '· ' + escapeHtml(ex.room) : ''}</div>
          </div>
          <div class="sched-item-actions">
            <a class="btn btn-sm btn-soft" href="${gcalHref}" target="_blank" rel="noopener">+ Google Cal</a>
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
        'END:VEVENT'
      );
    }
    for (const ex of state.exams) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:ex-${ex.id}@physics-lab-suite`,
        `SUMMARY:[${ex.type}] ${ex.subject}`,
        `DTSTART:${toGcalStamp(ex.date, ex.start)}`,
        `DTEND:${toGcalStamp(ex.date, ex.end)}`,
        `LOCATION:${ex.room || ''}`,
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');

    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'class_and_exam_schedule.ics';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Downloaded class_and_exam_schedule.ics');
  }

  // Events
  document.querySelectorAll('.subtab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.subpane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.sub === 'exams' ? 'paneExams' : 'paneClasses').classList.add('active');
    });
  });

  $('classForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.classes.push({
      id: String(Date.now()),
      subject: $('clsSubject').value.trim(),
      day: $('clsDay').value,
      start: $('clsStart').value,
      end: $('clsEnd').value,
      room: $('clsRoom').value.trim(),
    });
    $('clsSubject').value = '';
    $('clsRoom').value = '';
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
    });
    $('exSubject').value = '';
    $('exRoom').value = '';
    saveState();
    renderExams();
    renderCountdown();
    toast('เพิ่มตารางสอบแล้ว');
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
          googleCalendarConnected: Boolean(state.gcalUrl),
        },
      }, window.location.origin);
    }
  });

  // Boot
  loadState();
  $('exDate').value = offsetDate(7);
  renderCountdown();
  renderClasses();
  renderExams();
  renderGcalFrame();
  if (window.parent !== window) {
    window.parent.postMessage({ type: 'schedule-ready' }, window.location.origin);
  }
})();
