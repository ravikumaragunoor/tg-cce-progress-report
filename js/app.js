/* ==========================================================================
   Telangana State CCE Progress Report Studio — Application Controller
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEY = 'tg_cce_progress_state_v2';
  const OLD_STORAGE_KEY = 'tg_cce_progress_state_v1';
  const {
    CO_CURRICULAR, MONTHS, FA_KEYS, FA_LABELS, SA_KEYS, SA_LABELS,
    GRADE_ORDER, toNumOrNull, fmtMark, getGradeClass,
    normalizeClassName, isSixSubjectClass, getSubjectsForClass,
    computeStudentReport, computeAttendanceSummary, computeClassAnalytics, createEmptyStudent
  } = window.CCE;

  function activeSubjects() {
    return getSubjectsForClass(state.school && state.school.className);
  }

  let state = loadState();
  const FORM_INPUT_MODE_KEY = 'tg_cce_form_input_mode_v1';
  let currentView = 'home';
  let currentFormSection = 'all';
  let currentFormInputMode = (function () {
    try { return localStorage.getItem(FORM_INPUT_MODE_KEY) || 'dropdown'; } catch (e) { return 'dropdown'; }
  })();
  let currentFaSheet = 'fa1';

  window.getFormInputMode = () => currentFormInputMode;
  window.setFormInputMode = (mode) => {
    currentFormInputMode = mode === 'keyboard' ? 'keyboard' : 'dropdown';
    try { localStorage.setItem(FORM_INPUT_MODE_KEY, currentFormInputMode); } catch (e) {}
    document.querySelectorAll('.mf-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.inputMode === currentFormInputMode);
    });
  };
  let currentSaSheet = 'sa1';
  const COM_MONTHS_KEY = 'tg_cce_com_custom_months_v1';
  let currentComExam = 'fa1';
  let currentComAttendPeriod = 'sofar';
  let currentComCustomMonths = loadComCustomMonths();
  let currentVerifyFilter = 'error';

  function loadComCustomMonths() {
    try {
      const raw = localStorage.getItem(COM_MONTHS_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {}
    return null;
  }

  function saveComCustomMonths(keys) {
    currentComCustomMonths = keys.slice();
    try { localStorage.setItem(COM_MONTHS_KEY, JSON.stringify(currentComCustomMonths)); } catch (e) {}
  }

  function getEnteredMonthKeys() {
    return MONTHS
      .filter((m) => state.students.some((s) => toNumOrNull(s.attendance && s.attendance[m.key]) !== null))
      .map((m) => m.key);
  }
  let highlightStudentId = null;
  let pendingImportState = null;

  // Share school details, state API & print orientation helper with Subject Teacher & Quick Entry modules
  window.getCCESchoolInfo = () => ({ ...state.school });
  window.CT_API = {
    getState: () => state,
    setClassName: (cls) => {
      state.school.className = normalizeClassName(cls);
      persistState();
      renderCurrentView();
    },
    saveAndRefresh: () => {
      persistState();
      renderCurrentView();
    },
    showToast
  };
  window.setPrintOrientation = function (orientation) {
    let styleEl = document.getElementById('dynamicPrintPageStyle');
    if (orientation === 'auto') {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'dynamicPrintPageStyle';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = orientation === 'landscape'
      ? '@page { size: A4 landscape; margin: 6mm; }'
      : '@page { size: A4 portrait; margin: 6mm; }';
  };

  // ---------- Helpers ----------
  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function loadState() {
    // Remove old deleted workbook data from browser storage if present
    try { localStorage.removeItem(OLD_STORAGE_KEY); } catch (e) {}

    let loaded = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.students)) {
          loaded = parsed;
        }
      }
    } catch (e) {
      console.warn('Could not read saved state:', e);
    }
    if (!loaded) {
      loaded = window.CCE.createBlankState('VIII');
    }
    if (!loaded._missingMarksZeroed) {
      window.CCE.fillMissingMarksWithZero(loaded);
      loaded._missingMarksZeroed = true;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded)); } catch (e) {}
    }
    return loaded;
  }

  let saveTimer = null;
  function persistState() {
    const ind = document.getElementById('saveIndicator');
    if (ind) ind.textContent = 'Saving...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        if (ind) ind.textContent = 'Auto-saved';
      } catch (e) {
        if (ind) ind.textContent = 'Save failed';
      }
    }, 180);
  }

  function showToast(msg, type) {
    const box = document.getElementById('toastContainer');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  function getSelectedStudent() {
    if (!state.students.length) return null;
    let found = state.students.find((s) => String(s.rollNo) === String(state.selectedRoll));
    if (!found) {
      found = state.students[0];
      state.selectedRoll = found.rollNo;
    }
    return found;
  }

  function getStudentIndex(stu) {
    return state.students.findIndex((s) => s.id === stu.id);
  }

  function sortStudents() {
    state.students.sort((a, b) => {
      if (a.rollNo === null && b.rollNo === null) return 0;
      if (a.rollNo === null) return 1;
      if (b.rollNo === null) return -1;
      return a.rollNo - b.rollNo;
    });
  }

  function gradeSpan(grade) {
    if (!grade) return '<span class="gr-badge grade-empty">—</span>';
    return `<span class="gr-badge ${getGradeClass(grade)}">${esc(grade)}</span>`;
  }

  let pendingTgLogo = undefined;
  let pendingSchoolLogo = undefined;

  function resizeLogoFile(file, onDone) {
    if (!file) return;
    if (file.type === 'image/svg+xml') {
      const r = new FileReader();
      r.onload = (ev) => onDone(String(ev.target.result || ''));
      r.readAsDataURL(file);
      return;
    }
    const r = new FileReader();
    r.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 240;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          onDone(canvas.toDataURL('image/png'));
        } catch (err) {
          onDone(String(ev.target.result || ''));
        }
      };
      img.onerror = () => onDone(String(ev.target.result || ''));
      img.src = ev.target.result;
    };
    r.readAsDataURL(file);
  }

  function renderLogoPreview(boxId, btnRemoveId, dataUrl, emptyText) {
    const box = document.getElementById(boxId);
    const rem = document.getElementById(btnRemoveId);
    if (box) {
      box.innerHTML = dataUrl
        ? `<img src="${dataUrl}" alt="${esc(emptyText)}" />`
        : `<span class="logo-placeholder">${esc(emptyText)}</span>`;
    }
    if (rem) rem.style.display = dataUrl ? 'inline-flex' : 'none';
  }

  function updateHeaderAndBadges() {
    const sch = state.school;
    const normCls = normalizeClassName(sch.className);
    const subjCount = activeSubjects().length;
    const isSix = isSixSubjectClass(normCls);

    // Header brand emblem: School Logo -> TG Logo -> default 'TG'
    const emblem = document.querySelector('.app-header .brand-emblem');
    if (emblem) {
      const hdrLogo = sch.schoolLogo || sch.tgLogo || '';
      emblem.classList.toggle('has-logo', !!hdrLogo);
      emblem.innerHTML = hdrLogo
        ? `<img src="${hdrLogo}" alt="School Emblem" />`
        : '<span>TG</span>';
    }

    // Dashboard Welcome Hero logo badges
    const dashLogos = document.getElementById('dashLogosRow');
    if (dashLogos) {
      if (sch.tgLogo || sch.schoolLogo) {
        dashLogos.style.display = 'flex';
        dashLogos.innerHTML = `
          ${sch.tgLogo ? `<span class="dash-logo-badge" title="Telangana State Emblem"><img src="${sch.tgLogo}" alt="Telangana Logo" /></span>` : ''}
          ${sch.schoolLogo ? `<span class="dash-logo-badge" title="${esc(sch.name)}"><img src="${sch.schoolLogo}" alt="School Logo" /></span>` : ''}
        `;
      } else {
        dashLogos.style.display = 'none';
        dashLogos.innerHTML = '';
      }
    }

    const clsSel = document.getElementById('headerClassSelect');
    if (clsSel) clsSel.value = ['VI', 'VII', 'VIII', 'IX', 'X'].includes(normCls) ? normCls : 'VIII';
    const drClsSel = document.getElementById('drawerClassSelect');
    if (drClsSel) drClsSel.value = ['VI', 'VII', 'VIII', 'IX', 'X'].includes(normCls) ? normCls : 'VIII';
    const drClsInfo = document.getElementById('mobileDrawerClassInfo');
    if (drClsInfo) drClsInfo.textContent = `Class ${normCls} - ${sch.section} · ${subjCount} Subj`;

    document.getElementById('headerSchoolName').textContent = sch.name;
    document.getElementById('headerSchoolSub').textContent =
      `${sch.location} · CCE Progress Report ${sch.academicYear} · Class ${normCls} - ${sch.section} (${subjCount} Core Subjects${isSix ? ', Bio excluded' : ''})`;
    document.getElementById('heroSchoolTitle').textContent = sch.name;
    document.getElementById('heroSchoolSub').textContent = sch.location;
    const metaYear = document.getElementById('metaYear');
    if (metaYear) metaYear.textContent = sch.academicYear;
    const metaClassSec = document.getElementById('metaClassSec');
    if (metaClassSec) metaClassSec.textContent = `${normCls} - ${sch.section}`;
    const metaSubjCount = document.getElementById('metaSubjCount');
    if (metaSubjCount) metaSubjCount.textContent = `${subjCount} Core${isSix ? ' (No Bio)' : ''}`;
    document.getElementById('sourceFileLabel').textContent =
      `Source: ${state.lastImportedFile || 'Uploaded Workbook'}`;

    const audit = window.Validator.validateState(state);
    const pill = document.getElementById('headerIssuePill');
    const tabBadge = document.getElementById('verifyTabBadge');
    const metaStatus = document.getElementById('metaDataStatus');

    if (audit.counts.error > 0) {
      pill.className = 'status-pill has-errors ct-only hide-tablet';
      pill.textContent = `${audit.counts.error} error${audit.counts.error === 1 ? '' : 's'} to verify`;
      tabBadge.className = 'tab-badge';
      tabBadge.textContent = String(audit.counts.error);
      if (metaStatus) {
        metaStatus.className = 'meta-pill meta-pill-status is-error';
        metaStatus.textContent = `${audit.counts.error} Error${audit.counts.error === 1 ? '' : 's'}`;
      }
    } else {
      pill.className = 'status-pill saved ct-only hide-tablet';
      pill.textContent = '0 range errors · Verified';
      tabBadge.className = 'tab-badge ok';
      tabBadge.textContent = '✓';
      if (metaStatus) {
        metaStatus.className = 'meta-pill meta-pill-status';
        metaStatus.textContent = state.students.length ? 'Verified' : 'Ready';
      }
    }
    return audit;
  }

  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.drawer-nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.drawerView === viewName);
    });
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === 'view-' + viewName);
    });
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCurrentView() {
    const audit = updateHeaderAndBadges();
    if (currentView === 'home') renderHome(audit);
    else if (currentView === 'students') renderStudentsView(audit);
    else if (currentView === 'form') renderMarkFormView();
    else if (currentView === 'fa') renderFaView();
    else if (currentView === 'sa') renderSaView();
    else if (currentView === 'combined') renderCombinedView();
    else if (currentView === 'report') renderReportView(audit);
    else if (currentView === 'student-dash' && window.StudentDash) window.StudentDash.render();
    else if (currentView === 'verify') renderVerifyView(audit);
    else if (currentView === 'attend') renderAttendView();
    else if (currentView === 'analytics') renderAnalyticsView();
  }

  // ---------- 1. Home / Launcher View ----------
  function renderHome(audit) {
    const subjCount = activeSubjects().length;
    const analytics = computeClassAnalytics(state.students, state.workingDays, state.school.className);
    const boys = state.students.filter((s) => s.sex === 'B').length;
    const girls = state.students.filter((s) => s.sex === 'G').length;
    const totalWd = MONTHS.reduce((a, m) => a + (toNumOrNull(state.workingDays[m.key]) || 0), 0);

    const totalStudents = state.students.length;
    const boysPct = totalStudents ? Math.round((boys / totalStudents) * 100) : 0;
    const girlsPct = totalStudents ? Math.round((girls / totalStudents) * 100) : 0;

    document.getElementById('homeKpiGrid').innerHTML = `
      <div class="kpi-card tone-teal">
        <div class="kpi-head">
          <div class="kpi-label">Total Students</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg></span>
        </div>
        <div class="kpi-value">${totalStudents}</div>
        <div class="kpi-sub">Active class roster</div>
      </div>
      <div class="kpi-card tone-navy">
        <div class="kpi-head">
          <div class="kpi-label">Boys &amp; Girls</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><circle cx="9" cy="7" r="3"/><circle cx="17" cy="7" r="3"/><path d="M3 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1"/><path d="M14 15.2a4 4 0 0 1 7 3.8v1"/></svg></span>
        </div>
        <div class="kpi-value">${boys}<span class="kpi-sep">/</span>${girls}</div>
        <div class="kpi-sub">${boysPct}% Boys · ${girlsPct}% Girls</div>
      </div>
      <div class="kpi-card ${audit.counts.error > 0 ? 'danger' : 'success'}">
        <div class="kpi-head">
          <div class="kpi-label">Out-of-Range Errors</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg></span>
        </div>
        <div class="kpi-value">${audit.counts.error}</div>
        <div class="kpi-sub">${audit.counts.warning} blank/absent warnings</div>
      </div>
      <div class="kpi-card tone-teal">
        <div class="kpi-head">
          <div class="kpi-label">Class Annual Avg</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>
        </div>
        <div class="kpi-value">${analytics.avgAnnualPct.toFixed(1)}%</div>
        <div class="kpi-bar"><span style="width:${Math.min(100, Math.max(0, analytics.avgAnnualPct)).toFixed(1)}%;"></span></div>
        <div class="kpi-sub">${subjCount} core subjects (600M)</div>
      </div>
      <div class="kpi-card success">
        <div class="kpi-head">
          <div class="kpi-label">Overall Pass Rate</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></span>
        </div>
        <div class="kpi-value">${analytics.overallPassRate.toFixed(1)}%</div>
        <div class="kpi-bar is-emerald"><span style="width:${Math.min(100, Math.max(0, analytics.overallPassRate)).toFixed(1)}%;"></span></div>
        <div class="kpi-sub">${analytics.overallPassCount} / ${totalStudents} no Grade E</div>
      </div>
      <div class="kpi-card accent">
        <div class="kpi-head">
          <div class="kpi-label">Avg Attendance</div>
          <span class="kpi-icon"><svg class="ico ico-sm" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span>
        </div>
        <div class="kpi-value">${analytics.avgAttendancePct.toFixed(1)}%</div>
        <div class="kpi-bar is-gold"><span style="width:${Math.min(100, Math.max(0, analytics.avgAttendancePct)).toFixed(1)}%;"></span></div>
        <div class="kpi-sub">${totalWd} total working days</div>
      </div>
    `;

    // Flagged student IDs for red chips
    const errorStudentIds = new Set(audit.issues.filter((i) => i.severity === 'error').map((i) => i.studentId));
    const chipsContainer = document.getElementById('launcherRosterChips');
    // Empty state button handler inside Home launcher
    if (state.students.length === 0) {
      chipsContainer.innerHTML = `
        <div style="width:100%; padding:16px; border:1px dashed var(--primary-border); border-radius:8px; background:var(--surface-subtle); text-align:center;">
          <div style="font-size:13.5px; font-weight:700; color:var(--primary); margin-bottom:4px;">Ready for Your Class Data</div>
          <div style="font-size:12.5px; color:var(--ink-muted); margin-bottom:12px;">Download a blank Excel template on the right, fill in your students &amp; marks, and click <strong>Upload Excel (.xlsx)</strong> — or load 10 demo students to test everything.</div>
          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-primary" data-trigger-upload="true">Upload Filled Excel (.xlsx)</button>
            <button type="button" class="btn btn-sm" data-goto-students="true">Add Students Manually</button>
            <button type="button" class="btn btn-sm" data-load-demo="true">Load 10 Demo Students</button>
          </div>
        </div>
      `;
    } else {
      chipsContainer.innerHTML = state.students.map((s) => {
        const flagged = errorStudentIds.has(s.id);
        return `<button type="button" class="roster-chip ${flagged ? 'has-flag' : ''}" data-open-roll="${esc(s.rollNo)}" title="${flagged ? 'Has out-of-range error — click to inspect' : 'Open report card'}">
          <strong>#${esc(s.rollNo ?? '?')}</strong> ${esc(s.name)}
        </button>`;
      }).join('');
    }

    // Blank Excel templates & format summary card
    const sheetTags = ['INSTRUCTIONS', 'STUDENTS', 'FA I', 'FA II', 'SA I', 'FA III', 'FA IV', 'SA II', 'ATTENDANCE']
      .map((name) => `<span class="verify-chip ok">${esc(name)} <span>✓</span></span>`).join('');

    const errors = audit.issues.filter((i) => i.severity === 'error');
    const templateLinksHtml = `
      <div class="home-tpl-block">
        <div class="home-tpl-title">Download Styled Blank Templates (.xlsx)</div>
        <div class="home-tpl-grid">
          <a href="templates/TG_CCE_Template_Class_VI_VII_6_Subjects.xlsx" download class="btn btn-sm btn-outline-teal">
            <span>VI–VII (6 Subj)</span><span>↓</span>
          </a>
          <a href="templates/TG_CCE_Template_Class_VIII_X_7_Subjects.xlsx" download class="btn btn-sm btn-outline-teal">
            <span>VIII–X (7 Subj)</span><span>↓</span>
          </a>
        </div>
      </div>
    `;

    let statusBlock = '';
    if (state.students.length === 0) {
      statusBlock = `
        <div style="margin-top:12px; padding:12px; border-radius:10px; background:var(--primary-soft); border:1px solid var(--primary-border); font-size:12px; color:var(--ink-muted);">
          Includes styled teal headers, frozen panes, Excel max-mark validation, Gender/Class dropdowns, live totals, and auto-linked student names from <strong>STUDENTS</strong>.
        </div>
      `;
    } else if (errors.length === 0) {
      statusBlock = `<div class="status-banner-ok">
        All ${state.students.length} students' marks, roll numbers, and attendance entries are within Telangana CCE limits.
      </div>`;
    } else {
      statusBlock = `<div class="status-banner-err">
        <div style="font-size:12px; font-weight:700; color:var(--danger); margin-bottom:6px;">
          ${errors.length} Critical Data Anomal${errors.length === 1 ? 'y' : 'ies'} Detected:
        </div>
        <ul style="margin:0; padding-left:18px; font-size:12px; color:var(--ink); display:grid; gap:3px;">
          ${errors.slice(0, 5).map((e) => `<li><strong>${esc(e.sheet)}:</strong> ${esc(e.message)}</li>`).join('')}
        </ul>
      </div>`;
    }

    document.getElementById('homeVerifySummary').innerHTML = `
      <div style="font-size:11.5px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px; color:var(--ink-muted); margin-bottom:4px;">9-Sheet Upload Template Format</div>
      <div class="verify-grid">${sheetTags}</div>
      ${statusBlock}
      ${templateLinksHtml}
    `;
  }

  // ---------- 2. Official Progress Report Card ----------
  function buildReportCardHTML(stu, auditIssuesForStu, options) {
    const opts = options || {};
    const SUBJECTS = activeSubjects();
    const isSix = isSixSubjectClass(state.school.className);
    const r = computeStudentReport(stu, state.workingDays, state.school.className);
    const sch = state.school;
    const stuErrors = (auditIssuesForStu || []).filter((i) => i.severity === 'error');

    const isOorFa = (fk, subjId, toolIdx) => {
      const s = SUBJECTS.find((x) => x.id === subjId);
      const val = stu[fk] && stu[fk][subjId] ? toNumOrNull(stu[fk][subjId][toolIdx]) : null;
      return val !== null && (val < 0 || val > s.faToolMax);
    };
    const isOorSa = (sk, subjId) => {
      const s = SUBJECTS.find((x) => x.id === subjId);
      const val = stu[sk] ? toNumOrNull(stu[sk][subjId]) : null;
      return val !== null && (val < 0 || val > s.saMax);
    };
    const isOorAtt = (mKey) => {
      const wd = toNumOrNull(state.workingDays[mKey]) || 0;
      const p = stu.attendance ? toNumOrNull(stu.attendance[mKey]) : null;
      return p !== null && (p < 0 || (wd > 0 && p > wd));
    };

    const alertHtml = (!opts.forPrint && stuErrors.length > 0) ? `
      <div class="rc-alert-strip">
        <span>⚠ <strong>${stuErrors.length} data error${stuErrors.length === 1 ? '' : 's'} on this card:</strong> ${stuErrors.map((e) => esc(e.message)).join(' · ')}</span>
        <button type="button" class="btn btn-xs btn-danger-outline" data-goto-verify="true">Fix in Audit Hub</button>
      </div>
    ` : '';

    // Table 1: FA 1 | FA 2 | SUMMATIVE 1 | FA 3
    const term1RowsHtml = r.subjects.map((sr, idx) => {
      const s = sr.subject;
      const fa1Cells = sr.fa.fa1.tools.map((v, ti) =>
        `<td class="${isOorFa('fa1', s.id, ti) ? 'oor-cell' : ''}">${fmtMark(v)}</td>`
      ).join('');
      const fa2Cells = sr.fa.fa2.tools.map((v, ti) =>
        `<td class="${isOorFa('fa2', s.id, ti) ? 'oor-cell' : ''}">${fmtMark(v)}</td>`
      ).join('');
      const fa3Cells = sr.fa.fa3.tools.map((v, ti) =>
        `<td class="${isOorFa('fa3', s.id, ti) ? 'oor-cell' : ''}">${fmtMark(v)}</td>`
      ).join('');
      return `
        <tr>
          <td>${idx + 1}</td>
          <td class="subj-name">${esc(s.name)}${s.isSecondLang ? ' <span style="font-size:8px; color:#6b7280; font-weight:700;" title="Second Language grading scale">(2L)</span>' : ''}</td>
          ${fa1Cells}
          <td class="tint-col">${fmtMark(sr.fa.fa1.total)}</td>
          <td>${gradeSpan(sr.fa.fa1.grade)}</td>
          ${fa2Cells}
          <td class="tint-col">${fmtMark(sr.fa.fa2.total)}</td>
          <td>${gradeSpan(sr.fa.fa2.grade)}</td>
          <td>${fmtMark(sr.term1.faAvg)}</td>
          <td>${gradeSpan(sr.term1.faGrade)}</td>
          <td class="${isOorSa('sa1', s.id) ? 'oor-cell' : ''}">${fmtMark(sr.term1.saMark)}</td>
          <td>${gradeSpan(sr.term1.saGrade)}</td>
          <td class="tint-col">${fmtMark(sr.term1.total)}</td>
          <td>${gradeSpan(sr.term1.totalGrade)}</td>
          ${fa3Cells}
          <td class="tint-col">${fmtMark(sr.fa.fa3.total)}</td>
          <td>${gradeSpan(sr.fa.fa3.grade)}</td>
        </tr>
      `;
    }).join('');

    // Table 2: FA 4 | SUMMATIVE 2 & ANNUAL RESULT | CO-CURRICULAR
    const term2RowsHtml = r.subjects.map((sr, idx) => {
      const s = sr.subject;
      const fa4Cells = sr.fa.fa4.tools.map((v, ti) =>
        `<td class="${isOorFa('fa4', s.id, ti) ? 'oor-cell' : ''}">${fmtMark(v)}</td>`
      ).join('');

      let coCells = '';
      if (idx < 4) {
        const cr = r.coCurricular.rows[idx];
        coCells = `
          <td class="co-name" colspan="3">${esc(cr.item.name)}</td>
          <td colspan="2">${fmtMark(cr.sa1)}</td>
          <td colspan="2">${fmtMark(cr.sa2)}</td>
          <td class="tint-col" colspan="2">${fmtMark(cr.total)}</td>
          <td colspan="2">${gradeSpan(cr.grade)}</td>
        `;
      } else if (idx === 4) {
        const span = isSix ? 1 : 2;
        coCells = `
          <td class="co-name" colspan="3" rowspan="${span}" style="background:#f3eaf1; font-weight:800;">Total / Grade (400M)</td>
          <td colspan="2" rowspan="${span}" style="background:#f3eaf1; font-weight:800;">${fmtMark(r.coCurricular.sa1Total)}</td>
          <td colspan="2" rowspan="${span}" style="background:#f3eaf1; font-weight:800;">${fmtMark(r.coCurricular.sa2Total)}</td>
          <td class="tint-col" colspan="2" rowspan="${span}">${fmtMark(r.coCurricular.total)}</td>
          <td colspan="2" rowspan="${span}" style="background:#f3eaf1;">${gradeSpan(r.coCurricular.grade)}</td>
        `;
      } else if ((isSix && idx === 5) || (!isSix && idx === 6)) {
        const meanGpa = r.annualTotal.avgSubjectGpa !== null ? r.annualTotal.avgSubjectGpa.toFixed(2) : '—';
        const pctStr = r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '—';
        coCells = `
          <td colspan="11" style="background:#f7faf9; font-size:9px; color:#334155; text-align:left; padding:3px 6px;">
            <strong>Annual %:</strong> ${pctStr} &nbsp;|&nbsp;
            <strong>Mean Subj GPA:</strong> ${meanGpa} &nbsp;|&nbsp;
            <strong>Overall GPA:</strong> ${r.annualTotal.gpa ?? '—'}
          </td>
        `;
      }

      return `
        <tr>
          <td>${idx + 1}</td>
          <td class="subj-name">${esc(s.name)}${s.isSecondLang ? ' <span style="font-size:8px; color:#6b7280; font-weight:700;" title="Second Language grading scale">(2L)</span>' : ''}</td>
          ${fa4Cells}
          <td class="tint-col">${fmtMark(sr.fa.fa4.total)}</td>
          <td>${gradeSpan(sr.fa.fa4.grade)}</td>
          <td>${fmtMark(sr.annual.faAvg)}</td>
          <td>${gradeSpan(sr.annual.faGrade)}</td>
          <td class="${isOorSa('sa2', s.id) ? 'oor-cell' : ''}">${fmtMark(sr.annual.saMark)}</td>
          <td>${gradeSpan(sr.annual.saGrade)}</td>
          <td class="tint-col">${fmtMark(sr.annual.total)}</td>
          <td>${gradeSpan(sr.annual.totalGrade)}</td>
          <td style="font-weight:700;">${sr.annual.gp !== null ? sr.annual.gp : ''}</td>
          ${coCells}
        </tr>
      `;
    }).join('');

    // Attendance cells
    const attMonthHeaders = r.attendance.months.map((m) => `<th>${m.label}</th>`).join('');
    const attWdCells = r.attendance.months.map((m) => `<td>${m.workingDays}</td>`).join('');
    const attPresentCells = r.attendance.months.map((m) =>
      `<td class="${isOorAtt(m.key) ? 'oor-cell' : ''}">${m.present !== null ? fmtMark(m.present) : ''}</td>`
    ).join('');
    const attPctCells = r.attendance.months.map((m) =>
      `<td class="${isOorAtt(m.key) ? 'oor-cell' : ''}">${m.pct !== null ? Math.round(m.pct) + '%' : ''}</td>`
    ).join('');

    const h = stu.health || {};
    const rem = stu.remarks || {};

    return `
      <article class="report-card">
        <header class="rc-top-banner">
          <div class="rc-crest ${sch.tgLogo ? 'has-logo' : ''}">${sch.tgLogo ? `<img src="${sch.tgLogo}" alt="Telangana Logo" />` : 'TG'}</div>
          <div class="rc-school-info">
            <h2 class="rc-school-name">${esc(sch.name)}</h2>
            <p class="rc-school-loc">${esc(sch.location)}</p>
            <span class="rc-report-badge">CONTINUOUS &amp; COMPREHENSIVE EVALUATION (CCE) · PROGRESS REPORT</span>
          </div>
          ${sch.schoolLogo ? `<div class="rc-crest has-logo" style="margin-right:6px;"><img src="${sch.schoolLogo}" alt="School Logo" /></div>` : ''}
          <div class="rc-year-box">
            Academic Year
            <strong>${esc(sch.academicYear)}</strong>
          </div>
        </header>

        <div class="rc-student-strip">
          <div class="rc-meta-cell">
            <span class="rc-meta-label">Name:</span>
            <span class="rc-meta-val">${esc(stu.name)}</span>
          </div>
          <div class="rc-meta-cell">
            <span class="rc-meta-label">Father's Name:</span>
            <span class="rc-meta-val">${esc(stu.fatherName || '—')}</span>
          </div>
          <div class="rc-meta-cell">
            <span class="rc-meta-label">Class:</span>
            <span class="rc-meta-val">${esc(sch.className)}</span>
          </div>
          <div class="rc-meta-cell">
            <span class="rc-meta-label">Sec:</span>
            <span class="rc-meta-val">${esc(sch.section)}</span>
          </div>
          <div class="rc-meta-cell">
            <span class="rc-meta-label">Sex:</span>
            <span class="rc-meta-val">${stu.sex === 'G' ? 'Girl' : stu.sex === 'B' ? 'Boy' : '—'}</span>
          </div>
          <div class="rc-meta-cell rc-meta-roll">
            <span class="rc-meta-label">Roll No:</span>
            <span class="rc-meta-val">${esc(stu.rollNo ?? '—')}</span>
          </div>
        </div>

        ${alertHtml}

        <!-- Table 1: FA 1 | FA 2 | SUMMATIVE 1 | FA 3 -->
        <table class="rc-table">
          <colgroup>
            <col style="width:2.5%" />
            <col style="width:10.5%" />
            <col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.3%" /><col style="width:3.9%" /><col style="width:3.6%" />
            <col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.3%" /><col style="width:3.9%" /><col style="width:3.6%" />
            <col style="width:4.1%" /><col style="width:3.6%" /><col style="width:4.3%" /><col style="width:3.6%" /><col style="width:4.4%" /><col style="width:3.6%" />
            <col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.1%" /><col style="width:3.3%" /><col style="width:3.9%" /><col style="width:3.6%" />
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2">Sl</th>
              <th rowspan="2">Subject</th>
              <th colspan="6" class="sec-head">FA 1 (${isSix ? '20M' : '20M / Sci 10M'})</th>
              <th colspan="6" class="sec-head">FA 2 (${isSix ? '20M' : '20M / Sci 10M'})</th>
              <th colspan="6" class="sec-head tint-head">Summative 1 (Term I)</th>
              <th colspan="6" class="sec-head">FA 3 (${isSix ? '20M' : '20M / Sci 10M'})</th>
            </tr>
            <tr>
              <th>1</th><th>2</th><th>3</th><th>4</th><th>Tot</th><th>Gr</th>
              <th>1</th><th>2</th><th>3</th><th>4</th><th>Tot</th><th>Gr</th>
              <th>FA1+2 Avg</th><th>Gr</th><th>SA 1 80M</th><th>Gr</th><th>Tot 100M</th><th>Gr</th>
              <th>1</th><th>2</th><th>3</th><th>4</th><th>Tot</th><th>Gr</th>
            </tr>
          </thead>
          <tbody>
            ${term1RowsHtml}
            <tr class="total-row">
              <td></td>
              <td class="subj-name">TOTAL</td>
              <td colspan="4"></td>
              <td>${fmtMark(r.totals.fa1.total)}</td>
              <td>${gradeSpan(r.totals.fa1.grade)}</td>
              <td colspan="4"></td>
              <td>${fmtMark(r.totals.fa2.total)}</td>
              <td>${gradeSpan(r.totals.fa2.grade)}</td>
              <td colspan="4" style="font-size:9px; text-align:right; padding-right:5px;">Term I Grand Total →</td>
              <td>${fmtMark(r.term1Total.total)}</td>
              <td>${gradeSpan(r.term1Total.grade)}</td>
              <td colspan="4"></td>
              <td>${fmtMark(r.totals.fa3.total)}</td>
              <td>${gradeSpan(r.totals.fa3.grade)}</td>
            </tr>
          </tbody>
        </table>

        <!-- Table 2: FA 4 | SUMMATIVE 2 & ANNUAL | CO-CURRICULAR -->
        <table class="rc-table">
          <colgroup>
            <col style="width:2.5%" />
            <col style="width:10.5%" />
            <col style="width:3.2%" /><col style="width:3.2%" /><col style="width:3.2%" /><col style="width:3.4%" /><col style="width:3.9%" /><col style="width:3.6%" />
            <col style="width:4.3%" /><col style="width:3.7%" /><col style="width:4.4%" /><col style="width:3.7%" /><col style="width:4.5%" /><col style="width:3.7%" /><col style="width:3.4%" />
            <col style="width:4.5%" /><col style="width:4.5%" /><col style="width:4.5%" />
            <col style="width:3.2%" /><col style="width:3.2%" /><col style="width:3.2%" /><col style="width:3.2%" /><col style="width:3.5%" /><col style="width:3.5%" /><col style="width:2.8%" /><col style="width:2.8%" />
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2">Sl</th>
              <th rowspan="2">Subject</th>
              <th colspan="6" class="sec-head">FA 4 (${isSix ? '20M' : '20M / Sci 10M'})</th>
              <th colspan="7" class="sec-head tint-head">Summative 2 &amp; Annual Result</th>
              <th colspan="3" rowspan="2" class="sec-head">Co-Curricular Subjects</th>
              <th colspan="2" rowspan="2">SA 1<br/>50M</th>
              <th colspan="2" rowspan="2">SA 2<br/>50M</th>
              <th colspan="2" rowspan="2">Tot<br/>100M</th>
              <th colspan="2" rowspan="2">Gr</th>
            </tr>
            <tr>
              <th>1</th><th>2</th><th>3</th><th>4</th><th>Tot</th><th>Gr</th>
              <th>4 FA Avg</th><th>Gr</th><th>SA 2 80M</th><th>Gr</th><th>Tot 100M</th><th>Gr</th><th>GPA</th>
            </tr>
          </thead>
          <tbody>
            ${term2RowsHtml}
            <tr class="total-row">
              <td></td>
              <td class="subj-name">TOTAL</td>
              <td colspan="4"></td>
              <td>${fmtMark(r.totals.fa4.total)}</td>
              <td>${gradeSpan(r.totals.fa4.grade)}</td>
              <td colspan="4" style="font-size:9px; text-align:right; padding-right:5px;">Annual Grand Total →</td>
              <td>${fmtMark(r.annualTotal.total)}</td>
              <td>${gradeSpan(r.annualTotal.grade)}</td>
              <td>${r.annualTotal.gpa ?? '—'}</td>
              <td colspan="11" style="font-size:9px; text-align:left; padding-left:6px; background:#f8fafc;">
                Result Status:
                <strong style="color:${r.failedSubjectsAnnual.length === 0 ? '#0d6e47' : '#b42318'};">
                  ${r.failedSubjectsAnnual.length === 0 ? 'PROMOTED / ALL PASS' : 'NEEDS IMPROVEMENT (' + esc(r.failedSubjectsAnnual.join(', ')) + ')'}
                </strong>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Table 3: Health | Attendance | Principal Remarks -->
        <div class="rc-bottom-grid">
          <div class="rc-box">
            <div class="rc-box-title">Health Checkup</div>
            <div class="rc-health-fields">
              <div class="rc-health-row">
                <label>Height (cm)</label>
                <input class="rc-inline-input" data-health="height" data-stu-id="${esc(stu.id)}" value="${esc(h.height || '')}" placeholder="—" />
              </div>
              <div class="rc-health-row">
                <label>Weight (kg)</label>
                <input class="rc-inline-input" data-health="weight" data-stu-id="${esc(stu.id)}" value="${esc(h.weight || '')}" placeholder="—" />
              </div>
              <div class="rc-health-row">
                <label>Vision</label>
                <input class="rc-inline-input" data-health="vision" data-stu-id="${esc(stu.id)}" value="${esc(h.vision || '')}" placeholder="—" />
              </div>
              <div class="rc-health-row" style="border-bottom:none;">
                <label>Blood Grp</label>
                <input class="rc-inline-input" data-health="bloodGroup" data-stu-id="${esc(stu.id)}" value="${esc(h.bloodGroup || '')}" placeholder="—" />
              </div>
            </div>
          </div>

          <div class="rc-box">
            <div class="rc-box-title">Attendance Particulars</div>
            <table class="rc-att-table">
              <thead>
                <tr>
                  <th style="width:78px;">Month</th>
                  ${attMonthHeaders}
                  <th style="width:42px;">TOT</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="row-lbl">Working Days</td>
                  ${attWdCells}
                  <td style="font-weight:800;">${r.attendance.totalWorkingDays}</td>
                </tr>
                <tr>
                  <td class="row-lbl">Days Present</td>
                  ${attPresentCells}
                  <td style="font-weight:800;">${fmtMark(r.attendance.totalPresent)}</td>
                </tr>
                <tr>
                  <td class="row-lbl">Percentage</td>
                  ${attPctCells}
                  <td style="font-weight:800; background:var(--report-tint);">${r.attendance.pctRounded}%</td>
                </tr>
                <tr>
                  <td class="row-lbl">Teacher Sign</td>
                  <td colspan="5" class="sign-cell"></td>
                  <td colspan="7" class="sign-cell"></td>
                </tr>
                <tr>
                  <td class="row-lbl">Principal Sign</td>
                  <td colspan="5" class="sign-cell"></td>
                  <td colspan="7" class="sign-cell"></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="rc-box">
            <div class="rc-box-title">Principal Opinion</div>
            <table class="rc-remarks-table">
              <thead>
                <tr>
                  <th style="width:36px;">Exam</th>
                  <th>Principal Remarks</th>
                  <th style="width:66px;">Sign &amp; Date</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="text-align:center; font-weight:800;">SA I</td>
                  <td><textarea class="rc-remarks-textarea" data-remark="sa1" data-stu-id="${esc(stu.id)}" placeholder="Enter SA I remarks...">${esc(rem.sa1 || '')}</textarea></td>
                  <td></td>
                </tr>
                <tr>
                  <td style="text-align:center; font-weight:800;">SA II</td>
                  <td><textarea class="rc-remarks-textarea" data-remark="sa2" data-stu-id="${esc(stu.id)}" placeholder="Enter SA II remarks...">${esc(rem.sa2 || '')}</textarea></td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <footer class="rc-legend">
          <div style="width:100%;">
            <table style="width:100%; border-collapse:collapse; font-size:8.5px; text-align:center; margin-bottom:4px;">
              <thead>
                <tr style="background:#e6efef; color:#0f4c4c;">
                  <th style="border:1px solid #9aa5ab; padding:2px 4px; text-align:left; width:130px;">Grade Scale</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('A1')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('A2')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('B1')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('B2')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('C1')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('C2')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('D')}</th>
                  <th style="border:1px solid #9aa5ab; padding:2px 3px;">${gradeSpan('E')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style="border:1px solid #9aa5ab; padding:2px 4px; text-align:left; font-weight:700;">Main Subjects (%)</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">91–100</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">81–90</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">71–80</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">61–70</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">51–60</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">41–50</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">35–40</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">0–34</td>
                </tr>
                <tr>
                  <td style="border:1px solid #9aa5ab; padding:2px 4px; text-align:left; font-weight:700;">Second Lang — Hindi (2L) (%)</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">91–100</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">80–90</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">68–79</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">56–67</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">44–55</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">32–43</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">20–31</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">0–19</td>
                </tr>
                <tr style="background:#faf9f6; font-weight:700;">
                  <td style="border:1px solid #9aa5ab; padding:2px 4px; text-align:left;">Grade Points (GP)</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">10</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">9</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">8</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">7</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">6</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">5</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">4</td>
                  <td style="border:1px solid #9aa5ab; padding:2px 3px;">3</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style="width:100%; display:flex; justify-content:space-between; align-items:center;">
            <span><strong>Note:</strong> Second Language (Hindi) uses its dedicated grading scale (2L).</span>
            <span>
              ${sch.classTeacher ? `Class Teacher: <strong>${esc(sch.classTeacher)}</strong> &nbsp;|&nbsp; ` : ''}
              ${sch.principalName ? `Principal: <strong>${esc(sch.principalName)}</strong>` : 'Parent / Guardian Signature: ________________'}
            </span>
          </div>
        </footer>
      </article>
    `;
  }

  function renderReportView(audit) {
    const stu = getSelectedStudent();
    const sel = document.getElementById('reportStudentSelect');
    sel.innerHTML = state.students.map((s) =>
      `<option value="${esc(s.rollNo)}" ${stu && s.id === stu.id ? 'selected' : ''}>Roll ${esc(s.rollNo ?? '?')} — ${esc(s.name)} (${esc(s.sex)})</option>`
    ).join('');

    if (!stu) {
      document.getElementById('reportCardContainer').innerHTML = '<div class="card"><div class="card-body">No students found. Upload an Excel file or add a student.</div></div>';
      return;
    }

    const idx = getStudentIndex(stu);
    document.getElementById('btnPrevStudent').disabled = idx <= 0;
    document.getElementById('btnNextStudent').disabled = idx >= state.students.length - 1;
    document.getElementById('reportQuickMeta').textContent = `Card ${idx + 1} of ${state.students.length}`;

    const oc = window.OfficialCard;
    const fmt = oc ? oc.getFormat() : 'cce';
    document.querySelectorAll('#reportFormatToggle .rc-fmt-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.rcFmt === fmt);
    });
    const resSel = document.getElementById('reportResultMode');
    if (resSel && oc) {
      resSel.value = oc.getResultMode();
      resSel.style.display = fmt === 'govt' ? '' : 'none';
    }
    const btnOne = document.getElementById('btnPrintSingle');
    const btnBatch = document.getElementById('btnPrintBatch');
    if (btnOne) btnOne.textContent = fmt === 'govt' ? 'Print Card (A4 Portrait)' : 'Print Card (A4 Landscape)';
    if (btnBatch) btnBatch.textContent = fmt === 'govt' ? 'Batch Print All (Portrait)' : 'Batch Print All (Landscape)';

    const stuIssues = audit.issues.filter((i) => i.studentId === stu.id);
    if (fmt === 'govt' && oc) {
      document.getElementById('reportCardContainer').innerHTML = oc.buildHTML(state, stu);
    } else {
      document.getElementById('reportCardContainer').innerHTML = buildReportCardHTML(stu, stuIssues);
    }
  }

  // ---------- 3. Verify & Audit Hub ----------
  function renderVerifyView(audit) {
    document.getElementById('verifyKpiGrid').innerHTML = `
      <div class="kpi-card ${audit.counts.error > 0 ? 'danger' : 'success'}">
        <div class="kpi-label">Out-of-Range Errors</div>
        <div class="kpi-value">${audit.counts.error}</div>
        <div class="kpi-sub">Marks or attendance exceeding max</div>
      </div>
      <div class="kpi-card accent">
        <div class="kpi-label">Blank / Absent Warnings</div>
        <div class="kpi-value">${audit.counts.warning}</div>
        <div class="kpi-sub">Missing FA/SA/Co-Curr entries</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Formatting Notes</div>
        <div class="kpi-value">${audit.counts.info}</div>
        <div class="kpi-sub">Extra spaces, name cleanup</div>
      </div>
      <div class="kpi-card success">
        <div class="kpi-label">Formula Fixes Applied</div>
        <div class="kpi-value">${audit.formulaAudit.filter((f) => f.status === 'fixed').length}</div>
        <div class="kpi-sub">Excel VLOOKUP &amp; divisor bugs fixed</div>
      </div>
    `;

    // Update filter pills with counts
    document.querySelectorAll('#verifyFilterBar .filter-pill').forEach((btn) => {
      const f = btn.dataset.filter;
      btn.classList.toggle('active', f === currentVerifyFilter);
      if (f === 'error') btn.textContent = `Errors (${audit.counts.error})`;
      if (f === 'warning') btn.textContent = `Warnings (${audit.counts.warning})`;
      if (f === 'info') btn.textContent = `Formatting (${audit.counts.info})`;
      if (f === 'all') btn.textContent = `All Issues (${audit.counts.total})`;
    });

    const filtered = currentVerifyFilter === 'all'
      ? audit.issues
      : audit.issues.filter((i) => i.severity === currentVerifyFilter);

    const listEl = document.getElementById('verifyIssueList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="padding:18px; text-align:center; border:1px dashed var(--success-border); background:var(--success-soft); color:var(--success); border-radius:8px; font-weight:600;">
        No ${currentVerifyFilter === 'all' ? '' : currentVerifyFilter + ' '}issues found! Everything in this category is clean.
      </div>`;
    } else {
      listEl.innerHTML = filtered.slice(0, 120).map((item) => `
        <div class="issue-item ${item.severity}">
          <div style="flex:1; min-width:240px;">
            <div class="issue-badges">
              <span class="badge badge-${item.severity}">${esc(item.severity)}</span>
              <span class="badge badge-info">${esc(item.sheet)}</span>
              <span style="font-size:11.5px; color:var(--ink-soft); font-weight:600;">${esc(item.category)}</span>
            </div>
            <h4 class="issue-title">${esc(item.message)}</h4>
            <p class="issue-detail">${esc(item.detail)}</p>
          </div>
          <div class="issue-actions">
            ${item.suggestedFix ? `<button type="button" class="btn btn-sm btn-primary" data-apply-fix="${esc(item.id)}">${esc(item.suggestedFix.label)}</button>` : ''}
            ${item.tab ? `<button type="button" class="btn btn-sm" data-jump-tab="${esc(item.tab)}" data-jump-stu="${esc(item.studentId)}">Edit in Sheet</button>` : ''}
            ${item.rollNo ? `<button type="button" class="btn btn-sm" data-open-roll="${esc(item.rollNo)}">Report Card</button>` : ''}
          </div>
        </div>
      `).join('') + (filtered.length > 120 ? `<div style="text-align:center; font-size:12px; color:var(--ink-muted);">Showing first 120 of ${filtered.length} entries.</div>` : '');
    }

    // Store latest audit for fix lookups
    listEl._audit = audit;

    // Formula audit list
    document.getElementById('formulaAuditList').innerHTML = audit.formulaAudit.map((fa) => `
      <div class="issue-item ${fa.status === 'fixed' ? 'fixed' : 'info'}">
        <div style="flex:1;">
          <div class="issue-badges">
            <span class="badge ${fa.status === 'fixed' ? 'badge-fixed' : 'badge-info'}">${fa.status === 'fixed' ? 'Auto-Fixed in App' : 'Verified Exact'}</span>
            <span class="badge badge-info">${esc(fa.sheet)} · ${esc(fa.cells)}</span>
          </div>
          <h4 class="issue-title">${esc(fa.title)}</h4>
          <p class="issue-detail">${esc(fa.detail)}</p>
        </div>
      </div>
    `).join('');
  }

  // ---------- 2. Student Details (Master Roster) ----------
  function renderStudentsView(audit) {
    const boys = state.students.filter((s) => s.sex === 'B').length;
    const girls = state.students.filter((s) => s.sex === 'G').length;
    const missingGender = state.students.filter((s) => s.sex !== 'B' && s.sex !== 'G').length;
    const stuInfoIssues = (audit.issues || []).filter((i) => i.category === 'Student Info' || i.category === 'Formatting').length;

    document.getElementById('studentsKpiGrid').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Total Students</div>
        <div class="kpi-value">${state.students.length}</div>
        <div class="kpi-sub">Synced across all sheets</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Girls (G)</div>
        <div class="kpi-value" style="color:#9d174d;">${girls}</div>
        <div class="kpi-sub">${state.students.length ? ((girls * 100) / state.students.length).toFixed(1) : 0}% of class</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Boys (B)</div>
        <div class="kpi-value" style="color:#075985;">${boys}</div>
        <div class="kpi-sub">${state.students.length ? ((boys * 100) / state.students.length).toFixed(1) : 0}% of class</div>
      </div>
      <div class="kpi-card ${stuInfoIssues + missingGender > 0 ? 'danger' : 'success'}">
        <div class="kpi-label">Roster Checks</div>
        <div class="kpi-value">${stuInfoIssues + missingGender}</div>
        <div class="kpi-sub">Roll / Name / Gender flags</div>
      </div>
    `;

    // Pre-fill next roll number in Quick Add if empty
    const qaRoll = document.getElementById('qaRoll');
    if (qaRoll && !qaRoll.value) {
      const maxRoll = state.students.reduce((m, s) => Math.max(m, Number(s.rollNo) || 0), 0);
      qaRoll.value = maxRoll + 1;
    }

    const searchQ = (document.getElementById('studentsSearch').value || '').trim().toUpperCase();
    const gFilter = document.getElementById('studentsGenderFilter').value || 'all';
    const filtered = state.students.filter((s) => {
      if (gFilter !== 'all' && s.sex !== gFilter) return false;
      if (!searchQ) return true;
      return String(s.rollNo || '').includes(searchQ)
        || (s.name || '').toUpperCase().includes(searchQ)
        || (s.fatherName || '').toUpperCase().includes(searchQ);
    });

    const errorCountByStu = {};
    (audit.issues || []).forEach((iss) => {
      if (iss.severity === 'error' && iss.studentId) {
        errorCountByStu[iss.studentId] = (errorCountByStu[iss.studentId] || 0) + 1;
      }
    });

    const rollCounts = {};
    state.students.forEach((s) => {
      if (s.rollNo !== null && s.rollNo !== undefined && s.rollNo !== '') {
        rollCounts[String(s.rollNo)] = (rollCounts[String(s.rollNo)] || 0) + 1;
      }
    });

    const rows = filtered.map((s) => {
      const dupOrMissing = s.rollNo === null || s.rollNo === undefined || s.rollNo === '' || rollCounts[String(s.rollNo)] > 1;
      const errCnt = errorCountByStu[s.id] || 0;
      const hasSpace = s.name && (/\s{2,}/.test(s.name) || s.name !== s.name.trim());
      return `
        <tr class="${highlightStudentId === s.id ? 'row-highlight' : ''}">
          <td class="sticky-col-1">
            <input type="number" min="1" class="cell-input ${dupOrMissing ? 'invalid' : ''}" style="width:58px; font-weight:800;" data-stu-meta="rollNo" data-stu="${esc(s.id)}" value="${esc(s.rollNo ?? '')}" />
          </td>
          <td style="text-align:left; min-width:210px;">
            <input type="text" class="cell-input wide ${hasSpace ? 'invalid' : ''}" style="width:100%; font-weight:600;" data-stu-meta="name" data-stu="${esc(s.id)}" value="${esc(s.name)}" />
          </td>
          <td style="text-align:left; min-width:190px;">
            <input type="text" class="cell-input wide" style="width:100%;" data-stu-meta="fatherName" data-stu="${esc(s.id)}" value="${esc(s.fatherName || '')}" placeholder="Father's name" />
          </td>
          <td>
            <select class="cell-select" data-stu-meta="sex" data-stu="${esc(s.id)}">
              <option value="G" ${s.sex === 'G' ? 'selected' : ''}>Girl (G)</option>
              <option value="B" ${s.sex === 'B' ? 'selected' : ''}>Boy (B)</option>
            </select>
          </td>
          <td>
            ${errCnt > 0
              ? `<span class="badge badge-error">${errCnt} error${errCnt === 1 ? '' : 's'}</span>`
              : hasSpace
                ? `<span class="badge badge-warning">Extra space</span>`
                : `<span class="badge badge-fixed">OK</span>`}
          </td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-xs" data-open-roll="${esc(s.rollNo)}">Report Card</button>
            <button type="button" class="btn btn-xs btn-danger-outline" data-delete-stu="${esc(s.id)}" title="Delete student">Delete</button>
          </td>
        </tr>
      `;
    }).join('');

    document.getElementById('studentsTableWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th class="sticky-col-1" style="min-width:74px;">Roll No</th>
            <th style="text-align:left; padding-left:10px;">Name of the Student</th>
            <th style="text-align:left; padding-left:10px;">Father's Name</th>
            <th style="min-width:110px;">Gender</th>
            <th style="min-width:105px;">Status</th>
            <th style="min-width:160px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="6" style="padding:18px; color:var(--ink-muted);">No students match the current filter.</td></tr>'}
        </tbody>
      </table>
    `;
  }

  // ---------- 2b. Student Mark Entry Form (Tab / Enter Flow) ----------
  function renderMarkFormView() {
    const stu = getSelectedStudent();
    const sel = document.getElementById('formStudentSelect');
    if (sel) {
      sel.innerHTML = state.students.map((s) =>
        `<option value="${esc(s.rollNo)}" ${stu && s.id === stu.id ? 'selected' : ''}>Roll ${esc(s.rollNo ?? '?')} — ${esc(s.name)} (${esc(s.sex)})</option>`
      ).join('');
    }
    document.querySelectorAll('#formExamFilter .subtab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.formSec === currentFormSection);
    });
    document.querySelectorAll('#formInputModeToggle .mf-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.inputMode === currentFormInputMode);
    });

    const container = document.getElementById('markFormContainer');
    if (!stu) {
      container.innerHTML = `
        <div class="card"><div class="card-body" style="text-align:center; padding:30px;">
          <h3 style="margin:0 0 8px; color:var(--primary);">No Students Yet</h3>
          <p style="margin:0 0 14px; color:var(--ink-muted); font-size:13px;">Add students in <strong>Student Details</strong> or upload an Excel file to start entering marks in form view.</p>
          <button type="button" class="btn btn-primary btn-sm" data-goto-students="true">Go to Student Details</button>
        </div></div>
      `;
      return;
    }

    const idx = getStudentIndex(stu);
    document.getElementById('btnFormPrevStu').disabled = idx <= 0;
    document.getElementById('btnFormNextStu').disabled = idx >= state.students.length - 1;

    const SUBJECTS = activeSubjects();
    const normCls = normalizeClassName(state.school.className);
    const r = computeStudentReport(stu, state.workingDays, state.school.className);
    const show = (sec) => currentFormSection === 'all' || currentFormSection === sec;

    const useDD = currentFormInputMode === 'dropdown';
    const optHtml = window.CCE.buildMarkSelectOptions;

    const buildFaCard = (fk) => {
      if (!show(fk)) return '';
      const rows = SUBJECTS.map((subj, si) => {
        const raw = stu[fk] && stu[fk][subj.id] ? stu[fk][subj.id] : [0, 0, 0, 0];
        const f = r.subjects[si].fa[fk];
        const inputs = [0, 1, 2, 3].map((ti) => {
          const rawVal = raw[ti];
          const isAb = window.CCE.isAbsentVal(rawVal);
          const val = isAb ? null : toNumOrNull(rawVal);
          const inv = !isAb && val !== null && (val < 0 || val > subj.faToolMax);
          if (useDD) {
            return `<td><select class="mf-mark-select ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-mf-fa="${fk}" data-mf-subj="${subj.id}" data-mf-tool="${ti}" aria-label="${esc(subj.short)} ${FA_LABELS[fk]} T${ti + 1}">${optHtml(subj.faToolMax, 0.25, rawVal, false)}</select></td>`;
          }
          return `<td><input type="text" inputmode="decimal" class="mf-num-input ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-mf-fa="${fk}" data-mf-subj="${subj.id}" data-mf-tool="${ti}" value="${isAb ? 'A' : (val !== null ? esc(val) : '')}" /></td>`;
        }).join('');
        return `
          <tr>
            <td class="left" style="font-weight:700; white-space:nowrap;">${esc(subj.short)}${subj.isSecondLang ? ' <span style="font-size:10px; color:#6b21a8;">(2L)</span>' : ''} <span style="font-size:10px; color:var(--ink-soft);">/${subj.faToolMax}</span></td>
            ${inputs}
            <td style="font-weight:800; color:var(--primary);" id="mf_fatot_${fk}_${subj.id}">${fmtMark(f.total)}</td>
            <td id="mf_fagr_${fk}_${subj.id}">${gradeSpan(f.grade)}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="mf-card">
          <div class="mf-card-hdr">
            <h3>${FA_LABELS[fk]} (${normCls} · ${SUBJECTS.length} Subj)</h3>
            <span class="mf-hdr-meta" id="mf_fagrand_${fk}">Total: ${fmtMark(r.totals[fk].total)} / 120 · ${esc(r.totals[fk].grade || '—')}</span>
          </div>
          <div class="mf-card-body">
            <table class="mf-table">
              <thead><tr><th class="left">Subject</th><th>T1</th><th>T2</th><th>T3</th><th>T4</th><th>Tot</th><th>Gr</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    };

    const buildSaCard = (sk) => {
      if (!show(sk)) return '';
      const isSa1 = sk === 'sa1';
      const termObj = isSa1 ? r.term1Total : r.annualTotal;
      const rows = SUBJECTS.map((subj, si) => {
        const sr = r.subjects[si];
        const term = isSa1 ? sr.term1 : sr.annual;
        const rawSa = stu[sk] ? stu[sk][subj.id] : null;
        const isAb = window.CCE.isAbsentVal(rawSa);
        const val = isAb ? null : toNumOrNull(rawSa);
        const inv = !isAb && val !== null && (val < 0 || val > subj.saMax);
        const saCtrl = useDD
          ? `<select class="mf-mark-select ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" style="width:94px;" data-mf-sa="${sk}" data-mf-subj="${subj.id}" aria-label="${esc(subj.name)} ${SA_LABELS[sk]}">${optHtml(subj.saMax, 1, rawSa, false)}</select>`
          : `<input type="text" inputmode="decimal" class="mf-num-input ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-mf-sa="${sk}" data-mf-subj="${subj.id}" value="${isAb ? 'A' : (val !== null ? esc(val) : '')}" />`;
        return `
          <tr>
            <td class="left" style="font-weight:700;">${esc(subj.name)}${subj.isSecondLang ? ' <span style="font-size:10px; color:#6b21a8;">(2L)</span>' : ''}</td>
            <td style="font-weight:700; color:var(--ink-muted);" id="mf_saavg_${sk}_${subj.id}">${fmtMark(term.faAvg)}</td>
            <td>${saCtrl} <span style="font-size:10px; color:var(--ink-soft);">/${subj.saMax}</span></td>
            <td style="font-weight:800; color:var(--primary);" id="mf_satot_${sk}_${subj.id}">${fmtMark(term.total)}/${subj.totalMax}</td>
            <td id="mf_sagr_${sk}_${subj.id}">${gradeSpan(term.totalGrade)}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="mf-card">
          <div class="mf-card-hdr is-sa">
            <h3>${SA_LABELS[sk]} ${isSa1 ? '(Term I)' : '(Annual)'}</h3>
            <span class="mf-hdr-meta" id="mf_sagrand_${sk}">Total: ${fmtMark(termObj.total)} / 600 (${termObj.pct !== null ? termObj.pct.toFixed(1) : '0.0'}% · ${esc(termObj.grade || '—')})</span>
          </div>
          <div class="mf-card-body">
            <table class="mf-table">
              <thead><tr><th class="left">Subject</th><th>FA Avg</th><th>${SA_LABELS[sk]} Mark</th><th>Combined</th><th>Gr</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    };

    const coCard = show('co') ? `
      <div class="mf-card">
        <div class="mf-card-hdr is-sa">
          <h3>Co-Curricular (50M each term)</h3>
          <span class="mf-hdr-meta" id="mf_cogrand">Total: ${fmtMark(r.coCurricular.total)} / 400 · ${esc(r.coCurricular.grade || '—')}</span>
        </div>
        <div class="mf-card-body">
          <table class="mf-table">
            <thead><tr><th class="left">Activity</th><th>SA I (50)</th><th>SA II (50)</th><th>Total (100)</th><th>Gr</th></tr></thead>
            <tbody>
              ${r.coCurricular.rows.map((cr) => {
                const r1 = stu.co && stu.co.sa1 ? stu.co.sa1[cr.item.id] : null;
                const r2 = stu.co && stu.co.sa2 ? stu.co.sa2[cr.item.id] : null;
                const ab1 = window.CCE.isAbsentVal(r1);
                const ab2 = window.CCE.isAbsentVal(r2);
                const v1 = ab1 ? null : toNumOrNull(r1);
                const v2 = ab2 ? null : toNumOrNull(r2);
                const inv1 = !ab1 && v1 !== null && (v1 < 0 || v1 > 50);
                const inv2 = !ab2 && v2 !== null && (v2 < 0 || v2 > 50);
                const c1 = useDD
                  ? `<select class="mf-mark-select ${inv1 ? 'invalid' : ''} ${ab1 ? 'absent-mark' : ''}" style="width:90px;" data-mf-co="sa1" data-mf-cc="${cr.item.id}">${optHtml(50, 1, r1, false)}</select>`
                  : `<input type="text" inputmode="decimal" class="mf-num-input ${inv1 ? 'invalid' : ''} ${ab1 ? 'absent-mark' : ''}" data-mf-co="sa1" data-mf-cc="${cr.item.id}" value="${ab1 ? 'A' : (v1 !== null ? esc(v1) : '')}" />`;
                const c2 = useDD
                  ? `<select class="mf-mark-select ${inv2 ? 'invalid' : ''} ${ab2 ? 'absent-mark' : ''}" style="width:90px;" data-mf-co="sa2" data-mf-cc="${cr.item.id}">${optHtml(50, 1, r2, false)}</select>`
                  : `<input type="text" inputmode="decimal" class="mf-num-input ${inv2 ? 'invalid' : ''} ${ab2 ? 'absent-mark' : ''}" data-mf-co="sa2" data-mf-cc="${cr.item.id}" value="${ab2 ? 'A' : (v2 !== null ? esc(v2) : '')}" />`;
                return `
                  <tr>
                    <td class="left" style="font-weight:600;">${esc(cr.item.short)}</td>
                    <td>${c1}</td>
                    <td>${c2}</td>
                    <td style="font-weight:800; color:var(--primary);" id="mf_cotot_${cr.item.id}">${fmtMark(cr.total)}</td>
                    <td id="mf_cogr_${cr.item.id}">${gradeSpan(cr.grade)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : '';

    const attCard = show('att') ? `
      <div class="mf-card ${currentFormSection === 'all' ? 'mf-span-full' : ''}">
        <div class="mf-card-hdr is-att">
          <h3>Attendance Days Present (Leave blank if month not yet entered)</h3>
          <span class="mf-hdr-meta" id="mf_attgrand">${fmtMark(r.attendance.totalPresent)} / ${r.attendance.totalWorkingDays} days (${r.attendance.pctRounded}%)</span>
        </div>
        <div class="mf-card-body">
          <div class="mf-att-grid">
            ${MONTHS.map((m) => {
              const wd = toNumOrNull(state.workingDays[m.key]) || 0;
              const v = stu.attendance ? toNumOrNull(stu.attendance[m.key]) : null;
              const inv = v !== null && (v < 0 || (wd > 0 && v > wd));
              const aCtrl = useDD
                ? `<select class="${inv ? 'invalid' : ''}" data-mf-att="${m.key}">${optHtml(wd, 1, v, true)}</select>`
                : `<input type="number" min="0" max="${wd}" class="${inv ? 'invalid' : ''}" data-mf-att="${m.key}" value="${v !== null ? esc(v) : ''}" placeholder="—" />`;
              return `
                <div class="mf-att-item">
                  <label>${m.label} (/${wd})</label>
                  ${aCtrl}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    ` : '';

    const pctStr = r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '0.0%';
    container.innerHTML = `
      <div class="mf-student-banner">
        <div class="mf-field">
          <label>Roll No</label>
          <input type="number" min="1" data-mf-meta="rollNo" value="${esc(stu.rollNo ?? '')}" />
        </div>
        <div class="mf-field">
          <label>Student Full Name</label>
          <input type="text" data-mf-meta="name" value="${esc(stu.name)}" />
        </div>
        <div class="mf-field">
          <label>Father's Name</label>
          <input type="text" data-mf-meta="fatherName" value="${esc(stu.fatherName || '')}" placeholder="Father's name" />
        </div>
        <div class="mf-field">
          <label>Gender</label>
          <select data-mf-meta="sex">
            <option value="G" ${stu.sex === 'G' ? 'selected' : ''}>Girl (G)</option>
            <option value="B" ${stu.sex === 'B' ? 'selected' : ''}>Boy (B)</option>
          </select>
        </div>
        <div class="mf-live-summary">
          <div class="mf-sum-lbl">Live Annual Total</div>
          <div class="mf-sum-val" id="mfAnnualSummary">${fmtMark(r.annualTotal.total)}/600 · ${pctStr} · ${esc(r.annualTotal.grade || '—')}</div>
        </div>
      </div>

      <div class="mf-grid">
        ${buildFaCard('fa1')}
        ${buildFaCard('fa2')}
        ${buildSaCard('sa1')}
        ${buildFaCard('fa3')}
        ${buildFaCard('fa4')}
        ${buildSaCard('sa2')}
        ${coCard}
        ${attCard}
      </div>

      <div class="mf-footer-bar">
        <button type="button" class="btn btn-sm" id="btnMfPrevFooter" ${idx <= 0 ? 'disabled' : ''}>← Prev Student</button>
        <div class="mf-kbd-hint">
          Card <strong>${idx + 1}</strong> of <strong>${state.students.length}</strong> &nbsp;·&nbsp;
          Press <kbd>Tab</kbd> or <kbd>Enter</kbd> to jump to next mark field &nbsp;·&nbsp; Auto-saves instantly
        </div>
        <button type="button" class="btn btn-sm btn-accent" id="btnMfNextFooter" ${idx >= state.students.length - 1 ? 'disabled' : ''}>Save &amp; Next Student →</button>
      </div>
    `;
  }

  function refreshMarkFormLiveTotals(stu) {
    const SUBJECTS = activeSubjects();
    const r = computeStudentReport(stu, state.workingDays, state.school.className);
    FA_KEYS.forEach((fk) => {
      const gEl = document.getElementById(`mf_fagrand_${fk}`);
      if (gEl) gEl.textContent = `Total: ${fmtMark(r.totals[fk].total)} / 120 · ${r.totals[fk].grade || '—'}`;
      SUBJECTS.forEach((subj, si) => {
        const f = r.subjects[si].fa[fk];
        const tEl = document.getElementById(`mf_fatot_${fk}_${subj.id}`);
        if (tEl) tEl.textContent = fmtMark(f.total);
        const grEl = document.getElementById(`mf_fagr_${fk}_${subj.id}`);
        if (grEl) grEl.innerHTML = gradeSpan(f.grade);
      });
    });
    ['sa1', 'sa2'].forEach((sk) => {
      const isSa1 = sk === 'sa1';
      const termObj = isSa1 ? r.term1Total : r.annualTotal;
      const gEl = document.getElementById(`mf_sagrand_${sk}`);
      if (gEl) gEl.textContent = `Total: ${fmtMark(termObj.total)} / 600 (${termObj.pct !== null ? termObj.pct.toFixed(1) : '0.0'}% · ${termObj.grade || '—'})`;
      SUBJECTS.forEach((subj, si) => {
        const term = isSa1 ? r.subjects[si].term1 : r.subjects[si].annual;
        const avgEl = document.getElementById(`mf_saavg_${sk}_${subj.id}`);
        if (avgEl) avgEl.textContent = fmtMark(term.faAvg);
        const totEl = document.getElementById(`mf_satot_${sk}_${subj.id}`);
        if (totEl) totEl.textContent = `${fmtMark(term.total)}/${subj.totalMax}`;
        const grEl = document.getElementById(`mf_sagr_${sk}_${subj.id}`);
        if (grEl) grEl.innerHTML = gradeSpan(term.totalGrade);
      });
    });
    const coGrand = document.getElementById('mf_cogrand');
    if (coGrand) coGrand.textContent = `Total: ${fmtMark(r.coCurricular.total)} / 400 · ${r.coCurricular.grade || '—'}`;
    r.coCurricular.rows.forEach((cr) => {
      const tEl = document.getElementById(`mf_cotot_${cr.item.id}`);
      if (tEl) tEl.textContent = fmtMark(cr.total);
      const grEl = document.getElementById(`mf_cogr_${cr.item.id}`);
      if (grEl) grEl.innerHTML = gradeSpan(cr.grade);
    });
    const attGrand = document.getElementById('mf_attgrand');
    if (attGrand) attGrand.textContent = `${fmtMark(r.attendance.totalPresent)} / ${r.attendance.totalWorkingDays} days (${r.attendance.pctRounded}%)`;
    const annEl = document.getElementById('mfAnnualSummary');
    if (annEl) {
      const pctStr = r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '0.0%';
      annEl.textContent = `${fmtMark(r.annualTotal.total)}/600 · ${pctStr} · ${r.annualTotal.grade || '—'}`;
    }
  }

  // ---------- 3. Dedicated FA Entry Tabs (FA I – FA IV) ----------
  function renderFaView() {
    const SUBJECTS = activeSubjects();
    const isSix = isSixSubjectClass(state.school.className);
    document.querySelectorAll('#faSubtabs .subtab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.faSheet === currentFaSheet);
    });
    const filter = (document.getElementById('faSearch').value || '').trim().toUpperCase();
    const list = state.students.filter((s) => {
      if (!filter) return true;
      return String(s.rollNo || '').includes(filter) || (s.name || '').toUpperCase().includes(filter);
    });

    const fk = currentFaSheet;
    document.getElementById('faMaxHint').innerHTML = isSix
      ? `<strong>${FA_LABELS[fk]} · Class ${esc(normalizeClassName(state.school.className))} (6 Core Subjects — Biology excluded):</strong> All 6 subjects including <strong>General Science</strong> = <strong>5M</strong> per tool (Total 20M each · Grand Total 120M). <em>Hindi (2L) uses the Second Language grade scale.</em>`
      : `<strong>${FA_LABELS[fk]} · Class ${esc(normalizeClassName(state.school.className))} (7 Core Subjects):</strong> Telugu, Hindi, English, Maths, Social = <strong>5M</strong> each (Total 20M) · Physical Science &amp; Bio Science = <strong>2.5M</strong> each (Total 10M · Grand Total 120M). <em>Hindi (2L) uses the Second Language grade scale.</em>`;

    const head1 = SUBJECTS.map((s) => `<th colspan="6">${esc(s.name)}${s.isSecondLang ? ' (2L)' : ''} (${s.faMax}M)</th>`).join('');
    const head2 = SUBJECTS.map(() => `<th>1</th><th>2</th><th>3</th><th>4</th><th>Tot</th><th>Gr</th>`).join('');

    const rows = list.map((s) => {
      const rep = computeStudentReport(s, state.workingDays, state.school.className);
      const cells = SUBJECTS.map((subj, si) => {
        const tools = s[fk] && s[fk][subj.id] ? s[fk][subj.id] : [null, null, null, null];
        const toolInputs = [0, 1, 2, 3].map((ti) => {
          const v = tools[ti];
          const num = toNumOrNull(v);
          const invalid = num !== null && (num < 0 || num > subj.faToolMax);
          return `<td><input type="number" step="0.25" class="cell-input ${invalid ? 'invalid' : ''}" data-fa="${fk}" data-stu="${esc(s.id)}" data-subj="${subj.id}" data-tool="${ti}" value="${v !== null && v !== undefined ? esc(v) : ''}" /></td>`;
        }).join('');
        const tot = rep.subjects[si].fa[fk].total;
        const gr = rep.subjects[si].fa[fk].grade;
        return toolInputs
          + `<td class="computed-col" id="tot_${fk}_${esc(s.id)}_${subj.id}">${fmtMark(tot)}</td>`
          + `<td id="sgr_${fk}_${esc(s.id)}_${subj.id}">${gradeSpan(gr)}</td>`;
      }).join('');
      return `
        <tr class="${highlightStudentId === s.id ? 'row-highlight' : ''}">
          <td class="sticky-col-1" style="font-weight:800;">${esc(s.rollNo ?? '?')}</td>
          <td class="sticky-col-2 readonly-name" title="${esc(s.name)}">${esc(s.name)}</td>
          <td><span class="gender-pill ${s.sex === 'G' ? 'g' : 'b'}">${esc(s.sex || '?')}</span></td>
          ${cells}
          <td class="computed-col" id="grand_${fk}_${esc(s.id)}">${fmtMark(rep.totals[fk].total)}</td>
          <td id="gr_${fk}_${esc(s.id)}">${gradeSpan(rep.totals[fk].grade)}</td>
        </tr>
      `;
    }).join('');

    document.getElementById('faTableWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th rowspan="2" class="sticky-col-1">Roll</th>
            <th rowspan="2" class="sticky-col-2">Student Name</th>
            <th rowspan="2">Sex</th>
            ${head1}
            <th rowspan="2">Total<br/>(120)</th>
            <th rowspan="2">Gr</th>
          </tr>
          <tr>${head2}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  // ---------- 4. Dedicated SA & Co-Curricular Entry Tabs (SA I – SA II) ----------
  function renderSaView() {
    const SUBJECTS = activeSubjects();
    const isSix = isSixSubjectClass(state.school.className);
    document.querySelectorAll('#saSubtabs .subtab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.saSheet === currentSaSheet);
    });
    const filter = (document.getElementById('saSearch').value || '').trim().toUpperCase();
    const list = state.students.filter((s) => {
      if (!filter) return true;
      return String(s.rollNo || '').includes(filter) || (s.name || '').toUpperCase().includes(filter);
    });

    const sk = currentSaSheet;
    document.getElementById('saMaxHint').innerHTML = isSix
      ? `<strong>${SA_LABELS[sk]} · Class ${esc(normalizeClassName(state.school.className))} (6 Core Subjects — Biology excluded):</strong> All 6 subjects including <strong>General Science</strong> = <strong>80M</strong> each (Total 480M) &nbsp;|&nbsp; Co-Curricular (4 subjects) = <strong>50M</strong> each (Total 200M). <em>Hindi (2L) uses the Second Language grade scale.</em>`
      : `<strong>${SA_LABELS[sk]} · Class ${esc(normalizeClassName(state.school.className))} (7 Core Subjects):</strong> Languages/Maths/Social = <strong>80M</strong> · Physical Science &amp; Bio Science = <strong>40M</strong> (Total 480M) &nbsp;|&nbsp; Co-Curricular (4 subjects) = <strong>50M</strong> each (Total 200M). <em>Hindi (2L) uses the Second Language grade scale.</em>`;

    const subjHeads = SUBJECTS.map((s) => `<th class="group-academic">${esc(s.short)}${s.isSecondLang ? ' (2L)' : ''}<br/>(${s.saMax})</th>`).join('');
    const coHeads = CO_CURRICULAR.map((c, i) => `<th class="group-cocurr ${i === 0 ? 'co-head-sep' : ''}">${esc(c.short)}<br/>(50)</th>`).join('');

    const rows = list.map((s) => {
      const saSum = SUBJECTS.reduce((acc, subj) => acc + (toNumOrNull(s[sk] && s[sk][subj.id]) || 0), 0);
      const saAny = SUBJECTS.some((subj) => toNumOrNull(s[sk] && s[sk][subj.id]) !== null);

      const coSum = CO_CURRICULAR.reduce((acc, cc) => acc + (toNumOrNull(s.co && s.co[sk] && s.co[sk][cc.id]) || 0), 0);
      const coAny = CO_CURRICULAR.some((cc) => toNumOrNull(s.co && s.co[sk] && s.co[sk][cc.id]) !== null);
      const coGrade = coAny ? window.CCE.getPctGrade((coSum * 100) / 200) : '';

      const subjCells = SUBJECTS.map((subj) => {
        const v = s[sk] ? s[sk][subj.id] : null;
        const num = toNumOrNull(v);
        const invalid = num !== null && (num < 0 || num > subj.saMax);
        return `<td><input type="number" step="0.5" class="cell-input ${invalid ? 'invalid' : ''}" data-sa="${sk}" data-stu="${esc(s.id)}" data-subj="${subj.id}" value="${v !== null && v !== undefined ? esc(v) : ''}" /></td>`;
      }).join('');

      const coCells = CO_CURRICULAR.map((cc, i) => {
        const v = s.co && s.co[sk] ? s.co[sk][cc.id] : null;
        const num = toNumOrNull(v);
        const invalid = num !== null && (num < 0 || num > cc.maxPerTerm);
        return `<td class="${i === 0 ? 'co-head-sep' : ''}"><input type="number" step="1" class="cell-input ${invalid ? 'invalid' : ''}" data-co="${sk}" data-stu="${esc(s.id)}" data-cc="${cc.id}" value="${v !== null && v !== undefined ? esc(v) : ''}" /></td>`;
      }).join('');

      return `
        <tr class="${highlightStudentId === s.id ? 'row-highlight' : ''}">
          <td class="sticky-col-1" style="font-weight:800;">${esc(s.rollNo ?? '?')}</td>
          <td class="sticky-col-2 readonly-name" title="${esc(s.name)}">${esc(s.name)}</td>
          <td><span class="gender-pill ${s.sex === 'G' ? 'g' : 'b'}">${esc(s.sex || '?')}</span></td>
          ${subjCells}
          <td class="computed-col" id="satot_${sk}_${esc(s.id)}">${saAny ? fmtMark(saSum) : ''}</td>
          ${coCells}
          <td class="computed-col" id="cotot_${sk}_${esc(s.id)}">${coAny ? fmtMark(coSum) : ''}</td>
          <td id="cogr_${sk}_${esc(s.id)}">${gradeSpan(coGrade)}</td>
          <td><button type="button" class="btn btn-xs" data-open-roll="${esc(s.rollNo)}" title="Open Report Card">View</button></td>
        </tr>
      `;
    }).join('');

    document.getElementById('saTableWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th rowspan="2" class="sticky-col-1">Roll</th>
            <th rowspan="2" class="sticky-col-2">Student Name</th>
            <th rowspan="2">Sex</th>
            <th colspan="${SUBJECTS.length + 1}" class="group-academic">${SA_LABELS[sk]} Academic Marks (${isSix ? '6 Subjects · 80M each' : '80M / Sciences 40M'})</th>
            <th colspan="${CO_CURRICULAR.length + 2}" class="group-cocurr co-head-sep">${SA_LABELS[sk]} Co-Curricular Marks (50M each)</th>
            <th rowspan="2">Card</th>
          </tr>
          <tr>
            ${subjHeads}
            <th class="group-academic">SA Tot<br/>(480)</th>
            ${coHeads}
            <th class="group-cocurr">Co Tot<br/>(200)</th>
            <th class="group-cocurr">Gr</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  // ---------- 4b. Combined Result Sheets (COM) for every FA & SA ----------
  function renderCombinedView() {
    document.querySelectorAll('#comSubtabs .subtab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.comExam === currentComExam);
    });
    const periodSel = document.getElementById('comAttendPeriod');
    if (periodSel) periodSel.value = currentComAttendPeriod;

    const sch = state.school;
    const normCls = normalizeClassName(sch.className);
    const subjList = activeSubjects();
    const isFa = FA_KEYS.includes(currentComExam);
    const isSa80 = currentComExam === 'sa1_80' || currentComExam === 'sa2_80';
    const maxTotal = isFa ? 120 : (isSa80 ? 480 : 600);
    const examBanner = isFa
      ? `FORMATIVE ASSESSMENT ${FA_LABELS[currentComExam].replace('FA ', '')} — ${sch.academicYear}`
      : isSa80
        ? `SUMMATIVE ASSESSMENT ${currentComExam === 'sa1_80' ? 'I' : 'II'} (80M / SCI 40M EXAM ONLY) — ${sch.academicYear}`
        : `SUMMATIVE ASSESSMENT ${currentComExam === 'sa1' ? 'I' : 'II & ANNUAL RESULT'} (100M COMBINED) — ${sch.academicYear}`;

    const attInfo = window.CCE.getAttendPeriodInfo(state.students, state.workingDays, currentComAttendPeriod, currentComCustomMonths);
    const periodMonths = attInfo.months;
    const periodLabel = attInfo.label;
    const attWd = attInfo.totalWorkingDays;

    // Show/hide Custom Months picker bar
    const monthsBar = document.getElementById('comCustomMonthsBar');
    if (monthsBar) {
      if (currentComAttendPeriod === 'custom') {
        const selectedSet = new Set(Array.isArray(currentComCustomMonths) ? currentComCustomMonths : []);
        const pills = MONTHS.map((m) => {
          const checked = selectedSet.has(m.key);
          const wd = toNumOrNull(state.workingDays[m.key]) || 0;
          return `
            <label class="com-month-pill ${checked ? 'checked' : ''}">
              <input type="checkbox" data-com-month="${m.key}" ${checked ? 'checked' : ''} />
              <span>${m.label}</span>
              <span class="wd-mini">(${wd}d)</span>
            </label>
          `;
        }).join('');
        monthsBar.style.display = 'flex';
        monthsBar.innerHTML = `
          <span class="com-months-title">Select Months to Sum:</span>
          <div class="com-months-list">${pills}</div>
          <div class="com-months-actions">
            <button type="button" class="btn btn-xs" id="btnComMonthsEntered" title="Check only months that have attendance entered">Entered Only</button>
            <button type="button" class="btn btn-xs" id="btnComMonthsAll">All</button>
            <button type="button" class="btn btn-xs" id="btnComMonthsClear">Clear</button>
            <span class="com-months-total">${periodMonths.length} mo · ${attWd} days</span>
          </div>
        `;
      } else {
        monthsBar.style.display = 'none';
      }
    }

    // 3 (R.NO, NAME, GENDER) + N marks + 2 (TOTAL, PER) + N grades + 1 (TOTAL-GRADE) + 1 (ATTD)
    const totalCols = 7 + subjList.length * 2;
    const leftSpan = Math.floor(totalCols / 2);
    const rightSpan = totalCols - leftSpan;

    const gradeStats = {};
    GRADE_ORDER.forEach((g) => { gradeStats[g] = { b: 0, g: 0, t: 0 }; });

    const markHdrs = subjList.map((s) =>
      `<th class="com-col-hdr">${esc(s.short)}<br/>${isFa ? s.faMax : (isSa80 ? s.saMax : s.totalMax)}M</th>`
    ).join('');
    const gradeHdrs = subjList.map((s) =>
      `<th class="com-col-hdr is-grade">${esc(s.short)}${s.isSecondLang ? '<br/>(2L)' : ''}</th>`
    ).join('');

    let bodyRows = '';
    if (state.students.length === 0) {
      bodyRows = `
        <tr>
          <td colspan="${totalCols}" style="padding:26px 14px; color:var(--ink-muted); font-size:12px; cursor:default; background:#faf9f6;">
            No students added yet. Upload a filled Excel workbook or add students in <strong>Student Details</strong> to generate this Combined Result (COM) sheet.
          </td>
        </tr>
      `;
    } else {
      bodyRows = state.students.map((stu) => {
        const r = computeStudentReport(stu, state.workingDays, sch.className);
        let totObj;
        if (isFa) {
          totObj = r.totals[currentComExam];
        } else if (isSa80) {
          const isT1 = currentComExam === 'sa1_80';
          const hasAny = r.subjects.some((sr) => {
            const t = isT1 ? sr.term1 : sr.annual;
            return t.saMark !== null || t.saAbsent;
          });
          const sum = r.subjects.reduce((acc, sr) => acc + ((isT1 ? sr.term1.saMark : sr.annual.saMark) || 0), 0);
          const pct = hasAny ? (sum * 100) / 480 : null;
          totObj = { total: hasAny ? sum : null, pct, grade: pct !== null ? window.CCE.getPctGrade(pct, false) : '' };
        } else {
          totObj = currentComExam === 'sa1' ? r.term1Total : r.annualTotal;
        }

        const overallGrade = totObj.grade || '';
        if (overallGrade && gradeStats[overallGrade]) {
          if (stu.sex === 'B') gradeStats[overallGrade].b++;
          else if (stu.sex === 'G') gradeStats[overallGrade].g++;
          gradeStats[overallGrade].t++;
        }

        const attDays = periodMonths.length > 0
          ? periodMonths.reduce((acc, m) => acc + (toNumOrNull(stu.attendance && stu.attendance[m.key]) || 0), 0)
          : null;
        const marksCells = subjList.map((_, i) => {
          const sr = r.subjects[i];
          if (isFa) {
            const faObj = sr.fa[currentComExam];
            return faObj.isAbsent ? `<td class="absent-mark">A</td>` : `<td>${fmtMark(faObj.total)}</td>`;
          }
          if (isSa80) {
            const t = currentComExam === 'sa1_80' ? sr.term1 : sr.annual;
            return t.saAbsent ? `<td class="absent-mark">A</td>` : `<td>${fmtMark(t.saMark)}</td>`;
          }
          const t = currentComExam === 'sa1' ? sr.term1 : sr.annual;
          return t.saAbsent ? `<td class="absent-mark">A</td>` : `<td>${fmtMark(t.total)}</td>`;
        }).join('');
        const gradeCells = subjList.map((_, i) => {
          const sr = r.subjects[i];
          const gr = isFa
            ? sr.fa[currentComExam].grade
            : isSa80
              ? (currentComExam === 'sa1_80' ? sr.term1.saGrade : sr.annual.saGrade)
              : (currentComExam === 'sa1' ? sr.term1.totalGrade : sr.annual.totalGrade);
          return `<td>${gradeSpan(gr)}</td>`;
        }).join('');
        const pctStr = totObj.pct !== null && Number.isFinite(totObj.pct) ? totObj.pct.toFixed(1) + '%' : '—';

        return `
          <tr data-open-roll="${esc(stu.rollNo)}" title="Click to open Progress Report Card for ${esc(stu.name)}">
            <td style="font-weight:700;">${esc(stu.rollNo ?? '—')}</td>
            <td class="com-name-cell">${esc(stu.name)}</td>
            <td style="font-weight:700;">${esc(stu.sex || '—')}</td>
            ${marksCells}
            <td class="com-tot-cell">${fmtMark(totObj.total)}</td>
            <td class="com-per-cell">${pctStr}</td>
            ${gradeCells}
            <td>${gradeSpan(overallGrade)}</td>
            <td style="font-weight:700;">${attDays !== null ? fmtMark(attDays) : '—'}</td>
          </tr>
        `;
      }).join('');
    }

    // Build right-side GRADING summary box (B / G / T per grade + TOTAL)
    let totB = 0, totG = 0, totT = 0;
    const gradingRows = GRADE_ORDER.map((g) => {
      const gs = gradeStats[g];
      totB += gs.b;
      totG += gs.g;
      totT += gs.t;
      const bandCls = g === 'E' ? 'cg-band band-e' : 'cg-band';
      return `
        <tr><td colspan="3" class="${bandCls}">${g}</td></tr>
        <tr class="cg-bgt"><th>B</th><th>G</th><th>T</th></tr>
        <tr><td>${gs.b}</td><td>${gs.g}</td><td style="font-weight:800;">${gs.t}</td></tr>
      `;
    }).join('');

    const container = document.getElementById('comSheetContainer');
    container.innerHTML = `
      <div class="com-paper is-cmr-sheet">
        <div class="com-layout">
          <div>
            <table class="com-table">
              <thead>
                <tr>
                  <th colspan="${totalCols}" class="com-school-banner">
                    <div class="com-banner-flex">
                      ${sch.tgLogo ? `<img class="com-banner-logo" src="${sch.tgLogo}" alt="TG Logo" />` : '<span class="com-banner-spacer"></span>'}
                      <span>${esc(sch.name)}${sch.location ? ' — ' + esc(sch.location) : ''}</span>
                      ${sch.schoolLogo ? `<img class="com-banner-logo" src="${sch.schoolLogo}" alt="School Logo" />` : '<span class="com-banner-spacer"></span>'}
                    </div>
                  </th>
                </tr>
                <tr>
                  <th colspan="${totalCols}" class="com-exam-banner">${esc(examBanner)}</th>
                </tr>
                <tr>
                  <th colspan="${leftSpan}" class="com-sub-banner" style="text-align:left;">COMBINED RESULT (${subjList.length} CORE SUBJECTS)</th>
                  <th colspan="${rightSpan}" class="com-sub-banner" style="text-align:right;">
                    CLASS : ${esc(normCls)} ${esc(sch.section)} &nbsp;|&nbsp; ${esc(sch.academicYear)} &nbsp;|&nbsp; ATTD: ${esc(periodLabel)}
                  </th>
                </tr>
                <tr>
                  <th class="com-col-hdr" style="width:34px;">R.NO</th>
                  <th class="com-col-hdr" style="min-width:130px;">STUDENT NAME</th>
                  <th class="com-col-hdr" style="width:38px;">GEN</th>
                  ${markHdrs}
                  <th class="com-col-hdr">TOTAL<br/>${maxTotal}M</th>
                  <th class="com-col-hdr is-per">PER</th>
                  ${gradeHdrs}
                  <th class="com-col-hdr is-grade">TOTAL<br/>GRADE</th>
                  <th class="com-col-hdr is-attd">ATTD<br/>${attWd}D</th>
                </tr>
              </thead>
              <tbody>${bodyRows}</tbody>
            </table>
          </div>

          <aside class="com-grading-box">
            <table class="com-grade-table">
              <thead>
                <tr><th colspan="3" class="cg-title">GRADING</th></tr>
              </thead>
              <tbody>
                ${gradingRows}
                <tr><td colspan="3" class="cg-band band-total">TOTAL</td></tr>
                <tr class="cg-bgt"><th>B</th><th>G</th><th>T</th></tr>
                <tr style="font-weight:800; background:#f4f1ea;"><td>${totB}</td><td>${totG}</td><td>${totT}</td></tr>
              </tbody>
            </table>
            <div class="com-sign-box">SUBJECT TEACHER</div>
            <div class="com-sign-box">CLASS TEACHER</div>
            <div class="com-sign-box">PRINCIPAL / HM</div>
          </aside>
        </div>
      </div>
    `;
  }

  // ---------- 5. Attendance Sheet ----------
  function renderAttendView() {
    const summary = computeAttendanceSummary(state.students, state.workingDays);
    document.getElementById('attendCountsBadge').textContent =
      `Live Roll: ${summary.counts.girls} Girls · ${summary.counts.boys} Boys · ${summary.counts.total} Total`;

    const mHeaders = MONTHS.map((m) => `<th>${m.label}</th>`).join('');
    const wdInputs = MONTHS.map((m) =>
      `<td><input type="number" min="0" max="31" class="cell-input" style="font-weight:800; color:var(--primary);" data-wd="${m.key}" value="${esc(state.workingDays[m.key] ?? 0)}" /></td>`
    ).join('');

    const rows = state.students.map((s) => {
      const rep = computeStudentReport(s, state.workingDays);
      const dayCells = MONTHS.map((m) => {
        const wd = toNumOrNull(state.workingDays[m.key]) || 0;
        const v = s.attendance ? s.attendance[m.key] : null;
        const num = toNumOrNull(v);
        const invalid = num !== null && (num < 0 || (wd > 0 && num > wd));
        return `<td><input type="number" min="0" class="cell-input ${invalid ? 'invalid' : ''}" data-att="${m.key}" data-stu="${esc(s.id)}" value="${v !== null && v !== undefined ? esc(v) : ''}" /></td>`;
      }).join('');

      return `
        <tr class="${highlightStudentId === s.id ? 'row-highlight' : ''}">
          <td class="sticky-col-1" style="font-weight:700;">${esc(s.rollNo ?? '?')}</td>
          <td class="sticky-col-2" style="font-weight:600;">${esc(s.name)}</td>
          <td>${esc(s.sex)}</td>
          ${dayCells}
          <td class="computed-col" id="atttot_${esc(s.id)}">${fmtMark(rep.attendance.totalPresent)}</td>
          <td class="computed-col" id="attpct_${esc(s.id)}">${rep.attendance.pctRounded}%</td>
        </tr>
      `;
    }).join('');

    document.getElementById('attendTableWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th class="sticky-col-1">Roll</th>
            <th class="sticky-col-2">Student Name</th>
            <th>Sex</th>
            ${mHeaders}
            <th>Total</th>
            <th>%</th>
          </tr>
        </thead>
        <tbody>
          <tr style="background:#edf5f5;">
            <td class="sticky-col-1" style="background:#edf5f5;"></td>
            <td class="sticky-col-2" style="background:#edf5f5; font-weight:800; color:var(--primary);">WORKING DAYS</td>
            <td style="font-weight:800;">—</td>
            ${wdInputs}
            <td class="computed-col">${summary.totalWorkingDays}</td>
            <td class="computed-col">100%</td>
          </tr>
          ${rows}
        </tbody>
      </table>
    `;

    // Summary Slab Table
    const slabRows = summary.monthlySlabs.map((ms) => `
      <tr>
        <td style="font-weight:700;">${esc(ms.full)}</td>
        <td>${ms.workingDays}</td>
        <td>${ms.low.b}</td><td>${ms.low.g}</td><td style="font-weight:700;">${ms.low.t}</td>
        <td>${ms.mid.b}</td><td>${ms.mid.g}</td><td style="font-weight:700;">${ms.mid.t}</td>
        <td>${ms.high.b}</td><td>${ms.high.g}</td><td style="font-weight:700;">${ms.high.t}</td>
        <td class="computed-col">${ms.avgRoll.b.toFixed(1)}</td>
        <td class="computed-col">${ms.avgRoll.g.toFixed(1)}</td>
        <td class="computed-col">${ms.avgRoll.t.toFixed(1)}</td>
        <td>${ms.avgAtt.b.toFixed(1)}</td>
        <td>${ms.avgAtt.g.toFixed(1)}</td>
        <td style="font-weight:700;">${ms.avgAtt.t.toFixed(1)}</td>
      </tr>
    `).join('');

    document.getElementById('attendSummaryWrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th rowspan="2">Month</th>
            <th rowspan="2">Work<br/>Days</th>
            <th colspan="3">&lt; 50% Attendance</th>
            <th colspan="3">50% – 79.9%</th>
            <th colspan="3">≥ 80% Attendance</th>
            <th colspan="3">Avg Roll (Sum / WD)</th>
            <th colspan="3">Avg Days / Student</th>
          </tr>
          <tr>
            <th>B</th><th>G</th><th>T</th>
            <th>B</th><th>G</th><th>T</th>
            <th>B</th><th>G</th><th>T</th>
            <th>B</th><th>G</th><th>T</th>
            <th>B</th><th>G</th><th>T</th>
          </tr>
        </thead>
        <tbody>${slabRows}</tbody>
      </table>
    `;
  }

  // ---------- 6. Class Analytics (Inline SVG Charts) ----------
  function renderAnalyticsView() {
    const a = computeClassAnalytics(state.students, state.workingDays, state.school.className);
    const subjSub = document.getElementById('subjectAvgChartSub');
    if (subjSub) {
      subjSub.textContent = `Comparison of SA I Term Total vs. Annual Result across all ${a.subjectStats.length} subjects.`;
    }
    const topStu = a.topPerformers[0];

    document.getElementById('analyticsKpiGrid').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Class Average (Annual)</div>
        <div class="kpi-value">${a.avgAnnualPct.toFixed(1)}%</div>
        <div class="kpi-sub">Out of 600 marks</div>
      </div>
      <div class="kpi-card success">
        <div class="kpi-label">All-Subject Pass Rate</div>
        <div class="kpi-value">${a.overallPassRate.toFixed(1)}%</div>
        <div class="kpi-sub">${a.overallPassCount} of ${a.totalStudents} students</div>
      </div>
      <div class="kpi-card accent">
        <div class="kpi-label">Top Scorer</div>
        <div class="kpi-value">${topStu ? fmtMark(topStu.annualTotal.total) : '—'}</div>
        <div class="kpi-sub">${topStu ? esc(topStu.student.name) + ' (#' + topStu.student.rollNo + ')' : ''}</div>
      </div>
      <div class="kpi-card danger">
        <div class="kpi-label">Need Attention</div>
        <div class="kpi-value">${a.needsAttention.length}</div>
        <div class="kpi-sub">Grade E or &lt;60% attendance</div>
      </div>
    `;

    // Subject Average Grouped Bar Chart (SVG) with direct labels
    const chartW = 560, chartH = 260, padL = 38, padB = 34, padT = 22, padR = 14;
    const plotW = chartW - padL - padR;
    const plotH = chartH - padT - padB;
    const maxPct = Math.max(100, ...a.subjectStats.map((s) => Math.max(s.term1AvgPct, s.annualAvgPct)));
    const groupW = plotW / Math.max(1, a.subjectStats.length);

    const gridLines = [0, 25, 50, 75, 100].map((v) => {
      const y = padT + plotH - (v / maxPct) * plotH;
      return `<line x1="${padL}" y1="${y}" x2="${chartW - padR}" y2="${y}" stroke="#e3eae7" stroke-width="1" stroke-dasharray="${v === 0 ? '' : '3 3'}"/>
              <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#647882">${v}%</text>`;
    }).join('');

    const bars = a.subjectStats.map((st, i) => {
      const gx = padL + i * groupW + groupW * 0.16;
      const bw = groupW * 0.3;
      const h1 = Math.max(0, (st.term1AvgPct / maxPct) * plotH);
      const h2 = Math.max(0, (st.annualAvgPct / maxPct) * plotH);
      const y2 = padT + plotH - h2;
      return `
        <rect x="${gx}" y="${padT + plotH - h1}" width="${bw}" height="${h1}" rx="4" fill="#9bc2bc">
          <title>${st.subject.name} Term 1: ${st.term1AvgPct.toFixed(1)}%</title>
        </rect>
        <rect x="${gx + bw + 4}" y="${y2}" width="${bw}" height="${h2}" rx="4" fill="#075E59">
          <title>${st.subject.name} Annual: ${st.annualAvgPct.toFixed(1)}%</title>
        </rect>
        <text x="${gx + bw + 4 + bw / 2}" y="${Math.max(12, y2 - 5)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#075E59">${st.annualAvgPct.toFixed(0)}%</text>
        <text x="${gx + bw + 2}" y="${chartH - 12}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#172B35">${esc(st.subject.short)}</text>
      `;
    }).join('');

    document.getElementById('subjectAvgChart').innerHTML =
      `<svg viewBox="0 0 ${chartW} ${chartH}" style="width:100%; height:auto; display:block;">${gridLines}${bars}</svg>`;

    // Grade Distribution Bar Chart (SVG) with counts & percentages
    const gradeColors = {
      A1: '#075E59', A2: '#13866F', B1: '#1d7fa5', B2: '#56a3be',
      C1: '#E5A52B', C2: '#d98a1f', D: '#dc6b2f', E: '#c4312b'
    };
    const gMax = Math.max(5, ...GRADE_ORDER.map((g) => a.gradeDistAnnual[g] || 0));
    const gW = 540, gH = 260;
    const gPlotW = gW - padL - padR;
    const gPlotH = gH - padT - padB;
    const slotW = gPlotW / GRADE_ORDER.length;

    const gGrid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const val = Math.round(f * gMax);
      const y = padT + gPlotH - f * gPlotH;
      return `<line x1="${padL}" y1="${y}" x2="${gW - padR}" y2="${y}" stroke="#e3eae7" stroke-width="1" stroke-dasharray="${f === 0 ? '' : '3 3'}"/>
              <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#647882">${val}</text>`;
    }).join('');

    const gBars = GRADE_ORDER.map((g, i) => {
      const cnt = a.gradeDistAnnual[g] || 0;
      const pct = a.totalStudents ? Math.round((cnt / a.totalStudents) * 100) : 0;
      const bh = (cnt / gMax) * gPlotH;
      const x = padL + i * slotW + slotW * 0.2;
      const bw = slotW * 0.6;
      return `
        <rect x="${x}" y="${padT + gPlotH - bh}" width="${bw}" height="${bh}" rx="5" fill="${gradeColors[g]}">
          <title>${g}: ${cnt} students (${pct}%)</title>
        </rect>
        <text x="${x + bw / 2}" y="${Math.max(12, padT + gPlotH - bh - 6)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#172B35">${cnt}${cnt ? ' (' + pct + '%)' : ''}</text>
        <text x="${x + bw / 2}" y="${gH - 12}" text-anchor="middle" font-size="11" font-weight="700" fill="#172B35">${g}</text>
      `;
    }).join('');

    document.getElementById('gradeDistChart').innerHTML =
      `<svg viewBox="0 0 ${gW} ${gH}" style="width:100%; height:auto; display:block;">${gGrid}${gBars}</svg>`;

    // Extra real-data visual breakdown: Subject-wise pass rate bars
    const passBarsEl = document.getElementById('subjectPassBarsWrap');
    if (passBarsEl) {
      passBarsEl.innerHTML = a.subjectStats.length === 0
        ? '<div class="empty-inline">Add students to see subject pass rates.</div>'
        : `<div class="stat-bar-list">${a.subjectStats.map((st) => {
            const cls = st.passRate >= 85 ? 'is-teal' : st.passRate >= 65 ? 'is-gold' : 'is-danger';
            return `
              <div class="stat-bar-row">
                <div class="stat-bar-meta">
                  <strong>${esc(st.subject.name)}${st.subject.isSecondLang ? ' <span class="mini-tag">2L</span>' : ''}</strong>
                  <span>${st.passRate.toFixed(1)}% pass · Avg ${st.annualAvgPct.toFixed(1)}%</span>
                </div>
                <div class="stat-bar-track"><div class="stat-bar-fill ${cls}" style="width:${Math.min(100, Math.max(0, st.passRate)).toFixed(1)}%;"></div></div>
              </div>
            `;
          }).join('')}</div>`;
    }

    // Extra real-data breakdown: Attendance brackets + Boys/Girls average annual score
    const gbEl = document.getElementById('genderAttendBreakdownWrap');
    if (gbEl) {
      const reports = state.students.map((s) => computeStudentReport(s, state.workingDays, state.school.className));
      const boysR = reports.filter((r) => r.student.sex === 'B');
      const girlsR = reports.filter((r) => r.student.sex === 'G');
      const avgOf = (arr, fn) => arr.length ? arr.reduce((sum, x) => sum + fn(x), 0) / arr.length : 0;
      const bAvg = avgOf(boysR, (r) => r.annualTotal.pct || 0);
      const gAvg = avgOf(girlsR, (r) => r.annualTotal.pct || 0);
      const bAtt = avgOf(boysR, (r) => r.attendance.pctExact || 0);
      const gAtt = avgOf(girlsR, (r) => r.attendance.pctExact || 0);
      const attHigh = reports.filter((r) => (r.attendance.pctExact || 0) >= 75).length;
      const attMid = reports.filter((r) => (r.attendance.pctExact || 0) >= 60 && (r.attendance.pctExact || 0) < 75).length;
      const attLow = reports.filter((r) => (r.attendance.pctExact || 0) < 60).length;
      const totalN = Math.max(1, reports.length);

      gbEl.innerHTML = reports.length === 0
        ? '<div class="empty-inline">Add students &amp; attendance to view breakdowns.</div>'
        : `
          <div class="split-kpi-row">
            <div class="split-kpi-box">
              <span class="split-label">Boys (${boysR.length})</span>
              <strong>${bAvg.toFixed(1)}%</strong>
              <small>Avg Annual · ${bAtt.toFixed(1)}% Attd</small>
            </div>
            <div class="split-kpi-box is-emerald">
              <span class="split-label">Girls (${girlsR.length})</span>
              <strong>${gAvg.toFixed(1)}%</strong>
              <small>Avg Annual · ${gAtt.toFixed(1)}% Attd</small>
            </div>
          </div>
          <div class="att-bracket-title">Attendance Distribution (${reports.length} students)</div>
          <div class="stat-bar-list">
            <div class="stat-bar-row">
              <div class="stat-bar-meta"><strong>Good (≥ 75%)</strong><span>${attHigh} students (${Math.round((attHigh / totalN) * 100)}%)</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill is-teal" style="width:${(attHigh / totalN) * 100}%;"></div></div>
            </div>
            <div class="stat-bar-row">
              <div class="stat-bar-meta"><strong>Moderate (60% – 74%)</strong><span>${attMid} students (${Math.round((attMid / totalN) * 100)}%)</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill is-gold" style="width:${(attMid / totalN) * 100}%;"></div></div>
            </div>
            <div class="stat-bar-row">
              <div class="stat-bar-meta"><strong>Low (&lt; 60%)</strong><span>${attLow} students (${Math.round((attLow / totalN) * 100)}%)</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill is-danger" style="width:${(attLow / totalN) * 100}%;"></div></div>
            </div>
          </div>
        `;
    }

    // Top Performers table
    document.getElementById('topPerformersWrap').innerHTML = `
      <table class="mini-table">
        <thead><tr><th>Rank</th><th>Student</th><th class="num">Annual (600)</th><th class="num">%</th><th>Grade</th><th class="num">Att %</th></tr></thead>
        <tbody>
          ${a.topPerformers.map((r, i) => `
            <tr class="clickable" data-open-roll="${esc(r.student.rollNo)}">
              <td><span class="rank-pill rank-${i + 1}">#${i + 1}</span></td>
              <td><strong>${esc(r.student.rollNo)}</strong> · ${esc(r.student.name)}</td>
              <td class="num">${fmtMark(r.annualTotal.total)}</td>
              <td class="num">${r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '—'}</td>
              <td>${gradeSpan(r.annualTotal.grade)}</td>
              <td class="num">${r.attendance.pctRounded}%</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    // Needs Attention table
    document.getElementById('needsAttentionWrap').innerHTML = a.needsAttention.length === 0
      ? '<div style="padding:18px; color:var(--success); font-weight:600;">No students flagged for attention!</div>'
      : `<table class="mini-table">
          <thead><tr><th>Student</th><th>Grade E Subjects</th><th class="num">Annual %</th><th class="num">Att %</th></tr></thead>
          <tbody>
            ${a.needsAttention.slice(0, 12).map((r) => `
              <tr class="clickable" data-open-roll="${esc(r.student.rollNo)}">
                <td><strong>${esc(r.student.rollNo)}</strong> · ${esc(r.student.name)}</td>
                <td>${r.failedSubjectsAnnual.length ? `<span class="badge badge-error">${esc(r.failedSubjectsAnnual.join(', '))}</span>` : '<span style="color:var(--ink-soft);">None</span>'}</td>
                <td class="num">${r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '—'}</td>
                <td class="num" style="color:${r.attendance.pctExact < 60 ? 'var(--danger)' : 'inherit'}; font-weight:${r.attendance.pctExact < 60 ? '800' : '400'};">${r.attendance.pctRounded}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;

    // Subject summary table
    document.getElementById('subjectSummaryTableWrap').innerHTML = `
      <table class="mini-table">
        <thead>
          <tr>
            <th>Subject</th>
            <th class="num">Term 1 Avg %</th>
            <th class="num">SA 2 Avg %</th>
            <th class="num">Annual Avg %</th>
            <th class="num">Pass Rate</th>
            <th class="num">Min %</th>
            <th class="num">Max %</th>
            <th class="num">A1</th><th class="num">A2</th><th class="num">B1</th><th class="num">B2</th><th class="num">C1</th><th class="num">C2</th><th class="num">D</th><th class="num">E</th>
          </tr>
        </thead>
        <tbody>
          ${a.subjectStats.map((st) => `
            <tr>
              <td><strong>${esc(st.subject.name)}${st.subject.isSecondLang ? ' <span style="font-size:10px; color:var(--ink-muted);">(2L)</span>' : ''}</strong></td>
              <td class="num">${st.term1AvgPct.toFixed(1)}%</td>
              <td class="num">${st.sa2AvgPct.toFixed(1)}%</td>
              <td class="num"><strong>${st.annualAvgPct.toFixed(1)}%</strong></td>
              <td class="num" style="color:${st.passRate < 70 ? 'var(--danger)' : 'var(--success)'}; font-weight:700;">${st.passRate.toFixed(1)}%</td>
              <td class="num">${st.minPct.toFixed(0)}%</td>
              <td class="num">${st.maxPct.toFixed(0)}%</td>
              ${GRADE_ORDER.map((g) => `<td class="num">${st.gradeCounts[g] || 0}</td>`).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    // Header quick Class switcher (VI–VII: 6 subjects, VIII–X: 7 subjects)
    const headerClsSel = document.getElementById('headerClassSelect');
    if (headerClsSel) {
      headerClsSel.addEventListener('change', (e) => {
        const newCls = normalizeClassName(e.target.value);
        state.school.className = newCls;
        persistState();
        renderCurrentView();
        const isSix = isSixSubjectClass(newCls);
        showToast(
          isSix
            ? `Switched to Class ${newCls}: 6 Core Subjects (Biology excluded · Science 20M FA / 80M SA).`
            : `Switched to Class ${newCls}: 7 Core Subjects (PS 10/40 & BS 10/40).`,
          'success'
        );
      });
    }

    // Navigation tabs
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Launcher lookup
    function doLookup() {
      const q = (document.getElementById('launcherSearch').value || '').trim();
      if (!q) {
        switchView('report');
        return;
      }
      const exactRoll = state.students.find((s) => String(s.rollNo) === q);
      const byName = exactRoll || state.students.find((s) => (s.name || '').toUpperCase().includes(q.toUpperCase()));
      if (byName) {
        state.selectedRoll = byName.rollNo;
        persistState();
        switchView('report');
      } else {
        showToast(`No student found matching "${q}"`, 'error');
      }
    }
    document.getElementById('btnLauncherGo').addEventListener('click', doLookup);
    document.getElementById('launcherSearch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doLookup();
    });
    document.getElementById('btnHomeOpenVerify').addEventListener('click', () => switchView('verify'));

    // Global delegated clicks (open roll card, jump to verify, apply fix, jump to sheet)
    document.body.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-open-roll]');
      if (openBtn) {
        state.selectedRoll = openBtn.dataset.openRoll;
        persistState();
        switchView('report');
        return;
      }
      const gotoVerify = e.target.closest('[data-goto-verify]');
      if (gotoVerify) {
        currentVerifyFilter = 'error';
        switchView('verify');
        return;
      }
      const trigUpload = e.target.closest('[data-trigger-upload]');
      if (trigUpload) {
        document.getElementById('importModal').classList.add('open');
        return;
      }
      const gotoStu = e.target.closest('[data-goto-students]');
      if (gotoStu) {
        switchView('students');
        return;
      }
      const homeGo = e.target.closest('[data-home-go]');
      if (homeGo) {
        const dest = homeGo.dataset.homeGo;
        if (dest === 'quick') {
          if (window.QuickEntry) window.QuickEntry.open();
        } else if (dest === 'subject-mode') {
          if (window.SubjectTeacher) window.SubjectTeacher.setMode('subject');
        } else {
          switchView(dest);
        }
        return;
      }
      const loadDemo = e.target.closest('[data-load-demo]');
      if (loadDemo) {
        state = window.CCE.createDemoState(state.school.className);
        persistState();
        renderCurrentView();
        if (window.SubjectTeacher && window.SubjectTeacher.refresh) window.SubjectTeacher.refresh();
        showToast('Loaded 10 demo students (5 Girls, 5 Boys) with marks & JUN–SEP attendance!', 'success');
        return;
      }
      const fixBtn = e.target.closest('[data-apply-fix]');
      if (fixBtn) {
        const listEl = document.getElementById('verifyIssueList');
        const audit = listEl._audit;
        const issue = audit && audit.issues.find((i) => i.id === fixBtn.dataset.applyFix);
        if (issue && issue.suggestedFix) {
          issue.suggestedFix.apply(state);
          persistState();
          showToast('Applied fix: ' + issue.suggestedFix.label, 'success');
          renderCurrentView();
        }
        return;
      }
      const jumpBtn = e.target.closest('[data-jump-tab]');
      if (jumpBtn) {
        const tab = jumpBtn.dataset.jumpTab;
        highlightStudentId = jumpBtn.dataset.jumpStu || null;
        if (tab === 'students') {
          switchView('students');
        } else if (tab === 'attend') {
          switchView('attend');
        } else if (FA_KEYS.includes(tab)) {
          currentFaSheet = tab;
          switchView('fa');
        } else if (SA_KEYS.includes(tab)) {
          currentSaSheet = tab;
          switchView('sa');
        }
        setTimeout(() => {
          const hl = document.querySelector('.row-highlight');
          if (hl) hl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
        return;
      }
      const delBtn = e.target.closest('[data-delete-stu]');
      if (delBtn) {
        const stu = state.students.find((s) => s.id === delBtn.dataset.deleteStu);
        if (!stu) return;
        if (confirm(`Remove Roll ${stu.rollNo ?? '?'} — ${stu.name} from all sheets?`)) {
          state.students = state.students.filter((s) => s.id !== stu.id);
          if (String(state.selectedRoll) === String(stu.rollNo)) {
            state.selectedRoll = state.students[0] ? state.students[0].rollNo : null;
          }
          persistState();
          renderCurrentView();
          showToast(`Removed ${stu.name}.`, 'success');
        }
      }
    });

    // Report Card controls
    document.getElementById('reportStudentSelect').addEventListener('change', (e) => {
      state.selectedRoll = e.target.value;
      persistState();
      renderReportView(window.Validator.validateState(state));
    });
    document.getElementById('btnPrevStudent').addEventListener('click', () => {
      const stu = getSelectedStudent();
      const idx = stu ? getStudentIndex(stu) : 0;
      if (idx > 0) {
        state.selectedRoll = state.students[idx - 1].rollNo;
        persistState();
        renderReportView(window.Validator.validateState(state));
      }
    });
    document.getElementById('btnNextStudent').addEventListener('click', () => {
      const stu = getSelectedStudent();
      const idx = stu ? getStudentIndex(stu) : 0;
      if (idx < state.students.length - 1) {
        state.selectedRoll = state.students[idx + 1].rollNo;
        persistState();
        renderReportView(window.Validator.validateState(state));
      }
    });
    // Report Card format switcher & Result line override & Info Excel upload
    document.querySelectorAll('#reportFormatToggle .rc-fmt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.OfficialCard) window.OfficialCard.setFormat(btn.dataset.rcFmt);
        renderReportView(window.Validator.validateState(state));
      });
    });
    const resModeSel = document.getElementById('reportResultMode');
    if (resModeSel) {
      resModeSel.addEventListener('change', (e) => {
        if (window.OfficialCard) window.OfficialCard.setResultMode(e.target.value);
        renderReportView(window.Validator.validateState(state));
      });
    }
    ['btnOpenStuInfoImport', 'btnOpenStuInfoImport2'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => {
        if (window.OfficialCard) window.OfficialCard.openInfoModal();
      });
    });

    document.getElementById('btnPrintSingle').addEventListener('click', () => {
      const fmt = window.OfficialCard ? window.OfficialCard.getFormat() : 'cce';
      document.body.classList.remove('printing-batch');
      window.setPrintOrientation(fmt === 'govt' ? 'portrait' : 'landscape');
      window.print();
    });
    document.getElementById('btnPrintBatch').addEventListener('click', () => {
      const fmt = window.OfficialCard ? window.OfficialCard.getFormat() : 'cce';
      const root = document.getElementById('batchPrintRoot');
      root.innerHTML = fmt === 'govt' && window.OfficialCard
        ? state.students.map((s) => window.OfficialCard.buildHTML(state, s)).join('')
        : state.students.map((s) => buildReportCardHTML(s, [], { forPrint: true })).join('');
      document.body.classList.add('printing-batch');
      window.setPrintOrientation(fmt === 'govt' ? 'portrait' : 'landscape');
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('printing-batch');
          root.innerHTML = '';
        }, 500);
      }, 150);
    });

    // Inline edits on Report Card (Health Checkup & Principal Remarks)
    document.getElementById('reportCardContainer').addEventListener('input', (e) => {
      const hField = e.target.dataset.health;
      const rField = e.target.dataset.remark;
      const stuId = e.target.dataset.stuId;
      if (!stuId) return;
      const stu = state.students.find((s) => s.id === stuId);
      if (!stu) return;
      if (hField) {
        stu.health = stu.health || {};
        stu.health[hField] = e.target.value;
        persistState();
      } else if (rField) {
        stu.remarks = stu.remarks || {};
        stu.remarks[rField] = e.target.value;
        persistState();
      }
    });

    // Verify filters
    document.querySelectorAll('#verifyFilterBar .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentVerifyFilter = btn.dataset.filter;
        renderVerifyView(window.Validator.validateState(state));
      });
    });
    document.getElementById('btnRecheckAudit').addEventListener('click', () => {
      renderVerifyView(window.Validator.validateState(state));
      showToast('Audit refreshed across all sheets.', 'success');
    });
    document.getElementById('btnFillMissingZero').addEventListener('click', () => {
      const count = window.CCE.fillMissingMarksWithZero(state);
      if (count > 0) {
        persistState();
        renderCurrentView();
        showToast(`Set ${count} missing mark(s) to 0.`, 'success');
      } else {
        showToast('No missing marks found — all marks are already filled.', 'success');
      }
    });
    document.getElementById('btnFixAllSafe').addEventListener('click', () => {
      let fixed = 0;
      state.students.forEach((s) => {
        if (s.name) {
          const cleaned = s.name.trim().replace(/\s{2,}/g, ' ');
          if (cleaned !== s.name) {
            s.name = cleaned;
            fixed++;
          }
        }
      });
      if (fixed > 0) {
        persistState();
        renderCurrentView();
        showToast(`Normalized extra spaces in ${fixed} student name(s).`, 'success');
      } else {
        showToast('All student names are already cleanly formatted.');
      }
    });

    // Student Details filters & actions
    document.getElementById('studentsSearch').addEventListener('input', () => renderStudentsView(window.Validator.validateState(state)));
    document.getElementById('studentsGenderFilter').addEventListener('change', () => renderStudentsView(window.Validator.validateState(state)));
    document.getElementById('btnSortStudents').addEventListener('click', () => {
      sortStudents();
      persistState();
      renderStudentsView(window.Validator.validateState(state));
      showToast('Roster sorted by Roll Number.', 'success');
    });
    document.getElementById('btnTrimNames').addEventListener('click', () => {
      let fixed = 0;
      state.students.forEach((s) => {
        if (s.name) {
          const cleaned = s.name.trim().replace(/\s{2,}/g, ' ');
          if (cleaned !== s.name) {
            s.name = cleaned;
            fixed++;
          }
        }
      });
      if (fixed > 0) {
        persistState();
        renderCurrentView();
        showToast(`Cleaned extra spaces in ${fixed} name(s).`, 'success');
      } else {
        showToast('All names are already clean.');
      }
    });

    // Quick Add student inline
    function handleQuickAdd() {
      const rollEl = document.getElementById('qaRoll');
      const nameEl = document.getElementById('qaName');
      const fatherEl = document.getElementById('qaFatherName');
      const sexEl = document.getElementById('qaSex');
      const roll = toNumOrNull(rollEl.value);
      const name = (nameEl.value || '').trim().toUpperCase();
      const fatherName = (fatherEl.value || '').trim().toUpperCase();
      const sex = sexEl.value || 'G';
      if (!roll || !name) {
        showToast('Enter both Roll Number and Full Name.', 'error');
        return;
      }
      const stu = createEmptyStudent(roll, name, sex, fatherName);
      state.students.push(stu);
      sortStudents();
      highlightStudentId = stu.id;
      rollEl.value = '';
      nameEl.value = '';
      fatherEl.value = '';
      persistState();
      renderCurrentView();
      showToast(`Added Roll ${roll} — ${name} (${sex})`, 'success');
      setTimeout(() => {
        const hl = document.querySelector('.row-highlight');
        if (hl) hl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
    document.getElementById('btnQuickAddStudent').addEventListener('click', handleQuickAdd);
    document.getElementById('qaName').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleQuickAdd();
    });
    document.getElementById('qaFatherName').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleQuickAdd();
    });

    // Live editing in Student Details table
    document.getElementById('studentsTableWrap').addEventListener('input', (e) => {
      const inp = e.target;
      const stuId = inp.dataset.stu;
      const field = inp.dataset.stuMeta;
      if (!stuId || !field) return;
      const stu = state.students.find((s) => s.id === stuId);
      if (!stu) return;
      if (field === 'rollNo') {
        const prevRoll = stu.rollNo;
        stu.rollNo = toNumOrNull(inp.value);
        if (String(state.selectedRoll) === String(prevRoll)) state.selectedRoll = stu.rollNo;
      } else if (field === 'name') {
        stu.name = inp.value;
        const hasSpace = stu.name && (/\s{2,}/.test(stu.name) || stu.name !== stu.name.trim());
        inp.classList.toggle('invalid', !!hasSpace);
      } else if (field === 'fatherName') {
        stu.fatherName = inp.value;
      } else if (field === 'sex') {
        stu.sex = inp.value;
      }
      persistState();
      updateHeaderAndBadges();
    });
    document.getElementById('studentsTableWrap').addEventListener('change', (e) => {
      if (e.target.dataset.stuMeta === 'sex') {
        renderStudentsView(window.Validator.validateState(state));
      }
    });

    // Student Mark Entry Form controls & Enter-to-next-field navigation
    function stepFormStudent(delta) {
      const stu = getSelectedStudent();
      const idx = stu ? getStudentIndex(stu) : 0;
      const nextIdx = idx + delta;
      if (nextIdx >= 0 && nextIdx < state.students.length) {
        state.selectedRoll = state.students[nextIdx].rollNo;
        persistState();
        renderMarkFormView();
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
    const formStuSel = document.getElementById('formStudentSelect');
    if (formStuSel) {
      formStuSel.addEventListener('change', (e) => {
        state.selectedRoll = e.target.value;
        persistState();
        renderMarkFormView();
      });
    }
    document.getElementById('btnFormPrevStu').addEventListener('click', () => stepFormStudent(-1));
    document.getElementById('btnFormNextStu').addEventListener('click', () => stepFormStudent(1));
    document.getElementById('btnFormOpenCard').addEventListener('click', () => switchView('report'));
    document.querySelectorAll('#formExamFilter .subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFormSection = btn.dataset.formSec;
        renderMarkFormView();
      });
    });
    document.querySelectorAll('#formInputModeToggle .mf-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.setFormInputMode(btn.dataset.inputMode);
        renderMarkFormView();
      });
    });

    const markFormBox = document.getElementById('markFormContainer');
    if (markFormBox) {
      markFormBox.addEventListener('click', (e) => {
        if (e.target.id === 'btnMfPrevFooter') stepFormStudent(-1);
        else if (e.target.id === 'btnMfNextFooter') stepFormStudent(1);
      });
      function handleMarkFormUpdate(inp) {
        const stu = getSelectedStudent();
        if (!stu) return;
        const SUBJECTS = activeSubjects();

        if (inp.dataset.mfMeta) {
          const f = inp.dataset.mfMeta;
          if (f === 'rollNo') {
            const nr = toNumOrNull(inp.value);
            stu.rollNo = nr;
            state.selectedRoll = nr;
          } else {
            stu[f] = inp.value;
          }
          persistState();
          updateHeaderAndBadges();
          return;
        }
        if (inp.dataset.mfFa) {
          const fk = inp.dataset.mfFa;
          const sid = inp.dataset.mfSubj;
          const ti = Number(inp.dataset.mfTool);
          const subj = SUBJECTS.find((x) => x.id === sid);
          if (!subj) return;
          const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
          stu[fk][sid][ti] = rawVal;
          const numVal = toNumOrNull(rawVal);
          inp.classList.toggle('invalid', numVal !== null && (numVal < 0 || numVal > subj.faToolMax));
        } else if (inp.dataset.mfSa) {
          const sk = inp.dataset.mfSa;
          const sid = inp.dataset.mfSubj;
          const subj = SUBJECTS.find((x) => x.id === sid);
          if (!subj) return;
          const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
          stu[sk][sid] = rawVal;
          const numVal = toNumOrNull(rawVal);
          inp.classList.toggle('invalid', numVal !== null && (numVal < 0 || numVal > subj.saMax));
        } else if (inp.dataset.mfCo) {
          const sk = inp.dataset.mfCo;
          const cid = inp.dataset.mfCc;
          const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
          stu.co[sk][cid] = rawVal;
          const numVal = toNumOrNull(rawVal);
          inp.classList.toggle('invalid', numVal !== null && (numVal < 0 || numVal > 50));
        } else if (inp.dataset.mfAtt) {
          const mk = inp.dataset.mfAtt;
          const wd = toNumOrNull(state.workingDays[mk]) || 0;
          const val = toNumOrNull(inp.value);
          stu.attendance[mk] = val;
          inp.classList.toggle('invalid', val !== null && (val < 0 || (wd > 0 && val > wd)));
        }
        persistState();
        refreshMarkFormLiveTotals(stu);
        updateHeaderAndBadges();
      }
      markFormBox.addEventListener('input', (e) => {
        if (e.target.tagName !== 'SELECT') handleMarkFormUpdate(e.target);
      });
      markFormBox.addEventListener('change', (e) => {
        if (e.target.tagName === 'SELECT') handleMarkFormUpdate(e.target);
      });

      // Press Enter to move smoothly to the next input field (just like Tab!)
      markFormBox.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const fields = Array.from(markFormBox.querySelectorAll('input, select')).filter((el) => !el.disabled);
        const i = fields.indexOf(e.target);
        if (i >= 0) {
          e.preventDefault();
          if (i < fields.length - 1) {
            fields[i + 1].focus();
            if (fields[i + 1].select) fields[i + 1].select();
          } else {
            stepFormStudent(1);
          }
        }
      });
    }

    // FA subtabs & filter
    document.querySelectorAll('#faSubtabs .subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFaSheet = btn.dataset.faSheet;
        renderFaView();
      });
    });
    document.getElementById('faSearch').addEventListener('input', () => renderFaView());

    // Live editing in FA Spreadsheet
    document.getElementById('faTableWrap').addEventListener('input', (e) => {
      const inp = e.target;
      const stuId = inp.dataset.stu;
      if (!stuId || !inp.dataset.fa) return;
      const stu = state.students.find((s) => s.id === stuId);
      if (!stu) return;

      const SUBJECTS = activeSubjects();
      const fk = inp.dataset.fa;
      const subjId = inp.dataset.subj;
      const ti = Number(inp.dataset.tool);
      const subj = SUBJECTS.find((x) => x.id === subjId);
      if (!subj) return;
      const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
      const val = toNumOrNull(rawVal);
      stu[fk][subjId][ti] = rawVal;
      inp.classList.toggle('invalid', val !== null && (val < 0 || val > subj.faToolMax));

      const rep = computeStudentReport(stu, state.workingDays, state.school.className);
      const si = SUBJECTS.findIndex((x) => x.id === subjId);
      const totEl = document.getElementById(`tot_${fk}_${stu.id}_${subjId}`);
      if (totEl) totEl.textContent = fmtMark(rep.subjects[si].fa[fk].total);
      const sgrEl = document.getElementById(`sgr_${fk}_${stu.id}_${subjId}`);
      if (sgrEl) sgrEl.innerHTML = gradeSpan(rep.subjects[si].fa[fk].grade);
      const gEl = document.getElementById(`grand_${fk}_${stu.id}`);
      if (gEl) gEl.textContent = fmtMark(rep.totals[fk].total);
      const grEl = document.getElementById(`gr_${fk}_${stu.id}`);
      if (grEl) grEl.innerHTML = gradeSpan(rep.totals[fk].grade);

      persistState();
      updateHeaderAndBadges();
    });

    // SA & Co-Curricular subtabs & filter
    document.querySelectorAll('#saSubtabs .subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSaSheet = btn.dataset.saSheet;
        renderSaView();
      });
    });
    document.getElementById('saSearch').addEventListener('input', () => renderSaView());

    // Live editing in SA & Co-Curricular Spreadsheet
    document.getElementById('saTableWrap').addEventListener('input', (e) => {
      const inp = e.target;
      const stuId = inp.dataset.stu;
      if (!stuId) return;
      const stu = state.students.find((s) => s.id === stuId);
      if (!stu) return;

      if (inp.dataset.sa) {
        const SUBJECTS = activeSubjects();
        const sk = inp.dataset.sa;
        const subjId = inp.dataset.subj;
        const subj = SUBJECTS.find((x) => x.id === subjId);
        if (!subj) return;
        const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
        const val = toNumOrNull(rawVal);
        stu[sk][subjId] = rawVal;
        inp.classList.toggle('invalid', val !== null && (val < 0 || val > subj.saMax));

        const saSum = SUBJECTS.reduce((acc, sx) => acc + (toNumOrNull(stu[sk][sx.id]) || 0), 0);
        const saAny = SUBJECTS.some((sx) => toNumOrNull(stu[sk][sx.id]) !== null);
        const totEl = document.getElementById(`satot_${sk}_${stu.id}`);
        if (totEl) totEl.textContent = saAny ? fmtMark(saSum) : '';
      } else if (inp.dataset.co) {
        const sk = inp.dataset.co;
        const ccId = inp.dataset.cc;
        const rawVal = window.CCE.parseMarkOrAbsent(inp.value);
        const val = toNumOrNull(rawVal);
        stu.co[sk][ccId] = rawVal;
        inp.classList.toggle('invalid', val !== null && (val < 0 || val > 50));

        const coSum = CO_CURRICULAR.reduce((acc, cc) => acc + (toNumOrNull(stu.co[sk][cc.id]) || 0), 0);
        const coAny = CO_CURRICULAR.some((cc) => toNumOrNull(stu.co[sk][cc.id]) !== null);
        const coGrade = coAny ? window.CCE.getPctGrade((coSum * 100) / 200) : '';
        const ctEl = document.getElementById(`cotot_${sk}_${stu.id}`);
        if (ctEl) ctEl.textContent = coAny ? fmtMark(coSum) : '';
        const cgEl = document.getElementById(`cogr_${sk}_${stu.id}`);
        if (cgEl) cgEl.innerHTML = gradeSpan(coGrade);
      }

      persistState();
      updateHeaderAndBadges();
    });

    // Live editing in Attendance Sheet
    document.getElementById('attendTableWrap').addEventListener('input', (e) => {
      const inp = e.target;
      if (inp.dataset.wd) {
        state.workingDays[inp.dataset.wd] = toNumOrNull(inp.value) || 0;
        persistState();
        renderAttendView();
        updateHeaderAndBadges();
        return;
      }
      if (inp.dataset.att) {
        const stu = state.students.find((s) => s.id === inp.dataset.stu);
        if (!stu) return;
        const mKey = inp.dataset.att;
        const wd = toNumOrNull(state.workingDays[mKey]) || 0;
        const val = toNumOrNull(inp.value);
        stu.attendance[mKey] = val;
        inp.classList.toggle('invalid', val !== null && (val < 0 || (wd > 0 && val > wd)));

        const rep = computeStudentReport(stu, state.workingDays);
        const tEl = document.getElementById(`atttot_${stu.id}`);
        if (tEl) tEl.textContent = fmtMark(rep.attendance.totalPresent);
        const pEl = document.getElementById(`attpct_${stu.id}`);
        if (pEl) pEl.textContent = rep.attendance.pctRounded + '%';

        persistState();
        updateHeaderAndBadges();
      }
    });

    // Combined Sheets (COM) subtabs, attendance period & export/print
    document.querySelectorAll('#comSubtabs .subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentComExam = btn.dataset.comExam;
        renderCombinedView();
      });
    });
    const comPeriodSel = document.getElementById('comAttendPeriod');
    if (comPeriodSel) {
      comPeriodSel.addEventListener('change', (e) => {
        currentComAttendPeriod = e.target.value;
        if (currentComAttendPeriod === 'custom' && currentComCustomMonths === null) {
          const entered = getEnteredMonthKeys();
          saveComCustomMonths(entered.length > 0 ? entered : MONTHS.map((m) => m.key));
        }
        renderCombinedView();
      });
    }
    const comMonthsBar = document.getElementById('comCustomMonthsBar');
    if (comMonthsBar) {
      comMonthsBar.addEventListener('change', (e) => {
        const mKey = e.target.dataset && e.target.dataset.comMonth;
        if (!mKey) return;
        const set = new Set(Array.isArray(currentComCustomMonths) ? currentComCustomMonths : []);
        if (e.target.checked) set.add(mKey);
        else set.delete(mKey);
        saveComCustomMonths(MONTHS.map((m) => m.key).filter((k) => set.has(k)));
        renderCombinedView();
      });
      comMonthsBar.addEventListener('click', (e) => {
        if (e.target.id === 'btnComMonthsAll') {
          saveComCustomMonths(MONTHS.map((m) => m.key));
          renderCombinedView();
        } else if (e.target.id === 'btnComMonthsClear') {
          saveComCustomMonths([]);
          renderCombinedView();
        } else if (e.target.id === 'btnComMonthsEntered') {
          saveComCustomMonths(getEnteredMonthKeys());
          renderCombinedView();
        }
      });
    }
    const btnPrintCom = document.getElementById('btnPrintCom');
    if (btnPrintCom) {
      btnPrintCom.addEventListener('click', () => {
        document.body.classList.remove('printing-batch');
        window.setPrintOrientation('portrait');
        window.print();
      });
    }
    const btnPrintAllCom = document.getElementById('btnPrintAllCom');
    if (btnPrintAllCom) {
      btnPrintAllCom.addEventListener('click', () => {
        const root = document.getElementById('batchPrintRoot');
        const comContainer = document.getElementById('comSheetContainer');
        if (!root || !comContainer) return;
        const savedExam = currentComExam;
        const allKeys = ['fa1', 'fa2', 'sa1_80', 'sa1', 'fa3', 'fa4', 'sa2_80', 'sa2'];
        const pages = allKeys.map((k) => {
          currentComExam = k;
          renderCombinedView();
          return comContainer.innerHTML;
        });
        currentComExam = savedExam;
        renderCombinedView();
        root.innerHTML = pages.join('');
        document.body.classList.add('printing-batch');
        window.setPrintOrientation('portrait');
        setTimeout(() => {
          window.print();
          setTimeout(() => {
            document.body.classList.remove('printing-batch');
            root.innerHTML = '';
          }, 500);
        }, 150);
      });
    }
    const btnExportCom = document.getElementById('btnExportCom');
    if (btnExportCom) {
      btnExportCom.addEventListener('click', () => {
        try {
          window.ExcelIO.exportSingleComToExcel(state, currentComExam, currentComAttendPeriod, currentComCustomMonths);
          showToast(`Exported ${currentComExam.toUpperCase().replace(/(\d)/, ' $1')} COM sheet to Excel!`, 'success');
        } catch (err) {
          showToast('Export failed: ' + err.message, 'error');
        }
      });
    }

    // Export Excel
    document.getElementById('btnExportExcel').addEventListener('click', () => {
      try {
        window.ExcelIO.exportStateToExcel(state);
        showToast('Exported styled 18-sheet CCE Excel workbook (including all 8 COM sheets)!', 'success');
      } catch (err) {
        showToast('Export failed: ' + err.message, 'error');
      }
    });

    // Import Modal
    const importModal = document.getElementById('importModal');
    const closeImport = () => {
      importModal.classList.remove('open');
      pendingImportState = null;
      document.getElementById('btnConfirmImport').disabled = true;
      document.getElementById('importPreviewArea').style.display = 'none';
      document.getElementById('excelFileInput').value = '';
    };
    document.getElementById('btnOpenImport').addEventListener('click', () => importModal.classList.add('open'));
    document.getElementById('btnCloseImport').addEventListener('click', closeImport);
    document.getElementById('btnCancelImport').addEventListener('click', closeImport);

    const dropzone = document.getElementById('excelDropzone');
    const fileInput = document.getElementById('excelFileInput');
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleExcelFile(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) handleExcelFile(e.target.files[0]);
    });

    function handleExcelFile(file) {
      const progWrap = document.getElementById('importProgressWrap');
      const progFill = document.getElementById('importProgressFill');
      if (progWrap) progWrap.style.display = 'block';
      if (progFill) progFill.style.width = '35%';

      const reader = new FileReader();
      reader.onload = (ev) => {
        if (progFill) progFill.style.width = '75%';
        setTimeout(() => {
          try {
            const data = new Uint8Array(ev.target.result);
            const wb = window.XLSX.read(data, { type: 'array' });
            const { state: newState, verification } = window.ExcelIO.parseWorkbookToState(wb, file.name);
            const newAudit = window.Validator.validateState(newState);

            if (progFill) progFill.style.width = '100%';
            setTimeout(() => { if (progWrap) progWrap.style.display = 'none'; }, 240);

            const preview = document.getElementById('importPreviewArea');
            preview.style.display = 'block';
            const chips = verification.checks.map((c) =>
              `<span class="verify-chip ${c.status}">${esc(c.name)} <span>${c.found ? '✓' : '✗'}</span></span>`
            ).join('');

            preview.innerHTML = `
              <div style="border:1px solid var(--border); border-radius:10px; padding:14px; background:var(--surface-subtle);">
                <div style="font-weight:700; font-size:13.5px; margin-bottom:4px; color:var(--ink);">File: ${esc(file.name)}</div>
                <div style="font-size:12.5px; color:var(--ink-muted);">
                  Found <strong>${newState.students.length}</strong> students ·
                  <strong style="color:${newAudit.counts.error ? 'var(--danger)' : 'var(--success)'};">${newAudit.counts.error} range errors</strong> ·
                  ${newAudit.counts.warning} blank warnings
                </div>
                <div class="verify-grid">${chips}</div>
                ${verification.valid ? '' : `<div style="margin-top:8px; font-size:12px; color:var(--danger); font-weight:600;">Missing required sheets: ${esc(verification.missingRequired.join(', '))}</div>`}
              </div>
            `;
            pendingImportState = newState;
            document.getElementById('btnConfirmImport').disabled = newState.students.length === 0;
          } catch (err) {
            if (progWrap) progWrap.style.display = 'none';
            showToast('Could not read Excel file: ' + err.message, 'error');
          }
        }, 80);
      };
      reader.readAsArrayBuffer(file);
    }

    document.getElementById('btnConfirmImport').addEventListener('click', () => {
      if (!pendingImportState) return;
      state = pendingImportState;
      persistState();
      closeImport();
      switchView('verify');
      showToast(`Imported ${state.students.length} students from ${state.lastImportedFile}`, 'success');
    });

    document.getElementById('btnDownloadTemplate6').addEventListener('click', () => {
      window.ExcelIO.downloadBlankTemplate('6');
      showToast('Downloaded Class VI & VII (6 Subjects) Excel template.', 'success');
    });
    document.getElementById('btnDownloadTemplate7').addEventListener('click', () => {
      window.ExcelIO.downloadBlankTemplate('7');
      showToast('Downloaded Class VIII–X (7 Subjects) Excel template.', 'success');
    });

    document.getElementById('btnBackupJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TG_CCE_Backup_${state.school.academicYear}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('JSON backup saved.', 'success');
    });

    document.getElementById('btnRestoreJson').addEventListener('click', () => {
      document.getElementById('jsonFileInput').click();
    });
    document.getElementById('jsonFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.students)) throw new Error('Invalid backup format');
          state = parsed;
          persistState();
          closeImport();
          renderCurrentView();
          showToast('Restored JSON backup!', 'success');
        } catch (err) {
          showToast('Restore failed: ' + err.message, 'error');
        }
      };
      r.readAsText(file);
    });

    document.getElementById('btnResetDefault').addEventListener('click', () => {
      if (!confirm('Clear all current students and marks to start completely blank?')) return;
      state = window.CCE.createBlankState(state.school.className);
      persistState();
      closeImport();
      renderCurrentView();
      showToast('Cleared all data — ready for a fresh Excel upload or manual entry.', 'success');
    });

    // School Settings Modal
    const settingsModal = document.getElementById('settingsModal');
    document.getElementById('btnSchoolSettings').addEventListener('click', () => {
      document.getElementById('setSchoolName').value = state.school.name || '';
      document.getElementById('setSchoolLoc').value = state.school.location || '';
      document.getElementById('setYear').value = state.school.academicYear || '';
      const normCls = normalizeClassName(state.school.className);
      document.getElementById('setClass').value = ['VI', 'VII', 'VIII', 'IX', 'X'].includes(normCls) ? normCls : 'VIII';
      document.getElementById('setSection').value = state.school.section || '';
      document.getElementById('setTeacher').value = state.school.classTeacher || '';
      document.getElementById('setPrincipal').value = state.school.principalName || '';
      pendingTgLogo = undefined;
      pendingSchoolLogo = undefined;
      renderLogoPreview('tgLogoPreview', 'btnRemoveTgLogo', state.school.tgLogo || '', 'No TG Logo');
      renderLogoPreview('schoolLogoPreview', 'btnRemoveSchoolLogo', state.school.schoolLogo || '', 'No School Logo');
      settingsModal.classList.add('open');
    });
    const tgBtn = document.getElementById('btnUploadTgLogo');
    const tgInp = document.getElementById('tgLogoInput');
    const tgRem = document.getElementById('btnRemoveTgLogo');
    if (tgBtn && tgInp) tgBtn.addEventListener('click', () => tgInp.click());
    if (tgInp) tgInp.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      resizeLogoFile(f, (dataUrl) => {
        pendingTgLogo = dataUrl;
        renderLogoPreview('tgLogoPreview', 'btnRemoveTgLogo', dataUrl, 'No TG Logo');
      });
      tgInp.value = '';
    });
    if (tgRem) tgRem.addEventListener('click', () => {
      pendingTgLogo = '';
      renderLogoPreview('tgLogoPreview', 'btnRemoveTgLogo', '', 'No TG Logo');
    });

    const scBtn = document.getElementById('btnUploadSchoolLogo');
    const scInp = document.getElementById('schoolLogoInput');
    const scRem = document.getElementById('btnRemoveSchoolLogo');
    if (scBtn && scInp) scBtn.addEventListener('click', () => scInp.click());
    if (scInp) scInp.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      resizeLogoFile(f, (dataUrl) => {
        pendingSchoolLogo = dataUrl;
        renderLogoPreview('schoolLogoPreview', 'btnRemoveSchoolLogo', dataUrl, 'No School Logo');
      });
      scInp.value = '';
    });
    if (scRem) scRem.addEventListener('click', () => {
      pendingSchoolLogo = '';
      renderLogoPreview('schoolLogoPreview', 'btnRemoveSchoolLogo', '', 'No School Logo');
    });

    const closeSettings = () => settingsModal.classList.remove('open');
    document.getElementById('btnCloseSettings').addEventListener('click', closeSettings);
    document.getElementById('btnCancelSettings').addEventListener('click', closeSettings);
    document.getElementById('btnSaveSettings').addEventListener('click', () => {
      state.school.name = document.getElementById('setSchoolName').value.trim() || state.school.name;
      state.school.location = document.getElementById('setSchoolLoc').value.trim();
      state.school.academicYear = document.getElementById('setYear').value.trim() || '2024-25';
      state.school.className = document.getElementById('setClass').value.trim() || 'VIII';
      state.school.section = document.getElementById('setSection').value.trim() || 'A';
      state.school.classTeacher = document.getElementById('setTeacher').value.trim();
      state.school.principalName = document.getElementById('setPrincipal').value.trim();
      if (pendingTgLogo !== undefined) state.school.tgLogo = pendingTgLogo;
      if (pendingSchoolLogo !== undefined) state.school.schoolLogo = pendingSchoolLogo;
      persistState();
      closeSettings();
      renderCurrentView();
      if (window.SubjectTeacher && window.SubjectTeacher.refresh) window.SubjectTeacher.refresh();
      showToast('School details & logos updated.', 'success');
    });

    // Add Student Modal
    const addModal = document.getElementById('addStudentModal');
    document.getElementById('btnAddStudent').addEventListener('click', () => {
      const maxRoll = state.students.reduce((m, s) => Math.max(m, Number(s.rollNo) || 0), 0);
      document.getElementById('newStuRoll').value = maxRoll + 1;
      document.getElementById('newStuName').value = '';
      document.getElementById('newStuFatherName').value = '';
      addModal.classList.add('open');
    });
    const closeAdd = () => addModal.classList.remove('open');
    document.getElementById('btnCloseAddStudent').addEventListener('click', closeAdd);
    document.getElementById('btnCancelAddStudent').addEventListener('click', closeAdd);
    document.getElementById('btnConfirmAddStudent').addEventListener('click', () => {
      const roll = toNumOrNull(document.getElementById('newStuRoll').value);
      const name = document.getElementById('newStuName').value.trim().toUpperCase();
      const fatherName = document.getElementById('newStuFatherName').value.trim().toUpperCase();
      const sex = document.getElementById('newStuSex').value;
      if (!roll || !name) {
        showToast('Enter both roll number and student name.', 'error');
        return;
      }
      const stu = createEmptyStudent(roll, name, sex, fatherName);
      state.students.push(stu);
      sortStudents();
      highlightStudentId = stu.id;
      persistState();
      closeAdd();
      renderCurrentView();
      showToast(`Added Roll ${roll} — ${name}`, 'success');
    });

    // Mobile Drawer Menu
    const mobileDrawer = document.getElementById('mobileDrawer');
    const mobileBackdrop = document.getElementById('mobileDrawerBackdrop');
    const btnOpenMenu = document.getElementById('btnOpenMobileMenu');
    const closeMobileMenu = () => {
      if (mobileDrawer) mobileDrawer.classList.remove('open');
      if (mobileBackdrop) mobileBackdrop.classList.remove('open');
      if (btnOpenMenu) btnOpenMenu.setAttribute('aria-expanded', 'false');
    };
    const openMobileMenu = () => {
      if (mobileDrawer) mobileDrawer.classList.add('open');
      if (mobileBackdrop) mobileBackdrop.classList.add('open');
      if (btnOpenMenu) btnOpenMenu.setAttribute('aria-expanded', 'true');
      // Sync drawer active mode pill
      const isSubj = document.body.classList.contains('mode-subject');
      document.querySelectorAll('.drawer-mode-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.drawerMode === (isSubj ? 'subject' : 'class'));
      });
    };
    if (btnOpenMenu) btnOpenMenu.addEventListener('click', openMobileMenu);
    const btnCloseMenu = document.getElementById('btnCloseMobileMenu');
    if (btnCloseMenu) btnCloseMenu.addEventListener('click', closeMobileMenu);
    if (mobileBackdrop) mobileBackdrop.addEventListener('click', closeMobileMenu);

    document.querySelectorAll('.drawer-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.drawerMode;
        const headerBtn = document.querySelector(`#appModeSwitch .mode-btn[data-mode="${target}"]`);
        if (headerBtn) headerBtn.click();
        document.querySelectorAll('.drawer-mode-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.drawerMode === target);
        });
        closeMobileMenu();
      });
    });

    const drCls = document.getElementById('drawerClassSelect');
    if (drCls) {
      drCls.addEventListener('change', (e) => {
        const newCls = normalizeClassName(e.target.value);
        state.school.className = newCls;
        persistState();
        renderCurrentView();
        closeMobileMenu();
        showToast(`Switched to Class ${newCls}`, 'success');
      });
    }

    document.querySelectorAll('.drawer-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchView(btn.dataset.drawerView);
        closeMobileMenu();
      });
    });

    const drQE = document.getElementById('btnDrawerQuickEntry');
    if (drQE) drQE.addEventListener('click', () => { closeMobileMenu(); document.getElementById('btnOpenQuickEntry').click(); });
    const drSet = document.getElementById('btnDrawerSettings');
    if (drSet) drSet.addEventListener('click', () => { closeMobileMenu(); document.getElementById('btnSchoolSettings').click(); });
    const drImp = document.getElementById('btnDrawerImport');
    if (drImp) drImp.addEventListener('click', () => { closeMobileMenu(); importModal.classList.add('open'); });
    const drExp = document.getElementById('btnDrawerExport');
    if (drExp) drExp.addEventListener('click', () => { closeMobileMenu(); document.getElementById('btnExportExcel').click(); });

    const btnSumDash = document.getElementById('btnSummaryOpenStudentDash');
    if (btnSumDash) btnSumDash.addEventListener('click', () => {
      if (window.StudentDash) window.StudentDash.openStudent(state.selectedRoll);
    });
    const btnSumGroups = document.getElementById('btnSummaryOpenGroups');
    if (btnSumGroups) btnSumGroups.addEventListener('click', () => {
      if (window.StudentDash) window.StudentDash.openGroups('annual');
    });

    // Escape closes modals and mobile drawer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeImport();
        closeSettings();
        closeAdd();
        closeMobileMenu();
      }
    });
  }

  // ---------- Boot ----------
  bindEvents();
  renderCurrentView();
})();
