/* ==========================================================================
   Subject Teacher Studio (Up to 6 Classes — Exact 8-Sheet CCE Format)
   Sheets: ENTRY, FA I, FA II, SA I, FA III, FA IV, SA II, PMR
   Rule: PHY SCIENCE / BIO SCIENCE for Classes VIII–X => 10M FA (2.5x4) / 40M SA (50M Total)
         All other subjects & VI–VII => 20M FA (5x4) / 80M SA (100M Total)
         HINDI automatically applies Second Language (2L) grading scale.
   ========================================================================== */
(function (global) {
  'use strict';

  const ST_STORAGE_KEY = 'tg_cce_subject_teacher_v1';
  const MODE_STORAGE_KEY = 'tg_cce_app_mode_v1';
  const MAX_CLASSES = 6;

  const SUBJECT_DEFS = {
    tel: { id: 'tel', name: 'TELUGU', short: 'TEL', isSecondLang: false },
    hin: { id: 'hin', name: 'HINDI', short: 'HIN', isSecondLang: true },
    eng: { id: 'eng', name: 'ENGLISH', short: 'ENG', isSecondLang: false },
    mat: { id: 'mat', name: 'MATHEMATICS', short: 'MAT', isSecondLang: false },
    sci: { id: 'sci', name: 'GENERAL SCIENCE', short: 'SCI', isSecondLang: false },
    ps:  { id: 'ps',  name: 'PHY SCIENCE', short: 'PS', isSecondLang: false },
    bs:  { id: 'bs',  name: 'BIO SCIENCE', short: 'BS', isSecondLang: false },
    soc: { id: 'soc', name: 'SOCIAL', short: 'SOC', isSecondLang: false }
  };

  const TOOL_LABELS = [
    { full: 'OBSER./CLASSROOM PROC', short: 'OBS' },
    { full: 'WRITTEN WORKS', short: 'WRT' },
    { full: 'PROJECT WORKS', short: 'PRJ' },
    { full: 'SLIP TEST', short: 'SLP' }
  ];

  const {
    FA_KEYS, FA_LABELS, GRADE_ORDER,
    toNumOrNull, roundHalfUp, getFaGrade, getPctGrade, getGradeClass, fmtMark, normalizeClassName
  } = global.CCE;

  let stState = loadStState();
  let currentStView = 'classes';
  let currentStFormStuId = null;
  let editingClassId = null;
  let highlightStuId = null;
  let stSaveTimer = null;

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
    }, 2900);
  }

  function gradeSpan(grade) {
    if (!grade) return '<span class="gr-badge grade-empty">—</span>';
    return `<span class="gr-badge ${getGradeClass(grade)}">${esc(grade)}</span>`;
  }

  function getSharedSchool() {
    if (global.getCCESchoolInfo) return global.getCCESchoolInfo();
    return {
      name: 'YOUR SCHOOL NAME',
      location: 'VILLAGE / MANDAL, DISTRICT',
      academicYear: '2025-26',
      principalName: '',
      classTeacher: ''
    };
  }

  function getScheme(className, subjectId) {
    const normCls = normalizeClassName(className);
    const subj = SUBJECT_DEFS[subjectId] || SUBJECT_DEFS.mat;
    const isUpper = ['VIII', 'IX', 'X'].includes(normCls);
    const isSplitSci = (subjectId === 'ps' || subjectId === 'bs') && isUpper;
    return {
      className: normCls,
      subjectId: subj.id,
      subjectName: subj.name,
      short: subj.short,
      isSecondLang: subj.isSecondLang,
      isSplitSci,
      faToolMax: isSplitSci ? 2.5 : 5,
      faMax: isSplitSci ? 10 : 20,
      saMax: isSplitSci ? 40 : 80,
      totalMax: isSplitSci ? 50 : 100,
      scale: isSplitSci ? 2 : 1
    };
  }

  function loadStState() {
    try {
      const raw = localStorage.getItem(ST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.classes)) return parsed;
      }
    } catch (e) {}
    return {
      classes: [],
      activeClassId: null
    };
  }

  function persistStState() {
    const ind = document.getElementById('saveIndicator');
    if (ind) ind.textContent = 'Saving...';
    clearTimeout(stSaveTimer);
    stSaveTimer = setTimeout(() => {
      try {
        localStorage.setItem(ST_STORAGE_KEY, JSON.stringify(stState));
        if (ind) ind.textContent = 'Auto-saved';
      } catch (e) {
        if (ind) ind.textContent = 'Save failed';
      }
    }, 160);
  }

  function getActiveClass() {
    if (!stState.classes.length) return null;
    let found = stState.classes.find((c) => c.id === stState.activeClassId);
    if (!found) {
      found = stState.classes[0];
      stState.activeClassId = found.id;
    }
    return found;
  }

  function createEmptyStStudent(rollNo, name, sex, fatherName) {
    return {
      id: `st_stu_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      rollNo: rollNo !== undefined && rollNo !== null && rollNo !== '' ? Number(rollNo) : null,
      name: name || '',
      fatherName: fatherName || '',
      sex: sex || 'G',
      fa1: [0, 0, 0, 0],
      fa2: [0, 0, 0, 0],
      fa3: [0, 0, 0, 0],
      fa4: [0, 0, 0, 0],
      sa1: 0,
      sa2: 0
    };
  }

  function sortClassStudents(clsObj) {
    clsObj.students.sort((a, b) => {
      if (a.rollNo === null && b.rollNo === null) return 0;
      if (a.rollNo === null) return 1;
      if (b.rollNo === null) return -1;
      return a.rollNo - b.rollNo;
    });
  }

  function computeStStudent(stu, scheme) {
    const fa = {};
    FA_KEYS.forEach((fk) => {
      const raw = Array.isArray(stu[fk]) ? stu[fk] : [0, 0, 0, 0];
      const tools = [0, 1, 2, 3].map((i) => toNumOrNull(raw[i]) || 0);
      const sum = roundHalfUp(tools.reduce((a, b) => a + b, 0));
      const toolGrades = tools.map((v) =>
        getPctGrade((v * 100) / scheme.faToolMax, scheme.isSecondLang)
      );
      const grade = getFaGrade(sum, scheme.scale, scheme.isSecondLang);
      fa[fk] = { tools, toolGrades, total: sum, grade };
    });

    const faAvg1 = roundHalfUp((fa.fa1.total + fa.fa2.total) / 2);
    const sa1Mark = toNumOrNull(stu.sa1) || 0;
    const sa1Total = faAvg1 + sa1Mark;
    const sa1 = {
      faAvg: faAvg1,
      faGrade: getFaGrade(faAvg1, scheme.scale, scheme.isSecondLang),
      saMark: sa1Mark,
      saGrade: getPctGrade((sa1Mark * 100) / scheme.saMax, scheme.isSecondLang),
      total: sa1Total,
      pct: (sa1Total * 100) / scheme.totalMax,
      totalGrade: getPctGrade((sa1Total * 100) / scheme.totalMax, scheme.isSecondLang)
    };

    const faAvg2 = roundHalfUp((fa.fa1.total + fa.fa2.total + fa.fa3.total + fa.fa4.total) / 4);
    const sa2Mark = toNumOrNull(stu.sa2) || 0;
    const sa2Total = faAvg2 + sa2Mark;
    const sa2 = {
      faAvg: faAvg2,
      faGrade: getFaGrade(faAvg2, scheme.scale, scheme.isSecondLang),
      saMark: sa2Mark,
      saGrade: getPctGrade((sa2Mark * 100) / scheme.saMax, scheme.isSecondLang),
      total: sa2Total,
      pct: (sa2Total * 100) / scheme.totalMax,
      totalGrade: getPctGrade((sa2Total * 100) / scheme.totalMax, scheme.isSecondLang)
    };

    return { fa, sa1, sa2 };
  }

  function buildGradingAsideHTML(gradeStats, teacherLabel) {
    let totB = 0, totG = 0, totT = 0;
    const rows = GRADE_ORDER.map((g) => {
      const gs = gradeStats[g];
      totB += gs.b; totG += gs.g; totT += gs.t;
      const bandCls = g === 'E' ? 'cg-band band-e' : 'cg-band';
      return `
        <tr><td colspan="3" class="${bandCls}">${g}</td></tr>
        <tr class="cg-bgt"><th>B</th><th>G</th><th>T</th></tr>
        <tr><td>${gs.b}</td><td>${gs.g}</td><td style="font-weight:800;">${gs.t}</td></tr>
      `;
    }).join('');
    return `
      <aside class="com-grading-box">
        <table class="com-grade-table">
          <thead><tr><th colspan="3" class="cg-title">GRADING</th></tr></thead>
          <tbody>
            ${rows}
            <tr><td colspan="3" class="cg-band band-total">TOTAL</td></tr>
            <tr class="cg-bgt"><th>B</th><th>G</th><th>T</th></tr>
            <tr style="font-weight:800; background:#f4f1ea;"><td>${totB}</td><td>${totG}</td><td>${totT}</td></tr>
          </tbody>
        </table>
        <div class="com-sign-box">${teacherLabel ? esc(teacherLabel) + '<br/>' : ''}SUBJECT TEACHER</div>
        <div class="com-sign-box">CLASS TEACHER</div>
        <div class="com-sign-box">HEAD MASTER</div>
      </aside>
    `;
  }

  function makeEmptyGradeStats() {
    const gs = {};
    GRADE_ORDER.forEach((g) => { gs[g] = { b: 0, g: 0, t: 0 }; });
    return gs;
  }

  function bumpGradeStat(gs, grade, sex) {
    if (!grade || !gs[grade]) return;
    if (sex === 'B') gs[grade].b++;
    else if (sex === 'G') gs[grade].g++;
    gs[grade].t++;
  }

  function formatSchemeBadge(scheme) {
    return `${scheme.faMax}M FA (${scheme.faToolMax}×4) · ${scheme.saMax}M SA · ${scheme.totalMax}M Total${scheme.isSecondLang ? ' · 2L Scale' : ''}`;
  }

  // ---------- Views ----------
  function updateStNavAndContext() {
    const countBadge = document.getElementById('stClassCountBadge');
    if (countBadge) countBadge.textContent = String(stState.classes.length);

    document.querySelectorAll('.st-nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stView === currentStView);
    });

    const ctxBar = document.getElementById('stContextBar');
    const active = getActiveClass();
    if (!ctxBar) return;

    if (currentStView === 'classes' || !active) {
      ctxBar.style.display = 'none';
      return;
    }

    ctxBar.style.display = 'flex';
    const sel = document.getElementById('stActiveClassSelect');
    if (sel) {
      sel.innerHTML = stState.classes.map((c) => {
        const sc = getScheme(c.className, c.subjectId);
        return `<option value="${esc(c.id)}" ${c.id === active.id ? 'selected' : ''}>${esc(sc.className)} ${esc(c.section)} — ${esc(sc.subjectName)} (${c.students.length} stu)</option>`;
      }).join('');
    }
    const pill = document.getElementById('stSchemePill');
    if (pill) {
      const sc = getScheme(active.className, active.subjectId);
      pill.textContent = formatSchemeBadge(sc);
      pill.className = sc.isSplitSci ? 'badge badge-warning' : 'badge badge-info';
    }
    const printBtn = document.getElementById('btnStPrintSheet');
    if (printBtn) {
      printBtn.textContent = currentStView === 'pmr'
        ? 'Print PMR (A4 Landscape)'
        : 'Print Sheet (A4 Portrait)';
    }
  }

  function renderCurrentStView() {
    updateStNavAndContext();
    const wrap = document.getElementById('stViewContent');
    if (!wrap) return;

    if (currentStView === 'classes') {
      wrap.innerHTML = renderClassesDashboardHTML();
      return;
    }

    const clsObj = getActiveClass();
    if (!clsObj) {
      wrap.innerHTML = `
        <div class="card"><div class="card-body" style="text-align:center; padding:32px;">
          <h3 style="margin:0 0 8px; color:var(--primary);">No Classes Added Yet</h3>
          <p style="margin:0 0 16px; color:var(--ink-muted); font-size:13px;">Add up to 6 classes for your subject(s) to maintain ENTRY, FA I–IV, SA I–II, and PMR sheets.</p>
          <button type="button" class="btn btn-primary" data-st-action="new-class">+ Add Your First Class (0/6)</button>
        </div></div>
      `;
      return;
    }

    if (currentStView === 'entry') {
      wrap.innerHTML = renderEntryHTML(clsObj);
    } else if (currentStView === 'form') {
      wrap.innerHTML = renderStFormHTML(clsObj);
    } else if (FA_KEYS.includes(currentStView)) {
      wrap.innerHTML = buildFaSheetHTML(clsObj, currentStView);
    } else if (currentStView === 'sa1' || currentStView === 'sa2') {
      wrap.innerHTML = buildSaSheetHTML(clsObj, currentStView);
    } else if (currentStView === 'pmr') {
      wrap.innerHTML = buildPmrSheetHTML(clsObj);
    }
  }

  function renderClassesDashboardHTML() {
    const sch = getSharedSchool();
    const totalStudents = stState.classes.reduce((acc, c) => acc + c.students.length, 0);
    const splitCount = stState.classes.filter((c) => getScheme(c.className, c.subjectId).isSplitSci).length;

    const cards = stState.classes.map((c) => {
      const sc = getScheme(c.className, c.subjectId);
      const boys = c.students.filter((s) => s.sex === 'B').length;
      const girls = c.students.filter((s) => s.sex === 'G').length;
      let pctSum = 0, passCnt = 0;
      c.students.forEach((stu) => {
        const res = computeStStudent(stu, sc);
        pctSum += res.sa2.pct;
        if (res.sa2.totalGrade !== 'E') passCnt++;
      });
      const avgPct = c.students.length ? (pctSum / c.students.length).toFixed(1) + '%' : '—';
      const passRate = c.students.length ? ((passCnt * 100) / c.students.length).toFixed(0) + '%' : '—';

      return `
        <article class="st-class-card ${sc.isSplitSci ? 'is-split' : ''}">
          <div class="st-class-card-head">
            <div>
              <h3 class="st-class-title">Class ${esc(sc.className)} – ${esc(c.section)}</h3>
              <div style="font-size:13px; font-weight:700; color:var(--ink); margin-top:2px;">
                ${esc(sc.subjectName)}${sc.isSecondLang ? ' <span class="badge badge-info">2L Scale</span>' : ''}
              </div>
            </div>
            <span class="badge ${sc.isSplitSci ? 'badge-warning' : 'badge-fixed'}">${sc.faMax}M FA / ${sc.saMax}M SA</span>
          </div>

          <div class="st-class-stats">
            <div><strong>${c.students.length}</strong><span>${girls}G · ${boys}B</span></div>
            <div><strong>${avgPct}</strong><span>Annual Avg</span></div>
            <div><strong>${passRate}</strong><span>Pass Rate</span></div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:auto;">
            <button type="button" class="btn btn-sm btn-primary" data-st-open-class="${esc(c.id)}" data-st-target="entry">ENTRY</button>
            <button type="button" class="btn btn-sm" data-st-open-class="${esc(c.id)}" data-st-target="fa1">FA I</button>
            <button type="button" class="btn btn-sm" data-st-open-class="${esc(c.id)}" data-st-target="sa1">SA I</button>
            <button type="button" class="btn btn-sm" data-st-open-class="${esc(c.id)}" data-st-target="pmr">PMR</button>
            <button type="button" class="btn btn-sm" data-st-edit-class="${esc(c.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger-outline" data-st-delete-class="${esc(c.id)}">Delete</button>
          </div>
        </article>
      `;
    }).join('');

    const addSlotCard = stState.classes.length < MAX_CLASSES ? `
      <button type="button" class="st-class-card is-add" data-st-action="new-class">
        <div style="font-size:28px; font-weight:300; line-height:1;">+</div>
        <div style="font-size:14px; font-weight:800; margin-top:6px;">Add Class (${stState.classes.length}/${MAX_CLASSES})</div>
        <div style="font-size:12px; color:var(--ink-muted); margin-top:2px;">Up to 6 classes · Any subject</div>
      </button>
    ` : '';

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Classes Managed</div>
          <div class="kpi-value">${stState.classes.length} / ${MAX_CLASSES}</div>
          <div class="kpi-sub">Maximum 6 classes per teacher</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Students</div>
          <div class="kpi-value">${totalStudents}</div>
          <div class="kpi-sub">Across all active classes</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">10M / 40M Split Science</div>
          <div class="kpi-value">${splitCount}</div>
          <div class="kpi-sub">PS / BS for Classes VIII–X</div>
        </div>
        <div class="kpi-card success">
          <div class="kpi-label">Academic Year</div>
          <div class="kpi-value" style="font-size:21px;">${esc(sch.academicYear)}</div>
          <div class="kpi-sub">${esc(sch.name)}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2>Subject Teacher Workspace — My Classes (Max 6)</h2>
            <p>Maintain the exact 8-sheet format (<strong>ENTRY, FA I, FA II, SA I, FA III, FA IV, SA II, PMR</strong>) independently for each class. <strong>PHY SCIENCE &amp; BIO SCIENCE (VIII–X)</strong> auto-set to <strong>10M FA (2.5×4) / 40M SA</strong>; all other subjects use <strong>20M FA (5×4) / 80M SA</strong>.</p>
          </div>
          <div class="toolbar-group">
            ${stState.classes.length === 0
              ? `<button type="button" class="btn btn-sm" data-st-action="load-demo">Load Demo Classes (10 Stu each)</button>`
              : ''}
            ${stState.classes.length < MAX_CLASSES
              ? `<button type="button" class="btn btn-sm btn-primary" data-st-action="new-class">+ Add Class (${stState.classes.length}/${MAX_CLASSES})</button>`
              : `<span class="badge badge-warning">Max 6 Classes Reached</span>`}
          </div>
        </div>
        <div class="card-body">
          <div class="st-classes-grid">
            ${cards}
            ${addSlotCard}
          </div>
        </div>
      </div>
    `;
  }

  function renderEntryHTML(clsObj) {
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const nextRoll = clsObj.students.reduce((m, s) => Math.max(m, Number(s.rollNo) || 0), 0) + 1;

    const rows = clsObj.students.map((stu) => {
      const makeFaCells = (fk) => {
        const arr = Array.isArray(stu[fk]) ? stu[fk] : [0, 0, 0, 0];
        return [0, 1, 2, 3].map((ti) => {
          const val = toNumOrNull(arr[ti]);
          const inv = val !== null && (val < 0 || val > sc.faToolMax);
          return `<td><input type="number" step="0.25" class="cell-input ${inv ? 'invalid' : ''}" data-st-fa="${fk}" data-st-stu="${esc(stu.id)}" data-st-tool="${ti}" value="${val !== null ? esc(val) : ''}" /></td>`;
        }).join('');
      };
      const sa1Val = toNumOrNull(stu.sa1);
      const sa2Val = toNumOrNull(stu.sa2);
      const sa1Inv = sa1Val !== null && (sa1Val < 0 || sa1Val > sc.saMax);
      const sa2Inv = sa2Val !== null && (sa2Val < 0 || sa2Val > sc.saMax);

      return `
        <tr class="${highlightStuId === stu.id ? 'row-highlight' : ''}">
          <td class="sticky-col-1">
            <input type="number" min="1" class="cell-input" style="width:46px; font-weight:800;" data-st-meta="rollNo" data-st-stu="${esc(stu.id)}" value="${esc(stu.rollNo ?? '')}" />
          </td>
          <td class="sticky-col-2" style="min-width:190px; max-width:240px;">
            <input type="text" class="cell-input wide" style="width:100%; font-weight:600;" data-st-meta="name" data-st-stu="${esc(stu.id)}" value="${esc(stu.name)}" />
          </td>
          <td>
            <select class="cell-select" data-st-meta="sex" data-st-stu="${esc(stu.id)}">
              <option value="G" ${stu.sex === 'G' ? 'selected' : ''}>G</option>
              <option value="B" ${stu.sex === 'B' ? 'selected' : ''}>B</option>
            </select>
          </td>
          ${makeFaCells('fa1')}
          ${makeFaCells('fa2')}
          <td class="co-head-sep"><input type="number" step="0.5" class="cell-input ${sa1Inv ? 'invalid' : ''}" data-st-sa="sa1" data-st-stu="${esc(stu.id)}" value="${sa1Val !== null ? esc(sa1Val) : ''}" /></td>
          ${makeFaCells('fa3')}
          ${makeFaCells('fa4')}
          <td class="co-head-sep"><input type="number" step="0.5" class="cell-input ${sa2Inv ? 'invalid' : ''}" data-st-sa="sa2" data-st-stu="${esc(stu.id)}" value="${sa2Val !== null ? esc(sa2Val) : ''}" /></td>
          <td><button type="button" class="btn btn-xs btn-danger-outline" data-st-del-stu="${esc(stu.id)}">Del</button></td>
        </tr>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>ENTRY — ${esc(sc.className)} ${esc(clsObj.section)} · ${esc(sc.subjectName)}</h2>
            <p>Enter student roster and marks for all 4 FAs and 2 SAs here. Every other sheet (FA I–IV, SA I–II, PMR) updates automatically.</p>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-sm" id="btnStSortStudents">Sort by Roll</button>
            <button type="button" class="btn btn-sm" id="btnStTrimNames">Clean Spaces</button>
            <button type="button" class="btn btn-sm btn-danger-outline" id="btnStClearStudents">Clear Roster</button>
          </div>
        </div>
        <div class="card-body">
          <div class="sheet-hint">
            <strong>MAX MARKS — ${esc(sc.subjectName)} (Class ${esc(sc.className)}):</strong>
            Each FA Tool (1–4) = <strong>${sc.faToolMax}M</strong> (FA Total = <strong>${sc.faMax}M</strong>) &nbsp;|&nbsp;
            SA I &amp; SA II = <strong>${sc.saMax}M</strong> (Term/Annual Total = <strong>${sc.totalMax}M</strong>)
            ${sc.isSecondLang ? ' · <strong>Second Language (Hindi 2L) grading scale active</strong>' : ''}
            ${sc.isSplitSci ? ' · <em>Split Science rule applied (VIII–X)</em>' : ''}
          </div>

          <div class="quick-add-bar">
            <span style="font-size:12px; font-weight:700; color:var(--primary); white-space:nowrap;">Quick Add:</span>
            <input id="stQaRoll" type="number" min="1" placeholder="Roll" value="${nextRoll}" class="qa-input" style="max-width:78px;" />
            <input id="stQaName" type="text" placeholder="Student Full Name" class="qa-input" style="flex:1; min-width:190px;" />
            <select id="stQaSex" class="qa-input" style="max-width:110px;">
              <option value="G">Girl (G)</option>
              <option value="B">Boy (B)</option>
            </select>
            <button type="button" class="btn btn-sm btn-primary" id="btnStQuickAdd">Add Student</button>
          </div>

          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th rowspan="2" class="sticky-col-1">R.NO</th>
                  <th rowspan="2" class="sticky-col-2">NAME OF THE STUDENT</th>
                  <th rowspan="2">SEX</th>
                  <th colspan="4" class="group-academic">FA I (${sc.faMax}M)</th>
                  <th colspan="4" class="group-academic">FA II (${sc.faMax}M)</th>
                  <th rowspan="2" class="group-cocurr co-head-sep">SA I<br/>(${sc.saMax}M)</th>
                  <th colspan="4" class="group-academic">FA III (${sc.faMax}M)</th>
                  <th colspan="4" class="group-academic">FA IV (${sc.faMax}M)</th>
                  <th rowspan="2" class="group-cocurr co-head-sep">SA II<br/>(${sc.saMax}M)</th>
                  <th rowspan="2">Del</th>
                </tr>
                <tr>
                  <th>1</th><th>2</th><th>3</th><th>4</th>
                  <th>1</th><th>2</th><th>3</th><th>4</th>
                  <th>1</th><th>2</th><th>3</th><th>4</th>
                  <th>1</th><th>2</th><th>3</th><th>4</th>
                </tr>
              </thead>
              <tbody>
                ${rows || `<tr><td colspan="22" style="padding:24px; color:var(--ink-muted);">No students added to Class ${esc(sc.className)} ${esc(clsObj.section)} yet. Use <strong>Quick Add</strong> above or click <strong>Upload Subject Excel</strong>.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function getActiveStFormStudent(clsObj) {
    if (!clsObj || !clsObj.students.length) return null;
    let found = clsObj.students.find((s) => s.id === currentStFormStuId);
    if (!found) {
      found = clsObj.students[0];
      currentStFormStuId = found.id;
    }
    return found;
  }

  function renderStFormHTML(clsObj) {
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const stu = getActiveStFormStudent(clsObj);
    if (!stu) {
      return `
        <div class="card"><div class="card-body" style="text-align:center; padding:30px;">
          <h3 style="margin:0 0 8px; color:var(--primary);">No Students in ${esc(sc.className)} ${esc(clsObj.section)}</h3>
          <p style="margin:0 0 14px; color:var(--ink-muted); font-size:13px;">Add students in <strong>ENTRY</strong> first to enter marks in form view.</p>
          <button type="button" class="btn btn-primary btn-sm" data-st-open-class="${esc(clsObj.id)}" data-st-target="entry">Go to ENTRY</button>
        </div></div>
      `;
    }

    const idx = clsObj.students.findIndex((s) => s.id === stu.id);
    const res = computeStStudent(stu, sc);
    const inputMode = global.getFormInputMode ? global.getFormInputMode() : 'dropdown';
    const useDD = inputMode === 'dropdown';
    const optHtml = global.CCE.buildMarkSelectOptions;

    const faCards = FA_KEYS.map((fk) => {
      const f = res.fa[fk];
      return `
        <div class="mf-card">
          <div class="mf-card-hdr">
            <h3>${FA_LABELS[fk]} — ${esc(sc.subjectName)}</h3>
            <span class="mf-hdr-meta" id="stmf_fatot_${fk}">Total: ${fmtMark(f.total)} / ${sc.faMax} · ${esc(f.grade)}</span>
          </div>
          <div class="mf-card-body">
            <table class="mf-table">
              <thead><tr>${TOOL_LABELS.map((t) => `<th>${t.short}<br/>(/${sc.faToolMax})</th>`).join('')}<th>Tot</th><th>Gr</th></tr></thead>
              <tbody>
                <tr>
                  ${[0, 1, 2, 3].map((ti) => {
                    const rawVal = stu[fk] ? stu[fk][ti] : null;
                    const isAb = global.CCE.isAbsentVal(rawVal);
                    const val = isAb ? null : toNumOrNull(rawVal);
                    const inv = !isAb && val !== null && (val < 0 || val > sc.faToolMax);
                    if (useDD) {
                      return `<td><select class="mf-mark-select ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-stmf-fa="${fk}" data-stmf-tool="${ti}">${optHtml(sc.faToolMax, 0.25, rawVal, false)}</select></td>`;
                    }
                    return `<td><input type="text" inputmode="decimal" class="mf-num-input ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-stmf-fa="${fk}" data-stmf-tool="${ti}" value="${isAb ? 'A' : (val !== null ? esc(val) : '')}" /></td>`;
                  }).join('')}
                  <td style="font-weight:800; color:var(--primary);" id="stmf_fasum_${fk}">${fmtMark(f.total)}</td>
                  <td id="stmf_fagr_${fk}">${gradeSpan(f.grade)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    const saCard = (sk) => {
      const isSa1 = sk === 'sa1';
      const s = res[sk];
      const rawVal = stu[sk];
      const isAb = global.CCE.isAbsentVal(rawVal);
      const val = isAb ? null : toNumOrNull(rawVal);
      const inv = !isAb && val !== null && (val < 0 || val > sc.saMax);
      const saCtrl = useDD
        ? `<select class="mf-mark-select ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" style="width:94px;" data-stmf-sa="${sk}">${optHtml(sc.saMax, 1, rawVal, false)}</select>`
        : `<input type="text" inputmode="decimal" class="mf-num-input ${inv ? 'invalid' : ''} ${isAb ? 'absent-mark' : ''}" data-stmf-sa="${sk}" value="${isAb ? 'A' : (val !== null ? esc(val) : '')}" />`;
      return `
        <div class="mf-card">
          <div class="mf-card-hdr is-sa">
            <h3>${isSa1 ? 'SA I (Term I)' : 'SA II (Annual)'}</h3>
            <span class="mf-hdr-meta" id="stmf_sahdr_${sk}">${fmtMark(s.total)} / ${sc.totalMax} (${s.pct.toFixed(1)}% · ${esc(s.totalGrade)})</span>
          </div>
          <div class="mf-card-body">
            <table class="mf-table">
              <thead><tr><th>${isSa1 ? 'FA 1+2 Avg' : '4 FA Avg'} (/${sc.faMax})</th><th>${isSa1 ? 'SA I' : 'SA II'} (/${sc.saMax})</th><th>Total (/${sc.totalMax})</th><th>%</th><th>Gr</th></tr></thead>
              <tbody>
                <tr>
                  <td style="font-weight:700; color:var(--ink-muted);" id="stmf_saavg_${sk}">${fmtMark(s.faAvg)}</td>
                  <td>${saCtrl}</td>
                  <td style="font-weight:800; color:var(--primary);" id="stmf_satot_${sk}">${fmtMark(s.total)}</td>
                  <td style="font-weight:700;" id="stmf_sapct_${sk}">${s.pct.toFixed(1)}%</td>
                  <td id="stmf_sagr_${sk}">${gradeSpan(s.totalGrade)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
    };

    return `
      <div class="report-toolbar">
        <div class="toolbar-group">
          <button type="button" class="btn btn-sm" id="btnStFormPrev" ${idx <= 0 ? 'disabled' : ''}>← Prev</button>
          <select class="student-select" id="stFormStuSelect">
            ${clsObj.students.map((x) => `<option value="${esc(x.id)}" ${x.id === stu.id ? 'selected' : ''}>Roll ${esc(x.rollNo ?? '?')} — ${esc(x.name)} (${esc(x.sex)})</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm" id="btnStFormNext" ${idx >= clsObj.students.length - 1 ? 'disabled' : ''}>Next →</button>
        </div>
        <div class="toolbar-group">
          <span class="badge ${sc.isSplitSci ? 'badge-warning' : 'badge-info'}">${esc(sc.className)} ${esc(clsObj.section)} · ${esc(sc.subjectName)} · ${sc.faMax}M/${sc.saMax}M${sc.isSecondLang ? ' · 2L' : ''}</span>
          <div class="mf-mode-toggle" id="stFormInputModeToggle">
            <button type="button" class="mf-mode-btn ${useDD ? 'active' : ''}" data-st-input-mode="dropdown">Dropdown</button>
            <button type="button" class="mf-mode-btn ${!useDD ? 'active' : ''}" data-st-input-mode="keyboard">Keyboard</button>
          </div>
        </div>
      </div>

      <div id="stMarkFormBox">
        <div class="mf-student-banner" style="grid-template-columns: 88px 1.4fr 120px auto;">
          <div class="mf-field"><label>Roll No</label><input type="number" min="1" data-stmf-meta="rollNo" value="${esc(stu.rollNo ?? '')}" /></div>
          <div class="mf-field"><label>Student Name</label><input type="text" data-stmf-meta="name" value="${esc(stu.name)}" /></div>
          <div class="mf-field">
            <label>Gender</label>
            <select data-stmf-meta="sex">
              <option value="G" ${stu.sex === 'G' ? 'selected' : ''}>Girl (G)</option>
              <option value="B" ${stu.sex === 'B' ? 'selected' : ''}>Boy (B)</option>
            </select>
          </div>
          <div class="mf-live-summary">
            <div class="mf-sum-lbl">Annual (${esc(sc.short)})</div>
            <div class="mf-sum-val" id="stmfAnnualSummary">${fmtMark(res.sa2.total)}/${sc.totalMax} · ${res.sa2.pct.toFixed(1)}% · ${esc(res.sa2.totalGrade)}</div>
          </div>
        </div>

        <div class="mf-grid">
          ${faCards}
          ${saCard('sa1')}
          ${saCard('sa2')}
        </div>

        <div class="mf-footer-bar">
          <button type="button" class="btn btn-sm" id="btnStFormPrevF" ${idx <= 0 ? 'disabled' : ''}>← Prev Student</button>
          <div class="mf-kbd-hint">
            Student <strong>${idx + 1}</strong> of <strong>${clsObj.students.length}</strong> &nbsp;·&nbsp;
            Press <kbd>Tab</kbd> or <kbd>Enter</kbd> to move to next mark field &nbsp;·&nbsp; Syncs to FA I–IV, SA I–II &amp; PMR
          </div>
          <button type="button" class="btn btn-sm btn-accent" id="btnStFormNextF" ${idx >= clsObj.students.length - 1 ? 'disabled' : ''}>Save &amp; Next Student →</button>
        </div>
      </div>
    `;
  }

  function refreshStFormTotals(clsObj, stu) {
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const res = computeStStudent(stu, sc);
    FA_KEYS.forEach((fk) => {
      const f = res.fa[fk];
      const h = document.getElementById(`stmf_fatot_${fk}`);
      if (h) h.textContent = `Total: ${fmtMark(f.total)} / ${sc.faMax} · ${f.grade}`;
      const sm = document.getElementById(`stmf_fasum_${fk}`);
      if (sm) sm.textContent = fmtMark(f.total);
      const gr = document.getElementById(`stmf_fagr_${fk}`);
      if (gr) gr.innerHTML = gradeSpan(f.grade);
    });
    ['sa1', 'sa2'].forEach((sk) => {
      const s = res[sk];
      const h = document.getElementById(`stmf_sahdr_${sk}`);
      if (h) h.textContent = `${fmtMark(s.total)} / ${sc.totalMax} (${s.pct.toFixed(1)}% · ${s.totalGrade})`;
      const av = document.getElementById(`stmf_saavg_${sk}`);
      if (av) av.textContent = fmtMark(s.faAvg);
      const tt = document.getElementById(`stmf_satot_${sk}`);
      if (tt) tt.textContent = fmtMark(s.total);
      const pc = document.getElementById(`stmf_sapct_${sk}`);
      if (pc) pc.textContent = `${s.pct.toFixed(1)}%`;
      const gr = document.getElementById(`stmf_sagr_${sk}`);
      if (gr) gr.innerHTML = gradeSpan(s.totalGrade);
    });
    const ann = document.getElementById('stmfAnnualSummary');
    if (ann) ann.textContent = `${fmtMark(res.sa2.total)}/${sc.totalMax} · ${res.sa2.pct.toFixed(1)}% · ${res.sa2.totalGrade}`;
  }

  function buildFaSheetHTML(clsObj, faKey) {
    const sch = getSharedSchool();
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const faNum = faKey.replace('fa', '');
    const gradeStats = makeEmptyGradeStats();

    const bodyRows = clsObj.students.length === 0
      ? `<tr><td colspan="14" style="padding:24px; color:var(--ink-muted); cursor:default; background:#faf9f6;">No students in this class yet. Add students in <strong>ENTRY</strong>.</td></tr>`
      : clsObj.students.map((stu) => {
          const r = computeStStudent(stu, sc).fa[faKey];
          bumpGradeStat(gradeStats, r.grade, stu.sex);
          return `
            <tr style="cursor:default;">
              <td style="font-weight:700;">${esc(stu.rollNo ?? '—')}</td>
              <td class="com-name-cell">${esc(stu.name)}</td>
              <td style="font-weight:700;">${esc(stu.sex || '—')}</td>
              ${r.tools.map((v) => `<td>${fmtMark(v)}</td>`).join('')}
              <td class="com-tot-cell">${fmtMark(r.total)}</td>
              ${r.toolGrades.map((g) => `<td>${gradeSpan(g)}</td>`).join('')}
              <td>${gradeSpan(r.grade)}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="com-sheet-wrap">
        <div class="com-paper">
          <div class="com-layout">
            <div>
              <table class="com-table">
                <thead>
                  <tr><th colspan="14" class="com-school-banner">${esc(sch.name)}</th></tr>
                  <tr><th colspan="14" class="com-sub-banner">${esc(sch.location)}</th></tr>
                  <tr><th colspan="14" class="com-exam-banner">FORMATIVE ASSESSMENT ${faNum} — ${esc(sch.academicYear)}</th></tr>
                  <tr>
                    <th colspan="6" class="com-sub-banner" style="text-align:left;">SUBJECT: ${esc(sc.subjectName)}${sc.isSecondLang ? ' (2L)' : ''}</th>
                    <th colspan="8" class="com-sub-banner" style="text-align:right;">CLASS: ${esc(sc.className)} ${esc(clsObj.section)} · ${esc(sch.academicYear)}</th>
                  </tr>
                  <tr>
                    <th class="com-col-hdr" style="width:36px;">R.NO</th>
                    <th class="com-col-hdr" style="min-width:155px;">STUDENT NAME</th>
                    <th class="com-col-hdr" style="width:36px;">GEN</th>
                    ${TOOL_LABELS.map((t) => `<th class="com-col-hdr">${t.short}<br/>${sc.faToolMax}M</th>`).join('')}
                    <th class="com-col-hdr">TOTAL<br/>${sc.faMax}M</th>
                    ${TOOL_LABELS.map((t) => `<th class="com-col-hdr is-grade">${t.short}<br/>GR</th>`).join('')}
                    <th class="com-col-hdr is-grade">TOTAL<br/>GRADE</th>
                  </tr>
                </thead>
                <tbody>${bodyRows}</tbody>
              </table>
            </div>
            ${buildGradingAsideHTML(gradeStats, clsObj.teacherName)}
          </div>
        </div>
      </div>
    `;
  }

  function buildSaSheetHTML(clsObj, saKey) {
    const sch = getSharedSchool();
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const isSa1 = saKey === 'sa1';
    const saNum = isSa1 ? '1' : '2';
    const faAvgLabel = isSa1 ? 'FA 1+2 AVG' : '4 FA AVG';
    const gradeStats = makeEmptyGradeStats();

    const bodyRows = clsObj.students.length === 0
      ? `<tr><td colspan="10" style="padding:24px; color:var(--ink-muted); cursor:default; background:#faf9f6;">No students in this class yet. Add students in <strong>ENTRY</strong>.</td></tr>`
      : clsObj.students.map((stu) => {
          const r = computeStStudent(stu, sc)[saKey];
          bumpGradeStat(gradeStats, r.totalGrade, stu.sex);
          return `
            <tr style="cursor:default;">
              <td style="font-weight:700;">${esc(stu.rollNo ?? '—')}</td>
              <td class="com-name-cell">${esc(stu.name)}</td>
              <td style="font-weight:700;">${esc(stu.sex || '—')}</td>
              <td>${fmtMark(r.faAvg)}</td>
              <td>${fmtMark(r.saMark)}</td>
              <td class="com-tot-cell">${fmtMark(r.total)}</td>
              <td class="com-per-cell">${r.pct.toFixed(1)}%</td>
              <td>${gradeSpan(r.faGrade)}</td>
              <td>${gradeSpan(r.saGrade)}</td>
              <td>${gradeSpan(r.totalGrade)}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="com-sheet-wrap">
        <div class="com-paper">
          <div class="com-layout">
            <div>
              <table class="com-table">
                <thead>
                  <tr><th colspan="10" class="com-school-banner">${esc(sch.name)}</th></tr>
                  <tr><th colspan="10" class="com-sub-banner">${esc(sch.location)}</th></tr>
                  <tr><th colspan="10" class="com-exam-banner">SUMMATIVE ASSESSMENT ${saNum} — ${esc(sch.academicYear)}</th></tr>
                  <tr>
                    <th colspan="5" class="com-sub-banner" style="text-align:left;">SUBJECT: ${esc(sc.subjectName)}${sc.isSecondLang ? ' (2L)' : ''}</th>
                    <th colspan="5" class="com-sub-banner" style="text-align:right;">CLASS: ${esc(sc.className)} ${esc(clsObj.section)} · ${esc(sch.academicYear)}</th>
                  </tr>
                  <tr>
                    <th class="com-col-hdr" style="width:38px;">R.NO</th>
                    <th class="com-col-hdr" style="min-width:170px;">STUDENT NAME</th>
                    <th class="com-col-hdr" style="width:42px;">GEN</th>
                    <th class="com-col-hdr">${faAvgLabel}<br/>${sc.faMax}M</th>
                    <th class="com-col-hdr">SA ${saNum}<br/>${sc.saMax}M</th>
                    <th class="com-col-hdr">TOTAL<br/>${sc.totalMax}M</th>
                    <th class="com-col-hdr is-per">PER %</th>
                    <th class="com-col-hdr is-grade">FA<br/>GRADE</th>
                    <th class="com-col-hdr is-grade">SA<br/>GRADE</th>
                    <th class="com-col-hdr is-grade">TOTAL<br/>GRADE</th>
                  </tr>
                </thead>
                <tbody>${bodyRows}</tbody>
              </table>
            </div>
            ${buildGradingAsideHTML(gradeStats, clsObj.teacherName)}
          </div>
        </div>
      </div>
    `;
  }

  function buildPmrSheetHTML(clsObj) {
    const sch = getSharedSchool();
    const sc = getScheme(clsObj.className, clsObj.subjectId);

    const bodyRows = clsObj.students.length === 0
      ? `<tr><td colspan="35" style="padding:24px; color:var(--ink-muted); cursor:default; background:#faf9f6;">No students in this class yet. Add students in <strong>ENTRY</strong>.</td></tr>`
      : clsObj.students.map((stu) => {
          const r = computeStStudent(stu, sc);
          const faBlock = (fk) => {
            const f = r.fa[fk];
            return `${f.tools.map((v, i) => `<td class="${i === 0 ? 'pmr-sep' : ''}">${fmtMark(v)}</td>`).join('')}
              <td class="com-tot-cell">${fmtMark(f.total)}</td>
              <td>${gradeSpan(f.grade)}</td>`;
          };
          const saBlock = (sk) => {
            const s = r[sk];
            return `<td class="pmr-sep">${fmtMark(s.faAvg)}</td>
              <td>${fmtMark(s.saMark)}</td>
              <td class="com-tot-cell">${fmtMark(s.total)}</td>
              <td>${gradeSpan(s.totalGrade)}</td>`;
          };
          return `
            <tr style="cursor:default;">
              <td style="font-weight:700;">${esc(stu.rollNo ?? '—')}</td>
              <td class="com-name-cell" style="max-width:130px;">${esc(stu.name)}</td>
              <td style="font-weight:700;">${esc(stu.sex || '—')}</td>
              ${faBlock('fa1')}
              ${faBlock('fa2')}
              ${saBlock('sa1')}
              ${faBlock('fa3')}
              ${faBlock('fa4')}
              ${saBlock('sa2')}
            </tr>
          `;
        }).join('');

    const faSubHdrs = () => `<th class="pmr-sep">1</th><th>2</th><th>3</th><th>4</th><th>TOT</th><th>GR</th>`;
    const saSubHdrs = (saLbl) => `<th class="pmr-sep">AVG</th><th>${saLbl}</th><th>TOT</th><th>GR</th>`;

    return `
      <div class="com-sheet-wrap">
        <div class="com-paper st-pmr-paper">
          <table class="com-table st-pmr-table">
            <thead>
              <tr><th colspan="35" class="com-school-banner">${esc(sch.name)}${sch.location ? ' — ' + esc(sch.location) : ''}</th></tr>
              <tr>
                <th colspan="3" class="com-sub-banner">${esc(sc.className)} ${esc(clsObj.section)} · ${esc(sc.short)}${sc.isSecondLang ? ' (2L)' : ''} · ${esc(sch.academicYear)}</th>
                <th colspan="6" class="pmr-grp-fa pmr-sep">FORMATIVE ASSESSMENT 1 (${sc.faMax}M)</th>
                <th colspan="6" class="pmr-grp-fa pmr-sep">FORMATIVE ASSESSMENT 2 (${sc.faMax}M)</th>
                <th colspan="4" class="pmr-grp-sa pmr-sep">SA I (${sc.totalMax}M)</th>
                <th colspan="6" class="pmr-grp-fa pmr-sep">FORMATIVE ASSESSMENT 3 (${sc.faMax}M)</th>
                <th colspan="6" class="pmr-grp-fa pmr-sep">FORMATIVE ASSESSMENT 4 (${sc.faMax}M)</th>
                <th colspan="4" class="pmr-grp-sa pmr-sep">SA II (${sc.totalMax}M)</th>
              </tr>
              <tr>
                <th class="com-col-hdr">R.NO</th>
                <th class="com-col-hdr">STUDENT NAME</th>
                <th class="com-col-hdr">G</th>
                ${faSubHdrs()}
                ${faSubHdrs()}
                ${saSubHdrs(sc.saMax + 'M')}
                ${faSubHdrs()}
                ${faSubHdrs()}
                ${saSubHdrs(sc.saMax + 'M')}
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>
          <div style="display:flex; justify-content:space-between; margin-top:18px; padding:0 12px; font-size:10px; font-weight:800; color:var(--primary);">
            <span>SUBJECT TEACHER${clsObj.teacherName ? ' (' + esc(clsObj.teacherName) + ')' : ''}</span>
            <span>CLASS TEACHER</span>
            <span>HEAD MASTER</span>
          </div>
        </div>
      </div>
    `;
  }

  // ---------- Styled Excel Export & Blank Template (All 8 Sheets via StyledXLSX!) ----------
  function stCell(v, s) { return { v, s: s || 'cell' }; }

  function buildStGradingSideRows(gradeStats, teacherName) {
    const side = [];
    let tb = 0, tg = 0, tt = 0;
    GRADE_ORDER.forEach((g) => {
      const gs = gradeStats[g];
      tb += gs.b; tg += gs.g; tt += gs.t;
      side.push({ cells: [stCell(g, g === 'E' ? 'bandE' : 'hdr'), stCell('', g === 'E' ? 'bandE' : 'hdr'), stCell('', g === 'E' ? 'bandE' : 'hdr')], merge: true });
      side.push({ cells: [stCell('B', 'bgtHdr'), stCell('G', 'bgtHdr'), stCell('T', 'bgtHdr')] });
      side.push({ cells: [stCell(gs.b, 'cell'), stCell(gs.g, 'cell'), stCell(gs.t, 'bold')] });
    });
    side.push({ cells: [stCell('TOTAL', 'bandTot'), stCell('', 'bandTot'), stCell('', 'bandTot')], merge: true });
    side.push({ cells: [stCell('B', 'bgtHdr'), stCell('G', 'bgtHdr'), stCell('T', 'bgtHdr')] });
    side.push({ cells: [stCell(tb, 'tot'), stCell(tg, 'tot'), stCell(tt, 'tot')] });
    side.push({ cells: [null, null, null] });
    side.push({ cells: [stCell((teacherName ? teacherName + '\n' : '') + 'SUBJECT TEACHER', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')], merge2: true });
    side.push({ cells: [stCell('', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')] });
    side.push({ cells: [stCell('CLASS TEACHER', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')], merge2: true });
    side.push({ cells: [stCell('', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')] });
    side.push({ cells: [stCell('HEAD MASTER', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')], merge2: true });
    side.push({ cells: [stCell('', 'signBox'), stCell('', 'signBox'), stCell('', 'signBox')] });
    return side;
  }

  function buildClassStyledSheets(clsObj, includeBlankRows) {
    const { gradeStyleKey, colLetters } = global.StyledXLSX;
    const sch = getSharedSchool();
    const sc = getScheme(clsObj.className, clsObj.subjectId);
    const list = includeBlankRows ? [] : clsObj.students;
    const sheets = [];

    // 1. ENTRY (21 columns: RNO, NAME, SEX, FA1(4), FA2(4), SA1, FA3(4), FA4(4), SA2)
    const eCols = 21;
    const eLast = colLetters(eCols - 1);
    const eR1 = [stCell(`${sch.name} — SUBJECT ENTRY SHEET`, 'banner')];
    for (let i = 1; i < eCols; i++) eR1.push(stCell('', 'banner'));
    const eR2 = [];
    for (let i = 0; i < 10; i++) eR2.push(stCell(i === 0 ? `SUBJECT: ${sc.subjectName}${sc.isSecondLang ? ' (2L)' : ''}` : '', 'subBannerL'));
    for (let i = 10; i < eCols; i++) eR2.push(stCell(i === 10 ? `CLASS: ${sc.className} ${clsObj.section}  |  ${sch.academicYear}` : '', 'subBannerR'));
    const eR3 = [
      stCell('S NO', 'hdr'), stCell('NAME OF THE STUDENT', 'hdr'), stCell('SEX', 'hdr'),
      stCell(`FA I (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`FA II (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`SA I\n${sc.saMax}M`, 'hdrGrade'),
      stCell(`FA III (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`FA IV (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`SA II\n${sc.saMax}M`, 'hdrGrade')
    ];
    const eR4 = [
      stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell('1', 'hdr'), stCell('2', 'hdr'), stCell('3', 'hdr'), stCell('4', 'hdr'),
      stCell('1', 'hdr'), stCell('2', 'hdr'), stCell('3', 'hdr'), stCell('4', 'hdr'),
      stCell('', 'hdrGrade'),
      stCell('1', 'hdr'), stCell('2', 'hdr'), stCell('3', 'hdr'), stCell('4', 'hdr'),
      stCell('1', 'hdr'), stCell('2', 'hdr'), stCell('3', 'hdr'), stCell('4', 'hdr'),
      stCell('', 'hdrGrade')
    ];
    const eR5 = [
      stCell('MAX', 'maxHint'), stCell('FIRST ENTER MAX MARKS', 'maxHintL'), stCell('—', 'maxHint'),
      stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'),
      stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'),
      stCell(sc.saMax, 'maxHint'),
      stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'),
      stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'), stCell(sc.faToolMax, 'maxHint'),
      stCell(sc.saMax, 'maxHint')
    ];
    const eRows = [eR1, eR2, eR3, eR4, eR5];
    const blankRowCount = includeBlankRows ? 40 : 0;
    list.forEach((stu, i) => {
      const alt = i % 2 === 1;
      eRows.push([
        stCell(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        stCell(stu.name, alt ? 'nameAlt' : 'name'),
        stCell(stu.sex, alt ? 'cellAlt' : 'cell'),
        ...stu.fa1.map((v) => stCell(Number(v) || 0, alt ? 'cellAlt' : 'cell')),
        ...stu.fa2.map((v) => stCell(Number(v) || 0, alt ? 'cellAlt' : 'cell')),
        stCell(Number(stu.sa1) || 0, 'tot'),
        ...stu.fa3.map((v) => stCell(Number(v) || 0, alt ? 'cellAlt' : 'cell')),
        ...stu.fa4.map((v) => stCell(Number(v) || 0, alt ? 'cellAlt' : 'cell')),
        stCell(Number(stu.sa2) || 0, 'tot')
      ]);
    });
    for (let i = 0; i < blankRowCount; i++) {
      const alt = i % 2 === 1;
      const row = [stCell(i + 1, alt ? 'boldAlt' : 'bold'), stCell('', alt ? 'nameAlt' : 'name'), stCell('', alt ? 'cellAlt' : 'cell')];
      for (let c = 3; c < eCols; c++) row.push(stCell('', (c === 11 || c === 20) ? 'tot' : (alt ? 'cellAlt' : 'cell')));
      eRows.push(row);
    }
    sheets.push({
      name: 'ENTRY',
      rows: eRows,
      merges: [`A1:${eLast}1`, 'A2:J2', `K2:${eLast}2`, 'A3:A4', 'B3:B4', 'C3:C4', 'D3:G3', 'H3:K3', 'L3:L4', 'M3:P3', 'Q3:T3', 'U3:U4'],
      colWidths: [6, 24, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 7, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5, 7],
      rowHeights: { 1: 28, 2: 20, 3: 20, 4: 18, 5: 18 },
      freeze: { rows: 5, cols: 3 },
      orientation: 'portrait'
    });

    // 2–5. FA I..IV (13 main cols + gap + 3 GRADING cols)
    FA_KEYS.forEach((fk) => {
      const faNum = fk.replace('fa', '');
      const mainCols = 13;
      const gStart = mainCols + 1;
      const mainEndL = colLetters(mainCols - 1);
      const gStartL = colLetters(gStart);
      const gEndL = colLetters(gStart + 2);
      const gs = makeEmptyGradeStats();

      const makeRow = (txt, sk, title) => {
        const r = [];
        for (let i = 0; i < mainCols; i++) r.push(stCell(i === 0 ? txt : '', sk));
        r.push(null, stCell(title ? 'GRADING' : '', 'banner'), stCell('', 'banner'), stCell('', 'banner'));
        return r;
      };
      const r1 = makeRow(sch.name, 'banner', true);
      const r2 = makeRow(sch.location, 'subBannerC', false);
      const r3 = makeRow(`FORMATIVE ASSESSMENT ${faNum} — ${sch.academicYear}`, 'examBanner', false);
      const r4 = [];
      for (let i = 0; i < 6; i++) r4.push(stCell(i === 0 ? `SUBJECT: ${sc.subjectName}${sc.isSecondLang ? ' (2L)' : ''}` : '', 'subBannerL'));
      for (let i = 6; i < mainCols; i++) r4.push(stCell(i === 6 ? `CLASS: ${sc.className} ${clsObj.section} · ${sch.academicYear}` : '', 'subBannerR'));
      r4.push(null, stCell('', 'banner'), stCell('', 'banner'), stCell('', 'banner'));
      const r5 = [
        stCell('R.NO', 'hdr'), stCell('STUDENT NAME', 'hdr'), stCell('GEN', 'hdr'),
        ...TOOL_LABELS.map((t) => stCell(`${t.short}\n${sc.faToolMax}M`, 'hdr')),
        stCell(`TOTAL\n${sc.faMax}M`, 'hdrTotal'),
        ...TOOL_LABELS.map((t) => stCell(`${t.short}\nGR`, 'hdrGrade')),
        stCell('TOTAL\nGRADE', 'hdrGrade'),
        null, stCell('', 'banner'), stCell('', 'banner'), stCell('', 'banner')
      ];
      const merges = [`A1:${mainEndL}1`, `A2:${mainEndL}2`, `A3:${mainEndL}3`, 'A4:F4', `G4:${mainEndL}4`, `${gStartL}1:${gEndL}5`];

      const dataRows = list.map((stu, i) => {
        const alt = i % 2 === 1;
        const f = computeStStudent(stu, sc).fa[fk];
        bumpGradeStat(gs, f.grade, stu.sex);
        return [
          stCell(stu.rollNo, alt ? 'boldAlt' : 'bold'),
          stCell(stu.name, alt ? 'nameAlt' : 'name'),
          stCell(stu.sex, alt ? 'cellAlt' : 'cell'),
          ...f.tools.map((v) => stCell(v, alt ? 'cellAlt' : 'cell')),
          stCell(f.total, 'tot'),
          ...f.toolGrades.map((g) => stCell(g, gradeStyleKey(g))),
          stCell(f.grade, gradeStyleKey(f.grade))
        ];
      });
      const side = buildStGradingSideRows(gs, clsObj.teacherName);
      const rows = [r1, r2, r3, r4, r5];
      const maxR = Math.max(dataRows.length, side.length);
      for (let i = 0; i < maxR; i++) {
        const base = dataRows[i] ? dataRows[i].slice() : Array(mainCols).fill(null);
        base.push(null);
        if (side[i]) {
          const er = 6 + i;
          if (side[i].merge) merges.push(`${gStartL}${er}:${gEndL}${er}`);
          if (side[i].merge2) merges.push(`${gStartL}${er}:${gEndL}${er + 1}`);
          base.push(...side[i].cells);
        }
        rows.push(base);
      }

      sheets.push({
        name: FA_LABELS[fk],
        rows,
        merges,
        colWidths: [6, 23, 5.5, 6.5, 6.5, 6.5, 6.5, 8, 5.8, 5.8, 5.8, 5.8, 7.5, 1.8, 5.5, 5.5, 5.5],
        rowHeights: { 1: 26, 2: 18, 3: 20, 4: 18, 5: 28 },
        freeze: { rows: 5, cols: 2 },
        orientation: 'portrait'
      });
    });

    // 6–7. SA I, SA II (10 main cols + gap + 3 GRADING cols)
    ['sa1', 'sa2'].forEach((sk) => {
      const saNum = sk === 'sa1' ? '1' : '2';
      const mainCols = 10;
      const gStart = mainCols + 1;
      const mainEndL = colLetters(mainCols - 1);
      const gStartL = colLetters(gStart);
      const gEndL = colLetters(gStart + 2);
      const gs = makeEmptyGradeStats();

      const makeRow = (txt, skKey, title) => {
        const r = [];
        for (let i = 0; i < mainCols; i++) r.push(stCell(i === 0 ? txt : '', skKey));
        r.push(null, stCell(title ? 'GRADING' : '', 'banner'), stCell('', 'banner'), stCell('', 'banner'));
        return r;
      };
      const r1 = makeRow(sch.name, 'banner', true);
      const r2 = makeRow(sch.location, 'subBannerC', false);
      const r3 = makeRow(`SUMMATIVE ASSESSMENT ${saNum} — ${sch.academicYear}`, 'examBanner', false);
      const r4 = [];
      for (let i = 0; i < 5; i++) r4.push(stCell(i === 0 ? `SUBJECT: ${sc.subjectName}${sc.isSecondLang ? ' (2L)' : ''}` : '', 'subBannerL'));
      for (let i = 5; i < mainCols; i++) r4.push(stCell(i === 5 ? `CLASS: ${sc.className} ${clsObj.section} · ${sch.academicYear}` : '', 'subBannerR'));
      r4.push(null, stCell('', 'banner'), stCell('', 'banner'), stCell('', 'banner'));
      const r5 = [
        stCell('R.NO', 'hdr'), stCell('STUDENT NAME', 'hdr'), stCell('GEN', 'hdr'),
        stCell(`${sk === 'sa1' ? 'FA 1+2 AVG' : '4 FA AVG'}\n${sc.faMax}M`, 'hdr'),
        stCell(`SA ${saNum}\n${sc.saMax}M`, 'hdr'),
        stCell(`TOTAL\n${sc.totalMax}M`, 'hdrTotal'),
        stCell('PER %', 'hdrPer'),
        stCell('FA\nGRADE', 'hdrGrade'),
        stCell('SA\nGRADE', 'hdrGrade'),
        stCell('TOTAL\nGRADE', 'hdrGrade'),
        null, stCell('', 'banner'), stCell('', 'banner'), stCell('', 'banner')
      ];
      const merges = [`A1:${mainEndL}1`, `A2:${mainEndL}2`, `A3:${mainEndL}3`, 'A4:E4', `F4:${mainEndL}4`, `${gStartL}1:${gEndL}5`];

      const dataRows = list.map((stu, i) => {
        const alt = i % 2 === 1;
        const s = computeStStudent(stu, sc)[sk];
        bumpGradeStat(gs, s.totalGrade, stu.sex);
        return [
          stCell(stu.rollNo, alt ? 'boldAlt' : 'bold'),
          stCell(stu.name, alt ? 'nameAlt' : 'name'),
          stCell(stu.sex, alt ? 'cellAlt' : 'cell'),
          stCell(s.faAvg, alt ? 'cellAlt' : 'cell'),
          stCell(s.saMark, alt ? 'cellAlt' : 'cell'),
          stCell(s.total, 'tot'),
          stCell(Math.round(s.pct * 10) / 10, 'per'),
          stCell(s.faGrade, gradeStyleKey(s.faGrade)),
          stCell(s.saGrade, gradeStyleKey(s.saGrade)),
          stCell(s.totalGrade, gradeStyleKey(s.totalGrade))
        ];
      });
      const side = buildStGradingSideRows(gs, clsObj.teacherName);
      const rows = [r1, r2, r3, r4, r5];
      const maxR = Math.max(dataRows.length, side.length);
      for (let i = 0; i < maxR; i++) {
        const base = dataRows[i] ? dataRows[i].slice() : Array(mainCols).fill(null);
        base.push(null);
        if (side[i]) {
          const er = 6 + i;
          if (side[i].merge) merges.push(`${gStartL}${er}:${gEndL}${er}`);
          if (side[i].merge2) merges.push(`${gStartL}${er}:${gEndL}${er + 1}`);
          base.push(...side[i].cells);
        }
        rows.push(base);
      }

      sheets.push({
        name: `SA ${sk === 'sa1' ? 'I' : 'II'}`,
        rows,
        merges,
        colWidths: [6, 25, 6, 10, 9, 9.5, 8.5, 8, 8, 8.5, 1.8, 5.5, 5.5, 5.5],
        rowHeights: { 1: 26, 2: 18, 3: 20, 4: 18, 5: 28 },
        freeze: { rows: 5, cols: 2 },
        orientation: 'portrait'
      });
    });

    // 8. PMR (35 cols — A4 Landscape!)
    const pCols = 35;
    const pLast = colLetters(pCols - 1);
    const pR1 = [stCell(`${sch.name}${sch.location ? ' — ' + sch.location : ''}  |  PERFORMANCE MONITORING REGISTER (PMR)`, 'banner')];
    for (let i = 1; i < pCols; i++) pR1.push(stCell('', 'banner'));
    const pR2 = [
      stCell(`${sc.className} ${clsObj.section} · ${sc.short}${sc.isSecondLang ? ' (2L)' : ''} · ${sch.academicYear}`, 'subBannerC'), stCell('', 'subBannerC'), stCell('', 'subBannerC'),
      stCell(`FA 1 (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`FA 2 (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`SA I (${sc.totalMax}M)`, 'hdrGrade'), stCell('', 'hdrGrade'), stCell('', 'hdrGrade'), stCell('', 'hdrGrade'),
      stCell(`FA 3 (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`FA 4 (${sc.faMax}M)`, 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'), stCell('', 'hdr'),
      stCell(`SA II (${sc.totalMax}M)`, 'hdrGrade'), stCell('', 'hdrGrade'), stCell('', 'hdrGrade'), stCell('', 'hdrGrade')
    ];
    const faSH = () => [stCell('1', 'hdr'), stCell('2', 'hdr'), stCell('3', 'hdr'), stCell('4', 'hdr'), stCell('TOT', 'hdrPer'), stCell('GR', 'hdrGrade')];
    const saSH = () => [stCell('AVG', 'hdr'), stCell(`${sc.saMax}M`, 'hdr'), stCell('TOT', 'hdrTotal'), stCell('GR', 'hdrGrade')];
    const pR3 = [stCell('R.NO', 'hdr'), stCell('STUDENT NAME', 'hdr'), stCell('G', 'hdr'), ...faSH(), ...faSH(), ...saSH(), ...faSH(), ...faSH(), ...saSH()];

    const pRows = [pR1, pR2, pR3];
    list.forEach((stu, i) => {
      const alt = i % 2 === 1;
      const r = computeStStudent(stu, sc);
      const fb = (fk) => [...r.fa[fk].tools.map((v) => stCell(v, alt ? 'cellAlt' : 'cell')), stCell(r.fa[fk].total, 'tot'), stCell(r.fa[fk].grade, gradeStyleKey(r.fa[fk].grade))];
      const sb = (sk) => [stCell(r[sk].faAvg, alt ? 'cellAlt' : 'cell'), stCell(r[sk].saMark, alt ? 'cellAlt' : 'cell'), stCell(r[sk].total, 'tot'), stCell(r[sk].totalGrade, gradeStyleKey(r[sk].totalGrade))];
      pRows.push([
        stCell(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        stCell(stu.name, alt ? 'nameAlt' : 'name'),
        stCell(stu.sex, alt ? 'cellAlt' : 'cell'),
        ...fb('fa1'), ...fb('fa2'), ...sb('sa1'), ...fb('fa3'), ...fb('fa4'), ...sb('sa2')
      ]);
    });
    const pmrWidths = [5, 19, 4];
    for (let i = 3; i < pCols; i++) pmrWidths.push(4.8);

    sheets.push({
      name: 'PMR',
      rows: pRows,
      merges: [`A1:${pLast}1`, 'A2:C2', 'D2:I2', 'J2:O2', 'P2:S2', 'T2:Y2', 'Z2:AE2', 'AF2:AI2'],
      colWidths: pmrWidths,
      rowHeights: { 1: 26, 2: 20, 3: 18 },
      freeze: { rows: 3, cols: 3 },
      orientation: 'landscape'
    });

    return sheets;
  }

  // ---------- Subject Excel Import (Reads User's ENTRY Sheet Format) ----------
  function parseEntryWorkbookIntoClass(wb, clsObj) {
    const XLSX = global.XLSX;
    const entryName = (wb.SheetNames || []).find((n) => n.trim().toUpperCase() === 'ENTRY') || wb.SheetNames[0];
    const ws = wb.Sheets[entryName];
    if (!ws) throw new Error('No ENTRY sheet found in workbook.');
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });

    // Locate FA I..IV / SA I..II columns dynamically
    let hdrRowIdx = -1;
    for (let r = 0; r < Math.min(aoa.length, 8); r++) {
      const row = aoa[r] || [];
      if (row.some((c) => String(c || '').trim().toUpperCase() === 'FA I')) {
        hdrRowIdx = r;
        break;
      }
    }
    const faCols = { fa1: -1, fa2: -1, fa3: -1, fa4: -1 };
    let sa1Col = -1, sa2Col = -1;
    if (hdrRowIdx >= 0) {
      const h = aoa[hdrRowIdx] || [];
      h.forEach((cell, idx) => {
        const lbl = String(cell || '').trim().toUpperCase().replace(/\s+/g, ' ');
        if (lbl === 'FA I' && faCols.fa1 < 0) faCols.fa1 = idx;
        else if (lbl === 'FA II' && faCols.fa2 < 0) faCols.fa2 = idx;
        else if (lbl === 'FA III' && faCols.fa3 < 0) faCols.fa3 = idx;
        else if (lbl === 'FA IV' && faCols.fa4 < 0) faCols.fa4 = idx;
        else if (lbl === 'SA I' && sa1Col < 0) sa1Col = idx;
        else if (lbl === 'SA II' && sa2Col < 0) sa2Col = idx;
      });
    } else {
      // Fallback positions for standard template
      faCols.fa1 = 3; faCols.fa2 = 7; sa1Col = 11; faCols.fa3 = 12; faCols.fa4 = 16; sa2Col = 20;
    }

    // Find first data row (skip MAX MARKS / header rows)
    let startRow = hdrRowIdx >= 0 ? hdrRowIdx + 1 : 4;
    while (startRow < Math.min(aoa.length, 10)) {
      const r0 = String((aoa[startRow] || [])[0] || '').trim().toUpperCase();
      const r1 = String((aoa[startRow] || [])[1] || '').trim().toUpperCase();
      if (!r0 || r0.includes('MAX') || r0.includes('FIRST') || r0.includes('S NO') || r0.includes('R NO') || r1.includes('NAME') || String((aoa[startRow] || [])[faCols.fa1] || '').trim() === '1') {
        startRow++;
      } else {
        break;
      }
    }

    const imported = [];
    for (let r = startRow; r < aoa.length; r++) {
      const row = aoa[r] || [];
      const roll = toNumOrNull(row[0]);
      const name = String(row[1] || '').trim();
      if (!name && !roll) continue;
      const rawSex = String(row[2] || '').trim().toUpperCase();
      const sex = rawSex.startsWith('B') || rawSex === 'M' ? 'B' : 'G';
      const stu = createEmptyStStudent(roll, name, sex);
      FA_KEYS.forEach((fk) => {
        const col = faCols[fk];
        if (col >= 0) {
          stu[fk] = [0, 1, 2, 3].map((i) => toNumOrNull(row[col + i]) ?? 0);
        }
      });
      if (sa1Col >= 0) stu.sa1 = toNumOrNull(row[sa1Col]) ?? 0;
      if (sa2Col >= 0) stu.sa2 = toNumOrNull(row[sa2Col]) ?? 0;
      imported.push(stu);
    }

    if (imported.length === 0) throw new Error('No student rows detected in ENTRY sheet.');
    clsObj.students = imported;
    sortClassStudents(clsObj);
    return imported.length;
  }

  // ---------- Add / Edit Class Modal ----------
  function updateModalSchemePreview() {
    const cls = document.getElementById('stFormClass').value;
    const subjId = document.getElementById('stFormSubject').value;
    const sc = getScheme(cls, subjId);
    const el = document.getElementById('stFormSchemePreview');
    if (el) {
      el.innerHTML = `<strong>Marks Scheme:</strong> FA = <strong>${sc.faMax}M</strong> (${sc.faToolMax}M × 4 tools) &nbsp;|&nbsp; SA = <strong>${sc.saMax}M</strong> &nbsp;|&nbsp; Total = <strong>${sc.totalMax}M</strong>${sc.isSecondLang ? ' · <strong>Hindi (2L) Scale</strong>' : ''}`;
    }
  }

  function openClassModal(classId) {
    editingClassId = classId || null;
    const title = document.getElementById('stClassModalTitle');
    const clsSel = document.getElementById('stFormClass');
    const secInp = document.getElementById('stFormSection');
    const subjSel = document.getElementById('stFormSubject');
    const teachInp = document.getElementById('stFormTeacher');

    if (editingClassId) {
      const existing = stState.classes.find((c) => c.id === editingClassId);
      if (!existing) return;
      title.textContent = `Edit Class — ${existing.className} ${existing.section}`;
      clsSel.value = existing.className;
      secInp.value = existing.section;
      subjSel.value = existing.subjectId;
      teachInp.value = existing.teacherName || '';
    } else {
      if (stState.classes.length >= MAX_CLASSES) {
        showToast('Maximum 6 classes reached. Delete a class before adding another.', 'error');
        return;
      }
      title.textContent = `Add Class (${stState.classes.length + 1} of ${MAX_CLASSES})`;
      clsSel.value = 'VIII';
      secInp.value = 'A';
      subjSel.value = 'mat';
      teachInp.value = '';
    }
    updateModalSchemePreview();
    document.getElementById('stClassModal').classList.add('open');
  }

  function closeClassModal() {
    document.getElementById('stClassModal').classList.remove('open');
    editingClassId = null;
  }

  // ---------- Mode Switcher ----------
  function setAppMode(mode) {
    const isSubj = mode === 'subject';
    document.body.classList.toggle('mode-subject', isSubj);
    document.querySelectorAll('#appModeSwitch .mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === (isSubj ? 'subject' : 'class');
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    try { localStorage.setItem(MODE_STORAGE_KEY, isSubj ? 'subject' : 'class'); } catch (e) {}
    if (isSubj) renderCurrentStView();
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Mode switcher buttons
    document.querySelectorAll('#appModeSwitch .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setAppMode(btn.dataset.mode));
    });

    // Subject teacher nav tabs
    document.querySelectorAll('.st-nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentStView = btn.dataset.stView;
        renderCurrentStView();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
    });

    // Active class dropdown
    const clsSel = document.getElementById('stActiveClassSelect');
    if (clsSel) {
      clsSel.addEventListener('change', (e) => {
        stState.activeClassId = e.target.value;
        persistStState();
        renderCurrentStView();
      });
    }

    // Modal controls
    document.getElementById('stFormClass').addEventListener('change', updateModalSchemePreview);
    document.getElementById('stFormSubject').addEventListener('change', updateModalSchemePreview);
    document.getElementById('btnCloseStClassModal').addEventListener('click', closeClassModal);
    document.getElementById('btnCancelStClassModal').addEventListener('click', closeClassModal);
    document.getElementById('btnSaveStClass').addEventListener('click', () => {
      const className = normalizeClassName(document.getElementById('stFormClass').value);
      const section = (document.getElementById('stFormSection').value || 'A').trim().toUpperCase();
      const subjectId = document.getElementById('stFormSubject').value;
      const teacherName = (document.getElementById('stFormTeacher').value || '').trim();

      if (editingClassId) {
        const existing = stState.classes.find((c) => c.id === editingClassId);
        if (existing) {
          existing.className = className;
          existing.section = section;
          existing.subjectId = subjectId;
          existing.teacherName = teacherName;
          stState.activeClassId = existing.id;
          showToast(`Updated ${className} ${section} — ${SUBJECT_DEFS[subjectId].name}`, 'success');
        }
      } else {
        const newCls = {
          id: `st_cls_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          className,
          section,
          subjectId,
          teacherName,
          students: []
        };
        stState.classes.push(newCls);
        stState.activeClassId = newCls.id;
        showToast(`Added Class ${className} ${section} — ${SUBJECT_DEFS[subjectId].name}`, 'success');
      }
      persistStState();
      closeClassModal();
      renderCurrentStView();
    });

    // Context toolbar Excel / Print actions
    document.getElementById('btnStExportExcel').addEventListener('click', () => {
      const clsObj = getActiveClass();
      if (!clsObj) return;
      try {
        const sc = getScheme(clsObj.className, clsObj.subjectId);
        const sheets = buildClassStyledSheets(clsObj, false);
        global.StyledXLSX.writeWorkbook(sheets, `TG_CCE_${sc.className}_${clsObj.section}_${sc.short}_8Sheets.xlsx`);
        showToast(`Exported styled 8-sheet workbook for ${sc.className} ${clsObj.section} (${sc.short})!`, 'success');
      } catch (err) {
        showToast('Export failed: ' + err.message, 'error');
      }
    });

    document.getElementById('btnStTemplateExcel').addEventListener('click', () => {
      const clsObj = getActiveClass();
      if (!clsObj) return;
      try {
        const sc = getScheme(clsObj.className, clsObj.subjectId);
        const sheets = buildClassStyledSheets(clsObj, true);
        global.StyledXLSX.writeWorkbook(sheets, `TG_CCE_Template_${sc.className}_${clsObj.section}_${sc.short}.xlsx`);
        showToast(`Downloaded styled blank template for ${sc.className} ${clsObj.section} (${sc.faMax}/${sc.saMax}M)!`, 'success');
      } catch (err) {
        showToast('Template error: ' + err.message, 'error');
      }
    });

    const stFileInput = document.getElementById('stExcelFileInput');
    document.getElementById('btnStImportExcel').addEventListener('click', () => stFileInput.click());
    stFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      const clsObj = getActiveClass();
      if (!file || !clsObj) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const wb = global.XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
          const sheetNames = wb.SheetNames || [];
          const count = parseEntryWorkbookIntoClass(wb, clsObj);
          persistStState();
          renderCurrentStView();
          showToast(`Imported ${count} students from "${file.name}" (${sheetNames.length} sheet(s)) into ${clsObj.className} ${clsObj.section}!`, 'success');
        } catch (err) {
          showToast('Import failed: ' + err.message, 'error');
        } finally {
          stFileInput.value = '';
        }
      };
      reader.readAsArrayBuffer(file);
    });

    document.getElementById('btnStPrintSheet').addEventListener('click', () => {
      if (currentStView === 'classes' || currentStView === 'entry' || currentStView === 'form') {
        currentStView = 'fa1';
        renderCurrentStView();
      }
      document.body.classList.remove('printing-batch');
      if (global.setPrintOrientation) {
        global.setPrintOrientation(currentStView === 'pmr' ? 'landscape' : 'portrait');
      }
      setTimeout(() => window.print(), 80);
    });

    document.getElementById('btnStPrintAll').addEventListener('click', () => {
      const clsObj = getActiveClass();
      if (!clsObj) return;
      const root = document.getElementById('batchPrintRoot');
      root.innerHTML = [
        ...FA_KEYS.map((fk) => buildFaSheetHTML(clsObj, fk)),
        buildSaSheetHTML(clsObj, 'sa1'),
        buildSaSheetHTML(clsObj, 'sa2'),
        buildPmrSheetHTML(clsObj)
      ].join('');
      document.body.classList.add('printing-batch');
      // Use CSS named @page rules: FA I–SA II print A4 Portrait, PMR prints A4 Landscape
      if (global.setPrintOrientation) global.setPrintOrientation('auto');
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('printing-batch');
          root.innerHTML = '';
        }, 500);
      }, 160);
    });

    // Delegated clicks inside #stViewContent
    const stMain = document.getElementById('stViewContent');
    stMain.addEventListener('click', (e) => {
      const newBtn = e.target.closest('[data-st-action="new-class"]');
      if (newBtn) { openClassModal(null); return; }

      const demoBtn = e.target.closest('[data-st-action="load-demo"]');
      if (demoBtn) {
        loadDemoSubjectClasses();
        return;
      }

      const modeBtn = e.target.closest('[data-st-input-mode]');
      if (modeBtn) {
        if (global.setFormInputMode) global.setFormInputMode(modeBtn.dataset.stInputMode);
        renderCurrentStView();
        return;
      }

      const openBtn = e.target.closest('[data-st-open-class]');
      if (openBtn) {
        stState.activeClassId = openBtn.dataset.stOpenClass;
        currentStView = openBtn.dataset.stTarget || 'entry';
        persistStState();
        renderCurrentStView();
        return;
      }

      const editBtn = e.target.closest('[data-st-edit-class]');
      if (editBtn) { openClassModal(editBtn.dataset.stEditClass); return; }

      const delClsBtn = e.target.closest('[data-st-delete-class]');
      if (delClsBtn) {
        const clsObj = stState.classes.find((c) => c.id === delClsBtn.dataset.stDeleteClass);
        if (!clsObj) return;
        if (confirm(`Delete Class ${clsObj.className} ${clsObj.section} (${SUBJECT_DEFS[clsObj.subjectId].name}) and all its students?`)) {
          stState.classes = stState.classes.filter((c) => c.id !== clsObj.id);
          if (stState.activeClassId === clsObj.id) stState.activeClassId = stState.classes[0] ? stState.classes[0].id : null;
          persistStState();
          renderCurrentStView();
          showToast('Class deleted.', 'success');
        }
        return;
      }

      const delStuBtn = e.target.closest('[data-st-del-stu]');
      if (delStuBtn) {
        const clsObj = getActiveClass();
        if (!clsObj) return;
        const stu = clsObj.students.find((s) => s.id === delStuBtn.dataset.stDelStu);
        if (!stu) return;
        clsObj.students = clsObj.students.filter((s) => s.id !== stu.id);
        persistStState();
        renderCurrentStView();
        showToast(`Removed ${stu.name}.`, 'success');
        return;
      }

      if (e.target.id === 'btnStQuickAdd') {
        handleStQuickAdd();
      } else if (e.target.id === 'btnStFormPrev' || e.target.id === 'btnStFormPrevF') {
        const clsObj = getActiveClass();
        const stu = getActiveStFormStudent(clsObj);
        const i = clsObj && stu ? clsObj.students.findIndex((s) => s.id === stu.id) : 0;
        if (i > 0) { currentStFormStuId = clsObj.students[i - 1].id; renderCurrentStView(); window.scrollTo({ top: 0, behavior: 'instant' }); }
      } else if (e.target.id === 'btnStFormNext' || e.target.id === 'btnStFormNextF') {
        const clsObj = getActiveClass();
        const stu = getActiveStFormStudent(clsObj);
        const i = clsObj && stu ? clsObj.students.findIndex((s) => s.id === stu.id) : 0;
        if (clsObj && i < clsObj.students.length - 1) { currentStFormStuId = clsObj.students[i + 1].id; renderCurrentStView(); window.scrollTo({ top: 0, behavior: 'instant' }); }
      } else if (e.target.id === 'btnStSortStudents') {
        const clsObj = getActiveClass();
        if (clsObj) { sortClassStudents(clsObj); persistStState(); renderCurrentStView(); showToast('Sorted by Roll No.', 'success'); }
      } else if (e.target.id === 'btnStTrimNames') {
        const clsObj = getActiveClass();
        if (!clsObj) return;
        let fixed = 0;
        clsObj.students.forEach((s) => {
          const clean = (s.name || '').trim().replace(/\s{2,}/g, ' ');
          if (clean !== s.name) { s.name = clean; fixed++; }
        });
        persistStState();
        renderCurrentStView();
        showToast(fixed ? `Cleaned ${fixed} name(s).` : 'All names already clean.', 'success');
      } else if (e.target.id === 'btnStClearStudents') {
        const clsObj = getActiveClass();
        if (!clsObj || !clsObj.students.length) return;
        if (confirm(`Clear all ${clsObj.students.length} students from ${clsObj.className} ${clsObj.section}?`)) {
          clsObj.students = [];
          persistStState();
          renderCurrentStView();
          showToast('Roster cleared.', 'success');
        }
      }
    });

    function handleStQuickAdd() {
      const clsObj = getActiveClass();
      if (!clsObj) return;
      const roll = toNumOrNull(document.getElementById('stQaRoll').value);
      const name = (document.getElementById('stQaName').value || '').trim().toUpperCase();
      const sex = document.getElementById('stQaSex').value || 'G';
      if (!roll || !name) {
        showToast('Enter both Roll Number and Student Name.', 'error');
        return;
      }
      const stu = createEmptyStStudent(roll, name, sex);
      clsObj.students.push(stu);
      sortClassStudents(clsObj);
      highlightStuId = stu.id;
      persistStState();
      renderCurrentStView();
      showToast(`Added Roll ${roll} — ${name}`, 'success');
      setTimeout(() => {
        const inp = document.getElementById('stQaName');
        if (inp) inp.focus();
      }, 40);
    }

    stMain.addEventListener('change', (e) => {
      if (e.target.id === 'stFormStuSelect') {
        currentStFormStuId = e.target.value;
        renderCurrentStView();
        return;
      }
      if (e.target.tagName === 'SELECT' && e.target.dataset && (e.target.dataset.stmfMeta || e.target.dataset.stmfFa || e.target.dataset.stmfSa)) {
        const clsObj = getActiveClass();
        const stu = getActiveStFormStudent(clsObj);
        if (!clsObj || !stu) return;
        const sc = getScheme(clsObj.className, clsObj.subjectId);
        if (e.target.dataset.stmfMeta) {
          stu[e.target.dataset.stmfMeta] = e.target.value;
        } else if (e.target.dataset.stmfFa) {
          const fk = e.target.dataset.stmfFa;
          const ti = Number(e.target.dataset.stmfTool);
          if (!Array.isArray(stu[fk])) stu[fk] = [0, 0, 0, 0];
          stu[fk][ti] = global.CCE.parseMarkOrAbsent(e.target.value);
        } else if (e.target.dataset.stmfSa) {
          stu[e.target.dataset.stmfSa] = global.CCE.parseMarkOrAbsent(e.target.value);
        }
        persistStState();
        refreshStFormTotals(clsObj, stu);
      }
    });

    stMain.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.target.id === 'stQaName' || e.target.id === 'stQaRoll')) {
        handleStQuickAdd();
        return;
      }
      if (e.key === 'Enter' && e.target.closest('#stMarkFormBox')) {
        const box = document.getElementById('stMarkFormBox');
        const fields = Array.from(box.querySelectorAll('input, select')).filter((el) => !el.disabled);
        const i = fields.indexOf(e.target);
        if (i >= 0) {
          e.preventDefault();
          if (i < fields.length - 1) {
            fields[i + 1].focus();
            if (fields[i + 1].select) fields[i + 1].select();
          } else {
            const clsObj = getActiveClass();
            const stu = getActiveStFormStudent(clsObj);
            const sIdx = clsObj && stu ? clsObj.students.findIndex((s) => s.id === stu.id) : 0;
            if (clsObj && sIdx < clsObj.students.length - 1) {
              currentStFormStuId = clsObj.students[sIdx + 1].id;
              renderCurrentStView();
              window.scrollTo({ top: 0, behavior: 'instant' });
            }
          }
        }
      }
    });

    // Live cell edits in ENTRY spreadsheet & Form Entry tab
    stMain.addEventListener('input', (e) => {
      const clsObj = getActiveClass();
      if (!clsObj) return;
      const sc = getScheme(clsObj.className, clsObj.subjectId);

      // Subject Teacher Form Entry fields
      if (e.target.dataset && (e.target.dataset.stmfMeta || e.target.dataset.stmfFa || e.target.dataset.stmfSa)) {
        const stu = getActiveStFormStudent(clsObj);
        if (!stu) return;
        if (e.target.dataset.stmfMeta) {
          const f = e.target.dataset.stmfMeta;
          if (f === 'rollNo') stu.rollNo = toNumOrNull(e.target.value);
          else stu[f] = e.target.value;
        } else if (e.target.dataset.stmfFa) {
          const fk = e.target.dataset.stmfFa;
          const ti = Number(e.target.dataset.stmfTool);
          const val = toNumOrNull(e.target.value);
          if (!Array.isArray(stu[fk])) stu[fk] = [0, 0, 0, 0];
          stu[fk][ti] = val;
          e.target.classList.toggle('invalid', val !== null && (val < 0 || val > sc.faToolMax));
        } else if (e.target.dataset.stmfSa) {
          const sk = e.target.dataset.stmfSa;
          const val = toNumOrNull(e.target.value);
          stu[sk] = val;
          e.target.classList.toggle('invalid', val !== null && (val < 0 || val > sc.saMax));
        }
        persistStState();
        refreshStFormTotals(clsObj, stu);
        return;
      }

      const stuId = e.target.dataset && e.target.dataset.stStu;
      if (!stuId) return;
      const stu = clsObj.students.find((s) => s.id === stuId);
      if (!stu) return;

      if (e.target.dataset.stMeta) {
        const f = e.target.dataset.stMeta;
        if (f === 'rollNo') stu.rollNo = toNumOrNull(e.target.value);
        else if (f === 'name') stu.name = e.target.value;
        else if (f === 'sex') stu.sex = e.target.value;
      } else if (e.target.dataset.stFa) {
        const fk = e.target.dataset.stFa;
        const ti = Number(e.target.dataset.stTool);
        const val = toNumOrNull(e.target.value);
        if (!Array.isArray(stu[fk])) stu[fk] = [0, 0, 0, 0];
        stu[fk][ti] = val;
        e.target.classList.toggle('invalid', val !== null && (val < 0 || val > sc.faToolMax));
      } else if (e.target.dataset.stSa) {
        const sk = e.target.dataset.stSa;
        const val = toNumOrNull(e.target.value);
        stu[sk] = val;
        e.target.classList.toggle('invalid', val !== null && (val < 0 || val > sc.saMax));
      }
      persistStState();
    });

    // Close modal on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeClassModal();
    });
  }

  function loadDemoSubjectClasses() {
    const names = [
      { roll: 1, name: 'ANANYA REDDY',  sex: 'G', t: 0.94 },
      { roll: 2, name: 'BHAVYA SRI',    sex: 'G', t: 0.86 },
      { roll: 3, name: 'CHARANYA DEVI', sex: 'G', t: 0.76 },
      { roll: 4, name: 'DEEPIKA RANI',  sex: 'G', t: 0.64 },
      { roll: 5, name: 'GEETHANJALI',   sex: 'G', t: 0.50 },
      { roll: 6, name: 'ARJUN KUMAR',   sex: 'B', t: 0.82 },
      { roll: 7, name: 'KARTHIK VARMA', sex: 'B', t: 0.72 },
      { roll: 8, name: 'NIKHIL TEJA',   sex: 'B', t: 0.48 },
      { roll: 9, name: 'ROHITH NAIDU',  sex: 'B', t: 0.36 },
      { roll: 10, name: 'SAI KIRAN',    sex: 'B', t: 0.24 }
    ];
    const snapQ = (v, max) => Math.max(0, Math.min(max, Math.round(v * 4) / 4));
    const snapI = (v, max) => Math.max(0, Math.min(max, Math.round(v)));

    function buildDemoStudents(sc, offset) {
      return names.map((p, i) => {
        const stu = createEmptyStStudent(p.roll, p.name, p.sex);
        const r = Math.max(0.15, Math.min(0.99, p.t + offset));
        FA_KEYS.forEach((fk, fi) => {
          const base = sc.faToolMax * Math.max(0.15, Math.min(1, r + (fi - 1.5) * 0.03));
          stu[fk] = [
            snapQ(base, sc.faToolMax),
            snapQ(Math.min(sc.faToolMax, base * 1.04), sc.faToolMax),
            snapQ(Math.max(0, base * 0.96), sc.faToolMax),
            snapQ(base, sc.faToolMax)
          ];
        });
        stu.sa1 = snapI(sc.saMax * r, sc.saMax);
        stu.sa2 = snapI(sc.saMax * Math.min(1, r + 0.04 + (i % 2) * 0.01), sc.saMax);
        return stu;
      });
    }

    const psClass = {
      id: 'st_demo_viii_ps',
      className: 'VIII',
      section: 'A',
      subjectId: 'ps',
      teacherName: 'SRI RAMESH RAO',
      students: buildDemoStudents(getScheme('VIII', 'ps'), 0)
    };
    const hinClass = {
      id: 'st_demo_ix_hin',
      className: 'IX',
      section: 'B',
      subjectId: 'hin',
      teacherName: 'SMT. KAVITHA',
      students: buildDemoStudents(getScheme('IX', 'hin'), -0.04)
    };
    const matClass = {
      id: 'st_demo_vi_mat',
      className: 'VI',
      section: 'A',
      subjectId: 'mat',
      teacherName: 'SRI PRASAD',
      students: buildDemoStudents(getScheme('VI', 'mat'), 0.02)
    };
    stState.classes = [psClass, hinClass, matClass];
    stState.activeClassId = psClass.id;
    persistStState();
    renderCurrentStView();
    showToast('Loaded 3 demo classes (VIII A PS 10/40, IX B Hindi 2L, VI A Maths) with 10 students each!', 'success');
  }

  // ---------- Boot ----------
  bindEvents();
  let savedMode = 'class';
  try { savedMode = localStorage.getItem(MODE_STORAGE_KEY) || 'class'; } catch (e) {}
  setAppMode(savedMode);

  global.SubjectTeacher = {
    refresh: () => { if (document.body.classList.contains('mode-subject')) renderCurrentStView(); },
    setMode: setAppMode,
    loadDemo: loadDemoSubjectClasses
  };

  global.ST_API = {
    getClasses: () => stState.classes,
    getScheme,
    computeStStudent,
    getActiveClassId: () => stState.activeClassId,
    setActiveClassId: (id) => {
      stState.activeClassId = id;
      persistStState();
      if (document.body.classList.contains('mode-subject')) renderCurrentStView();
    },
    openAddClassModal: () => openClassModal(null),
    saveAndRefresh: () => {
      persistStState();
      if (document.body.classList.contains('mode-subject')) renderCurrentStView();
    },
    showToast
  };
})(window);
