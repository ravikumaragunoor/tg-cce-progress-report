/* ==========================================================================
   Student Individual Dashboard & 3-Tier Learner Groups (A4 Portrait PDF)
   Uses 100% live CCE.computeStudentReport data without modifying rules.
   ========================================================================== */
(function (global) {
  'use strict';

  const PREF_KEY = 'tg_cce_learner_groups_prefs_v1';
  const EXAMS = [
    { key: 'fa1', label: 'FA I', full: 'Formative Assessment I (FA I)', maxAll: 120 },
    { key: 'fa2', label: 'FA II', full: 'Formative Assessment II (FA II)', maxAll: 120 },
    { key: 'sa1', label: 'SA I', full: 'Summative Assessment I (SA I)', maxAll: 480 },
    { key: 'fa3', label: 'FA III', full: 'Formative Assessment III (FA III)', maxAll: 120 },
    { key: 'fa4', label: 'FA IV', full: 'Formative Assessment IV (FA IV)', maxAll: 120 },
    { key: 'sa2', label: 'SA II', full: 'Summative Assessment II (SA II)', maxAll: 480 },
    { key: 'annual', label: 'Annual', full: 'Annual Result (SA II + 4 FAs)', maxAll: 600 }
  ];

  let subView = 'profile'; // 'profile' | 'groups'
  let selectedRoll = null;
  let selectedExam = 'fa1';
  let selectedSubjectId = 'all';
  let prefs = loadPrefs();

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      const high = Number(p.highMin);
      const med = Number(p.medMin);
      return {
        highMin: Number.isFinite(high) && high >= 60 && high <= 95 ? high : 75,
        medMin: Number.isFinite(med) && med >= 25 && med < (Number.isFinite(high) ? high : 75) ? med : 50
      };
    } catch (e) {
      return { highMin: 75, medMin: 50 };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch (e) { /* ignore */ }
  }

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(v, decimals) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    if (typeof decimals === 'number') return v.toFixed(decimals);
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  }

  function gradeSpan(grade) {
    if (!grade) return '<span class="gr-badge grade-empty">—</span>';
    return `<span class="gr-badge ${global.CCE.getGradeClass(grade)}">${esc(grade)}</span>`;
  }

  function getTier(pct) {
    if (pct === null || pct === undefined || !Number.isFinite(pct)) return 'slow';
    if (pct >= prefs.highMin) return 'high';
    if (pct >= prefs.medMin) return 'medium';
    return 'slow';
  }

  function tierMeta(tier) {
    if (tier === 'high') {
      return { label: 'High Performance', short: 'High', cls: 'tier-high', range: `≥ ${prefs.highMin}%` };
    }
    if (tier === 'medium') {
      return { label: 'Medium Performance', short: 'Medium', cls: 'tier-medium', range: `${prefs.medMin}% – ${(prefs.highMin - 0.1).toFixed(1)}%` };
    }
    return { label: 'Slow Learners', short: 'Slow Learner', cls: 'tier-slow', range: `< ${prefs.medMin}%` };
  }

  function getStudentExamMetric(report, examKey, subjectId) {
    const CCE = global.CCE;
    const isAll = !subjectId || subjectId === 'all';

    if (isAll) {
      let total = 0;
      let max = 120;
      let hasAny = false;
      let weakest = null;

      if (examKey === 'fa1' || examKey === 'fa2' || examKey === 'fa3' || examKey === 'fa4') {
        max = 120;
        report.subjects.forEach((sr) => {
          const t = sr.fa[examKey].total;
          if (t !== null) hasAny = true;
          const val = t || 0;
          total += val;
          const p = (val * 100) / sr.subject.faMax;
          if (!weakest || p < weakest.pct) weakest = { name: sr.subject.short, pct: p };
        });
      } else if (examKey === 'sa1' || examKey === 'sa2') {
        max = 480;
        report.subjects.forEach((sr) => {
          const t = examKey === 'sa1' ? sr.term1.saMark : sr.annual.saMark;
          if (t !== null) hasAny = true;
          const val = t || 0;
          total += val;
          const p = (val * 100) / sr.subject.saMax;
          if (!weakest || p < weakest.pct) weakest = { name: sr.subject.short, pct: p };
        });
      } else {
        max = 600;
        hasAny = report.annualTotal.total !== null;
        total = report.annualTotal.total || 0;
        report.subjects.forEach((sr) => {
          const p = sr.annual.totalPct !== null ? sr.annual.totalPct : 0;
          if (!weakest || p < weakest.pct) weakest = { name: sr.subject.short, pct: p };
        });
      }

      const pct = hasAny ? (total * 100) / max : 0;
      const grade = hasAny ? CCE.getPctGrade(pct, false) : '';
      return { total, max, pct, grade, hasAny, weakest: weakest ? `${weakest.name} (${weakest.pct.toFixed(0)}%)` : '—' };
    }

    // Single Subject Metric
    const sr = report.subjects.find((r) => r.subject.id === subjectId);
    if (!sr) return { total: 0, max: 100, pct: 0, grade: '', hasAny: false, weakest: '—' };
    const subj = sr.subject;
    let total = 0;
    let max = subj.totalMax;
    let hasAny = false;

    if (examKey === 'fa1' || examKey === 'fa2' || examKey === 'fa3' || examKey === 'fa4') {
      max = subj.faMax;
      hasAny = sr.fa[examKey].total !== null;
      total = sr.fa[examKey].total || 0;
    } else if (examKey === 'sa1') {
      max = subj.saMax;
      hasAny = sr.term1.saMark !== null;
      total = sr.term1.saMark || 0;
    } else if (examKey === 'sa2') {
      max = subj.saMax;
      hasAny = sr.annual.saMark !== null;
      total = sr.annual.saMark || 0;
    } else {
      max = subj.totalMax;
      hasAny = sr.annual.total !== null;
      total = sr.annual.total || 0;
    }

    const pct = hasAny ? (total * 100) / max : 0;
    const grade = hasAny ? CCE.getPctGrade(pct, subj.isSecondLang) : '';
    const weakest = subj.isSecondLang ? 'Hindi (2L)' : subj.short;
    return { total, max, pct, grade, hasAny, weakest };
  }

  function initialsOf(name) {
    const parts = String(name || 'S').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'S';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function buildAllReports(state) {
    const reports = state.students.map((s) =>
      global.CCE.computeStudentReport(s, state.workingDays, state.school.className)
    );
    // Compute live class ranks by Annual % (descending)
    const ranked = [...reports].sort((a, b) => (b.annualTotal.pct || 0) - (a.annualTotal.pct || 0));
    const rankMap = new Map();
    ranked.forEach((r, idx) => {
      if (idx > 0 && (ranked[idx - 1].annualTotal.pct || 0) === (r.annualTotal.pct || 0)) {
        rankMap.set(r.student.id, rankMap.get(ranked[idx - 1].student.id));
      } else {
        rankMap.set(r.student.id, idx + 1);
      }
    });
    return { reports, rankMap };
  }

  function renderProfileView(state, container) {
    const CCE = global.CCE;
    if (!state.students.length) {
      container.innerHTML = `
        <div class="card">
          <div class="card-body" style="text-align:center; padding:40px 20px;">
            <h3 style="margin:0 0 8px; color:var(--primary);">No Students Yet</h3>
            <p style="margin:0; color:var(--ink-muted);">Add students or upload your filled Excel template to view individual student dashboards.</p>
          </div>
        </div>`;
      return;
    }

    const { reports, rankMap } = buildAllReports(state);
    let idx = state.students.findIndex((s) => String(s.rollNo) === String(selectedRoll));
    if (idx < 0) {
      const appSel = state.selectedRoll;
      idx = state.students.findIndex((s) => String(s.rollNo) === String(appSel));
      if (idx < 0) idx = 0;
      selectedRoll = state.students[idx].rollNo;
    }
    const r = reports[idx];
    const stu = r.student;
    const rank = rankMap.get(stu.id) || 1;
    const sch = state.school;
    const normCls = CCE.normalizeClassName(sch.className);
    const activeSubjs = CCE.getSubjectsForClass(normCls);

    // Build subject-wise grouped bar SVG (Term 1 vs Annual)
    const barW = 540, barH = 240, padL = 38, padB = 34, padT = 22, padR = 14;
    const plotW = barW - padL - padR;
    const plotH = barH - padT - padB;
    const groupW = plotW / Math.max(1, r.subjects.length);
    const gridLines = [0, 25, 50, 75, 100].map((v) => {
      const y = padT + plotH - (v / 100) * plotH;
      return `<line x1="${padL}" y1="${y}" x2="${barW - padR}" y2="${y}" stroke="#e3eae7" stroke-width="1" stroke-dasharray="${v === 0 ? '' : '3 3'}"/>
              <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#647882">${v}%</text>`;
    }).join('');
    const subjBars = r.subjects.map((sr, i) => {
      const t1 = Math.min(100, Math.max(0, sr.term1.totalPct || 0));
      const ann = Math.min(100, Math.max(0, sr.annual.totalPct || 0));
      const gx = padL + i * groupW + groupW * 0.16;
      const bw = groupW * 0.3;
      const h1 = (t1 / 100) * plotH;
      const h2 = (ann / 100) * plotH;
      const y2 = padT + plotH - h2;
      return `
        <rect x="${gx}" y="${padT + plotH - h1}" width="${bw}" height="${h1}" rx="3" fill="#9bc2bc">
          <title>${sr.subject.name} Term 1: ${t1.toFixed(1)}%</title>
        </rect>
        <rect x="${gx + bw + 4}" y="${y2}" width="${bw}" height="${h2}" rx="3" fill="#075E59">
          <title>${sr.subject.name} Annual: ${ann.toFixed(1)}%</title>
        </rect>
        <text x="${gx + bw + 4 + bw / 2}" y="${Math.max(12, y2 - 4)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#075E59">${ann.toFixed(0)}%</text>
        <text x="${gx + bw + 2}" y="${barH - 12}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#172B35">${esc(sr.subject.short)}</text>
      `;
    }).join('');
    const subjectChartSvg = `<svg viewBox="0 0 ${barW} ${barH}" style="width:100%; height:auto; display:block;">${gridLines}${subjBars}</svg>`;

    // Exam-by-exam progression line chart
    const examPoints = EXAMS.map((ex) => {
      const m = getStudentExamMetric(r, ex.key, 'all');
      return { ex, pct: Math.min(100, Math.max(0, m.pct)), grade: m.grade, total: m.total, max: m.max, tier: getTier(m.pct) };
    });
    const lW = 540, lH = 240, lPadL = 38, lPadR = 24, lPadT = 24, lPadB = 34;
    const lPlotW = lW - lPadL - lPadR;
    const lPlotH = lH - lPadT - lPadB;
    const stepX = lPlotW / Math.max(1, examPoints.length - 1);
    const lGrid = [0, 25, 50, 75, 100].map((v) => {
      const y = lPadT + lPlotH - (v / 100) * lPlotH;
      return `<line x1="${lPadL}" y1="${y}" x2="${lW - lPadR}" y2="${y}" stroke="#e3eae7" stroke-width="1" stroke-dasharray="${v === 0 ? '' : '3 3'}"/>
              <text x="${lPadL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#647882">${v}%</text>`;
    }).join('');
    const highY = lPadT + lPlotH - (prefs.highMin / 100) * lPlotH;
    const medY = lPadT + lPlotH - (prefs.medMin / 100) * lPlotH;
    const threshLines = `
      <line x1="${lPadL}" y1="${highY}" x2="${lW - lPadR}" y2="${highY}" stroke="#13866F" stroke-width="1" stroke-dasharray="4 3" opacity="0.55"/>
      <line x1="${lPadL}" y1="${medY}" x2="${lW - lPadR}" y2="${medY}" stroke="#E5A52B" stroke-width="1" stroke-dasharray="4 3" opacity="0.7"/>
    `;
    const coords = examPoints.map((pt, i) => ({
      x: lPadL + i * stepX,
      y: lPadT + lPlotH - (pt.pct / 100) * lPlotH,
      pt
    }));
    const polyPts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPts = `${lPadL},${lPadT + lPlotH} ${polyPts} ${lPadL + (coords.length - 1) * stepX},${lPadT + lPlotH}`;
    const dots = coords.map((c) => {
      const dotColor = c.pt.tier === 'high' ? '#13866F' : c.pt.tier === 'medium' ? '#E5A52B' : '#b42318';
      return `
        <circle cx="${c.x}" cy="${c.y}" r="5" fill="${dotColor}" stroke="#ffffff" stroke-width="2">
          <title>${c.pt.ex.full}: ${fmtNum(c.pt.total)}/${c.pt.max} (${c.pt.pct.toFixed(1)}%)</title>
        </circle>
        <text x="${c.x}" y="${Math.max(12, c.y - 10)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#172B35">${c.pt.pct.toFixed(0)}%</text>
        <text x="${c.x}" y="${lH - 12}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#172B35">${esc(c.pt.ex.label)}</text>
      `;
    }).join('');
    const trendChartSvg = `
      <svg viewBox="0 0 ${lW} ${lH}" style="width:100%; height:auto; display:block;">
        ${lGrid}${threshLines}
        <polygon points="${areaPts}" fill="rgba(7,94,89,0.09)"/>
        <polyline points="${polyPts}" fill="none" stroke="#075E59" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
      </svg>`;

    // Strengths & Focus subjects
    const sortedSubj = [...r.subjects].sort((a, b) => (b.annual.totalPct || 0) - (a.annual.totalPct || 0));
    const strengths = sortedSubj.slice(0, 2);
    const focusSubjs = [...sortedSubj].reverse().slice(0, 2);

    // Annual tier
    const annTier = getTier(r.annualTotal.pct || 0);
    const annMeta = tierMeta(annTier);

    // Attendance months summary
    const attMonthsEntered = CCE.MONTHS.filter((m) => CCE.toNumOrNull(state.workingDays[m.key]) > 0).length;

    const studentOptions = state.students.map((s) =>
      `<option value="${esc(s.rollNo)}" ${String(s.rollNo) === String(stu.rollNo) ? 'selected' : ''}>Roll #${esc(s.rollNo)} — ${esc(s.name)} (${s.sex === 'G' ? 'Girl' : 'Boy'})</option>`
    ).join('');

    container.innerHTML = `
      <div class="report-toolbar no-print">
        <div class="toolbar-group">
          <button class="btn btn-sm" id="btnSdPrevStu" type="button" ${idx === 0 ? 'disabled' : ''}>← Prev</button>
          <select class="student-select sd-stu-select" id="sdStudentSelect" aria-label="Select student for dashboard">
            ${studentOptions}
          </select>
          <button class="btn btn-sm" id="btnSdNextStu" type="button" ${idx === state.students.length - 1 ? 'disabled' : ''}>Next →</button>
        </div>
        <div class="toolbar-group">
          <button class="btn btn-sm" id="btnSdOpenCard" type="button">Official Report Card</button>
          <button class="btn btn-sm btn-primary" id="btnSdPrintPdf" type="button" title="Print or Save as A4 Portrait PDF">Download PDF (A4 Portrait)</button>
        </div>
      </div>

      <div class="sd-print-sheet sd-profile-sheet">
        <!-- Print-only Official School Header -->
        <div class="sd-print-header">
          <div class="gc-header-row">
            <div class="gc-logo-slot">${sch.tgLogo ? `<img class="gc-logo-img" src="${sch.tgLogo}" alt="Telangana Logo" />` : ''}</div>
            <div class="gc-header-text">
              <div class="sd-ph-school">${esc(sch.name)}</div>
              <div class="sd-ph-sub">${esc(sch.location)} · INDIVIDUAL STUDENT PROGRESS DASHBOARD · ACADEMIC YEAR ${esc(sch.academicYear)}</div>
            </div>
            <div class="gc-logo-slot">${sch.schoolLogo ? `<img class="gc-logo-img" src="${sch.schoolLogo}" alt="School Logo" />` : ''}</div>
          </div>
        </div>

        <!-- Student Profile Hero -->
        <div class="sd-hero">
          <div class="sd-hero-left">
            <div class="sd-avatar">${esc(initialsOf(stu.name))}</div>
            <div>
              <div class="sd-hero-eyebrow">Roll No #${esc(stu.rollNo)} · Class ${esc(normCls)} - ${esc(sch.section)} · ${stu.sex === 'G' ? 'Girl' : 'Boy'}</div>
              <h2 class="sd-hero-name">${esc(stu.name)}</h2>
              <p class="sd-hero-meta">${stu.fatherName ? `Father: <strong>${esc(stu.fatherName)}</strong> · ` : ''}${activeSubjs.length} Core Subjects · Academic Year ${esc(sch.academicYear)}</p>
            </div>
          </div>
          <div class="sd-hero-right">
            <span class="sd-tier-badge ${annMeta.cls}">${esc(annMeta.label)}</span>
            <div class="sd-hero-grade">${r.annualTotal.grade || '—'} <span>GP ${r.annualTotal.avgSubjectGpa !== null ? r.annualTotal.avgSubjectGpa.toFixed(1) : '—'}</span></div>
          </div>
        </div>

        <!-- 4 Highlight KPI Cards -->
        <div class="sd-kpi-grid">
          <div class="kpi-card tone-teal">
            <div class="kpi-label">Annual Total (600M)</div>
            <div class="kpi-value">${fmtNum(r.annualTotal.total)}</div>
            <div class="kpi-bar"><span style="width:${Math.min(100, r.annualTotal.pct || 0).toFixed(1)}%;"></span></div>
            <div class="kpi-sub">${r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '—'} overall score</div>
          </div>
          <div class="kpi-card success">
            <div class="kpi-label">Overall Grade</div>
            <div class="kpi-value">${r.annualTotal.grade || '—'}</div>
            <div class="kpi-sub">Subject Avg GP: ${r.annualTotal.avgSubjectGpa !== null ? r.annualTotal.avgSubjectGpa.toFixed(2) : '—'} / 10</div>
          </div>
          <div class="kpi-card accent">
            <div class="kpi-label">Class Rank</div>
            <div class="kpi-value">#${rank}</div>
            <div class="kpi-sub">Out of ${state.students.length} students</div>
          </div>
          <div class="kpi-card tone-navy">
            <div class="kpi-label">Attendance</div>
            <div class="kpi-value">${r.attendance.pctRounded}%</div>
            <div class="kpi-bar is-emerald"><span style="width:${Math.min(100, r.attendance.pctExact || 0).toFixed(1)}%;"></span></div>
            <div class="kpi-sub">${r.attendance.totalPresent} / ${r.attendance.totalWorkingDays} days (${attMonthsEntered} mo)</div>
          </div>
        </div>

        <!-- Charts Row -->
        <div class="sd-charts-grid">
          <div class="card sd-subcard">
            <div class="card-header">
              <div>
                <h3>Subject-Wise Performance (%)</h3>
                <p>Term 1 (SA I + FAs) vs Annual (SA II + 4 FAs)</p>
              </div>
            </div>
            <div class="card-body">
              <div class="chart-legend">
                <span><i class="legend-dot" style="background:#9bc2bc;"></i>Term 1</span>
                <span><i class="legend-dot" style="background:#075E59;"></i>Annual</span>
              </div>
              ${subjectChartSvg}
            </div>
          </div>

          <div class="card sd-subcard">
            <div class="card-header">
              <div>
                <h3>Exam-by-Exam Progress Trend</h3>
                <p>FA I → SA II progression (dashed lines: ${prefs.highMin}% / ${prefs.medMin}%)</p>
              </div>
            </div>
            <div class="card-body">
              <div class="chart-legend">
                <span><i class="legend-dot" style="background:#13866F;"></i>High (≥${prefs.highMin}%)</span>
                <span><i class="legend-dot" style="background:#E5A52B;"></i>Medium (${prefs.medMin}–${prefs.highMin - 1}%)</span>
                <span><i class="legend-dot" style="background:#b42318;"></i>Slow (&lt;${prefs.medMin}%)</span>
              </div>
              ${trendChartSvg}
            </div>
          </div>
        </div>

        <!-- Exam-Wise Learner Group Strip + Strengths / Focus -->
        <div class="sd-insights-grid">
          <div class="card sd-subcard">
            <div class="card-header"><div><h3>Learner Group Across Every Exam</h3></div></div>
            <div class="card-body">
              <div class="sd-exam-pills">
                ${examPoints.map((pt) => {
                  const tm = tierMeta(pt.tier);
                  return `<div class="sd-exam-pill ${tm.cls}">
                    <strong>${esc(pt.ex.label)}</strong>
                    <span>${pt.pct.toFixed(1)}% · ${esc(tm.short)}</span>
                  </div>`;
                }).join('')}
              </div>
            </div>
          </div>

          <div class="card sd-subcard">
            <div class="card-header"><div><h3>Strengths &amp; Focus Areas</h3></div></div>
            <div class="card-body">
              <div class="sd-sf-row">
                <span class="sd-sf-label">Strongest Subjects:</span>
                <div class="sd-sf-tags">
                  ${strengths.map((s) => `<span class="sd-tag is-strong">${esc(s.subject.name)}: ${(s.annual.totalPct || 0).toFixed(0)}%</span>`).join('')}
                </div>
              </div>
              <div class="sd-sf-row" style="margin-top:10px;">
                <span class="sd-sf-label">Needs More Focus:</span>
                <div class="sd-sf-tags">
                  ${focusSubjs.map((s) => `<span class="sd-tag is-focus">${esc(s.subject.name)}: ${(s.annual.totalPct || 0).toFixed(0)}%</span>`).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Subject-Wise Detailed Marks Table -->
        <div class="card sd-subcard">
          <div class="card-header"><div><h3>Exam-Wise Marks Breakdown</h3></div></div>
          <div class="card-body" style="padding:0; overflow-x:auto;">
            <table class="mini-table sd-marks-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th class="num">FA I</th>
                  <th class="num">FA II</th>
                  <th class="num">SA I</th>
                  <th class="num">FA III</th>
                  <th class="num">FA IV</th>
                  <th class="num">SA II</th>
                  <th class="num">Annual Total</th>
                  <th class="num">%</th>
                  <th>Grade</th>
                  <th class="num">GP</th>
                </tr>
              </thead>
              <tbody>
                ${r.subjects.map((sr) => `
                  <tr>
                    <td><strong>${esc(sr.subject.name)}</strong>${sr.subject.isSecondLang ? ' <span class="mini-tag">2L</span>' : ''} <small style="color:var(--ink-soft);">(${sr.subject.totalMax}M)</small></td>
                    <td class="num">${fmtNum(sr.fa.fa1.total)}</td>
                    <td class="num">${fmtNum(sr.fa.fa2.total)}</td>
                    <td class="num">${fmtNum(sr.term1.saMark)}</td>
                    <td class="num">${fmtNum(sr.fa.fa3.total)}</td>
                    <td class="num">${fmtNum(sr.fa.fa4.total)}</td>
                    <td class="num">${fmtNum(sr.annual.saMark)}</td>
                    <td class="num"><strong>${fmtNum(sr.annual.total)}</strong></td>
                    <td class="num">${sr.annual.totalPct !== null ? sr.annual.totalPct.toFixed(1) + '%' : '—'}</td>
                    <td>${gradeSpan(sr.annual.totalGrade)}</td>
                    <td class="num">${sr.annual.gp !== null ? sr.annual.gp : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr class="sd-tfoot-row">
                  <td><strong>GRAND TOTAL (600M)</strong></td>
                  <td class="num">${fmtNum(r.totals.fa1.total)}</td>
                  <td class="num">${fmtNum(r.totals.fa2.total)}</td>
                  <td class="num">${fmtNum(r.subjects.reduce((a, x) => a + (x.term1.saMark || 0), 0))}</td>
                  <td class="num">${fmtNum(r.totals.fa3.total)}</td>
                  <td class="num">${fmtNum(r.totals.fa4.total)}</td>
                  <td class="num">${fmtNum(r.subjects.reduce((a, x) => a + (x.annual.saMark || 0), 0))}</td>
                  <td class="num"><strong>${fmtNum(r.annualTotal.total)}</strong></td>
                  <td class="num"><strong>${r.annualTotal.pct !== null ? r.annualTotal.pct.toFixed(1) + '%' : '—'}</strong></td>
                  <td>${gradeSpan(r.annualTotal.grade)}</td>
                  <td class="num"><strong>${r.annualTotal.avgSubjectGpa !== null ? r.annualTotal.avgSubjectGpa.toFixed(1) : '—'}</strong></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <!-- Co-Curricular Summary -->
        <div class="sd-co-strip">
          ${r.coCurricular.rows.map((c) => `
            <div class="sd-co-item">
              <span class="sd-co-name">${esc(c.item.name)}</span>
              <strong>${fmtNum(c.total)}/100 ${gradeSpan(c.grade)}</strong>
            </div>
          `).join('')}
        </div>

        <!-- Signatures for A4 Portrait Print -->
        <div class="sd-print-signs">
          <div>PARENT SIGNATURE</div>
          <div>CLASS TEACHER</div>
          <div>HEADMASTER / PRINCIPAL</div>
        </div>
      </div>
    `;

    // Wire events
    container.querySelector('#sdStudentSelect').addEventListener('change', (e) => {
      selectedRoll = e.target.value;
      renderProfileView(state, container);
    });
    const prevBtn = container.querySelector('#btnSdPrevStu');
    if (prevBtn) prevBtn.addEventListener('click', () => {
      if (idx > 0) { selectedRoll = state.students[idx - 1].rollNo; renderProfileView(state, container); }
    });
    const nextBtn = container.querySelector('#btnSdNextStu');
    if (nextBtn) nextBtn.addEventListener('click', () => {
      if (idx < state.students.length - 1) { selectedRoll = state.students[idx + 1].rollNo; renderProfileView(state, container); }
    });
    container.querySelector('#btnSdOpenCard').addEventListener('click', () => {
      state.selectedRoll = stu.rollNo;
      if (global.CT_API && global.CT_API.saveAndRefresh) {
        const navBtn = document.querySelector('.nav-tab[data-view="report"]');
        if (navBtn) navBtn.click();
      }
    });
    container.querySelector('#btnSdPrintPdf').addEventListener('click', () => {
      document.body.classList.remove('printing-batch');
      if (global.setPrintOrientation) global.setPrintOrientation('portrait');
      window.print();
    });
  }

  function buildLearnerGroupSheetHTML(state, examKey, subjectId, options) {
    const CCE = global.CCE;
    const opts = options || {};
    const sch = state.school;
    const normCls = CCE.normalizeClassName(sch.className);
    const activeSubjs = CCE.getSubjectsForClass(normCls);
    const examMeta = EXAMS.find((e) => e.key === examKey) || EXAMS[0];
    const isAll = !subjectId || subjectId === 'all';
    const subjObj = isAll ? null : activeSubjs.find((s) => s.id === subjectId);
    const scopeLabel = isAll ? `ALL SUBJECTS (${activeSubjs.length} Core)` : `${subjObj ? subjObj.name : subjectId}${subjObj && subjObj.isSecondLang ? ' (2L)' : ''}`;

    const { reports } = buildAllReports(state);
    const rows = reports.map((r) => {
      const m = getStudentExamMetric(r, examKey, isAll ? 'all' : subjectId);
      const tier = getTier(m.pct);
      return {
        student: r.student,
        total: m.total,
        max: m.max,
        pct: m.pct,
        grade: m.grade,
        hasAny: m.hasAny,
        weakest: m.weakest,
        tier
      };
    });

    const high = rows.filter((x) => x.tier === 'high').sort((a, b) => b.pct - a.pct);
    const medium = rows.filter((x) => x.tier === 'medium').sort((a, b) => b.pct - a.pct);
    // Sort slow learners lowest first so remedial priority is at the top!
    const slow = rows.filter((x) => x.tier === 'slow').sort((a, b) => a.pct - b.pct);
    const totalN = rows.length;
    const pctOf = (n) => totalN ? ((n * 100) / totalN).toFixed(1) : '0.0';

    const renderGroupTable = (list, tierKey, title, subtitle) => {
      const tm = tierMeta(tierKey);
      const boys = list.filter((x) => x.student.sex === 'B').length;
      const girls = list.filter((x) => x.student.sex === 'G').length;
      return `
        <div class="lg-group-block ${tm.cls}">
          <div class="lg-group-head">
            <div>
              <strong>${esc(title)}</strong>
              <span class="lg-group-sub">${esc(subtitle)}</span>
            </div>
            <span class="lg-group-count">${list.length} Student${list.length === 1 ? '' : 's'} (${pctOf(list.length)}%) · ${boys}B / ${girls}G</span>
          </div>
          ${list.length === 0
            ? `<div class="lg-empty">No students in this group for ${esc(examMeta.label)}.</div>`
            : `<table class="lg-table">
                <thead>
                  <tr>
                    <th class="c-sl">S.No</th>
                    <th class="c-roll">Roll</th>
                    <th class="c-name">Student Name</th>
                    <th class="c-father">Father&apos;s Name</th>
                    <th class="c-sex">B/G</th>
                    <th class="c-num">Marks</th>
                    <th class="c-num">%</th>
                    <th class="c-gr">Grade</th>
                    <th class="c-note">${tierKey === 'slow' ? 'Remedial Focus' : 'Performance Note'}</th>
                  </tr>
                </thead>
                <tbody>
                  ${list.map((item, i) => `
                    <tr class="clickable-lg-row" data-sd-open-roll="${esc(item.student.rollNo)}" title="Click to open ${esc(item.student.name)}'s Dashboard">
                      <td class="c-sl">${i + 1}</td>
                      <td class="c-roll"><strong>${esc(item.student.rollNo)}</strong></td>
                      <td class="c-name"><strong>${esc(item.student.name)}</strong></td>
                      <td class="c-father">${esc(item.student.fatherName || '—')}</td>
                      <td class="c-sex">${esc(item.student.sex || '—')}</td>
                      <td class="c-num">${fmtNum(item.total)} / ${item.max}</td>
                      <td class="c-num"><strong>${item.pct.toFixed(1)}%</strong></td>
                      <td class="c-gr">${gradeSpan(item.grade)}</td>
                      <td class="c-note">${tierKey === 'slow' ? `Focus: ${esc(item.weakest)}` : tierKey === 'high' ? 'Enrichment / Peer Mentor' : 'Guided Practice'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>`
          }
        </div>
      `;
    };

    return `
      <div class="sd-print-sheet lg-sheet ${opts.forBatch ? 'lg-batch-sheet' : ''}">
        <div class="lg-sheet-header">
          <div class="gc-header-row">
            <div class="gc-logo-slot">${sch.tgLogo ? `<img class="gc-logo-img" src="${sch.tgLogo}" alt="Telangana Logo" />` : ''}</div>
            <div class="gc-header-text">
              <div class="lg-sh-school">${esc(sch.name)}</div>
              <div class="lg-sh-loc">${esc(sch.location)} · ACADEMIC YEAR ${esc(sch.academicYear)}</div>
              <div class="lg-sh-title">STUDENT LEARNER GROUPS — ${esc(examMeta.full.toUpperCase())}</div>
            </div>
            <div class="gc-logo-slot">${sch.schoolLogo ? `<img class="gc-logo-img" src="${sch.schoolLogo}" alt="School Logo" />` : ''}</div>
          </div>
          <div class="lg-sh-meta">
            <span>Class: <strong>${esc(normCls)} - ${esc(sch.section)}</strong></span>
            <span>Scope: <strong>${esc(scopeLabel)}</strong></span>
            <span>Criteria: <strong>High ≥ ${prefs.highMin}%</strong> · <strong>Medium ${prefs.medMin}%–${(prefs.highMin - 0.1).toFixed(1)}%</strong> · <strong>Slow &lt; ${prefs.medMin}%</strong></span>
          </div>
        </div>

        <div class="lg-summary-strip">
          <div class="lg-sum-box"><span>Total Students</span><strong>${totalN}</strong></div>
          <div class="lg-sum-box tier-high"><span>High Performance (≥${prefs.highMin}%)</span><strong>${high.length} <small>(${pctOf(high.length)}%)</small></strong></div>
          <div class="lg-sum-box tier-medium"><span>Medium (${prefs.medMin}–${(prefs.highMin - 0.1).toFixed(1)}%)</span><strong>${medium.length} <small>(${pctOf(medium.length)}%)</small></strong></div>
          <div class="lg-sum-box tier-slow"><span>Slow Learners (&lt;${prefs.medMin}%)</span><strong>${slow.length} <small>(${pctOf(slow.length)}%)</small></strong></div>
        </div>

        ${renderGroupTable(high, 'high', '1. HIGH PERFORMANCE GROUP', `Score ≥ ${prefs.highMin}% · Ready for enrichment & peer mentoring`)}
        ${renderGroupTable(medium, 'medium', '2. MEDIUM PERFORMANCE GROUP', `Score ${prefs.medMin}% – ${(prefs.highMin - 0.1).toFixed(1)}% · Targeted practice to reach High tier`)}
        ${renderGroupTable(slow, 'slow', '3. SLOW LEARNERS GROUP (REMEDIAL FOCUS)', `Score < ${prefs.medMin}% · Listed lowest first for immediate support`)}

        <div class="sd-print-signs">
          <div>CLASS TEACHER${sch.classTeacher ? ` (${esc(sch.classTeacher)})` : ''}</div>
          <div>DATE: _______________</div>
          <div>HEADMASTER / PRINCIPAL${sch.principalName ? ` (${esc(sch.principalName)})` : ''}</div>
        </div>
      </div>
    `;
  }

  function renderGroupsView(state, container) {
    const CCE = global.CCE;
    const activeSubjs = CCE.getSubjectsForClass(state.school.className);
    if (selectedSubjectId !== 'all' && !activeSubjs.some((s) => s.id === selectedSubjectId)) {
      selectedSubjectId = 'all';
    }

    const examOptions = EXAMS.map((ex) =>
      `<option value="${ex.key}" ${ex.key === selectedExam ? 'selected' : ''}>${esc(ex.label)} — ${esc(ex.full)}</option>`
    ).join('');
    const subjOptions = `<option value="all" ${selectedSubjectId === 'all' ? 'selected' : ''}>All Subjects (Overall Exam %)</option>` +
      activeSubjs.map((s) =>
        `<option value="${esc(s.id)}" ${s.id === selectedSubjectId ? 'selected' : ''}>${esc(s.name)}${s.isSecondLang ? ' (2L)' : ''}</option>`
      ).join('');
    const highOpts = [90, 85, 80, 75, 70].map((v) => `<option value="${v}" ${prefs.highMin === v ? 'selected' : ''}>High ≥ ${v}%</option>`).join('');
    const medOpts = [65, 60, 55, 50, 45, 40, 35].filter((v) => v < prefs.highMin).map((v) => `<option value="${v}" ${prefs.medMin === v ? 'selected' : ''}>Medium ≥ ${v}%</option>`).join('');

    container.innerHTML = `
      <div class="report-toolbar lg-toolbar no-print">
        <div class="toolbar-group">
          <select id="lgExamSelect" class="student-select" style="min-width:190px;" aria-label="Select exam">${examOptions}</select>
          <select id="lgSubjectSelect" class="student-select" style="min-width:190px;" aria-label="Select subject filter">${subjOptions}</select>
          <select id="lgHighSelect" class="btn btn-sm" style="cursor:pointer;" title="Minimum percentage for High Performance">${highOpts}</select>
          <select id="lgMedSelect" class="btn btn-sm" style="cursor:pointer;" title="Minimum percentage for Medium Performance">${medOpts}</select>
        </div>
        <div class="toolbar-group">
          <button class="btn btn-sm" id="btnLgPrintOne" type="button" title="Save selected exam learner groups as A4 Portrait PDF">Download PDF (A4 Portrait)</button>
          <button class="btn btn-sm btn-primary" id="btnLgPrintAll" type="button" title="Save all 7 exams (FA I–IV, SA I–II, Annual) as A4 Portrait PDF">All 7 Exams PDF (Portrait)</button>
        </div>
      </div>

      ${state.students.length === 0
        ? `<div class="card"><div class="card-body" style="text-align:center; padding:36px;">No students loaded yet. Add students or upload Excel first.</div></div>`
        : `<div class="report-sheet-wrap lg-sheet-wrap">${buildLearnerGroupSheetHTML(state, selectedExam, selectedSubjectId, { forBatch: false })}</div>`
      }
    `;

    container.querySelector('#lgExamSelect').addEventListener('change', (e) => {
      selectedExam = e.target.value;
      renderGroupsView(state, container);
    });
    container.querySelector('#lgSubjectSelect').addEventListener('change', (e) => {
      selectedSubjectId = e.target.value;
      renderGroupsView(state, container);
    });
    container.querySelector('#lgHighSelect').addEventListener('change', (e) => {
      prefs.highMin = Number(e.target.value);
      if (prefs.medMin >= prefs.highMin) prefs.medMin = Math.max(35, prefs.highMin - 20);
      savePrefs();
      renderGroupsView(state, container);
    });
    container.querySelector('#lgMedSelect').addEventListener('change', (e) => {
      prefs.medMin = Number(e.target.value);
      savePrefs();
      renderGroupsView(state, container);
    });

    const btnOne = container.querySelector('#btnLgPrintOne');
    if (btnOne) btnOne.addEventListener('click', () => {
      document.body.classList.remove('printing-batch');
      if (global.setPrintOrientation) global.setPrintOrientation('portrait');
      window.print();
    });

    const btnAll = container.querySelector('#btnLgPrintAll');
    if (btnAll) btnAll.addEventListener('click', () => {
      const root = document.getElementById('batchPrintRoot');
      if (!root) return;
      root.innerHTML = EXAMS.map((ex) =>
        buildLearnerGroupSheetHTML(state, ex.key, selectedSubjectId, { forBatch: true })
      ).join('');
      document.body.classList.add('printing-batch');
      if (global.setPrintOrientation) global.setPrintOrientation('portrait');
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('printing-batch');
          root.innerHTML = '';
        }, 400);
      }, 120);
    });

    // Click any student row to open their individual dashboard
    container.querySelectorAll('[data-sd-open-roll]').forEach((row) => {
      row.addEventListener('click', () => {
        selectedRoll = row.dataset.sdOpenRoll;
        subView = 'profile';
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function render() {
    const mount = document.getElementById('studentDashRoot');
    if (!mount || !global.CT_API) return;
    const state = global.CT_API.getState();

    // Sync top subtab buttons
    document.querySelectorAll('[data-sd-subtab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sdSubtab === subView);
    });

    if (subView === 'groups') {
      renderGroupsView(state, mount);
    } else {
      renderProfileView(state, mount);
    }
  }

  function openStudent(rollNo) {
    selectedRoll = rollNo;
    subView = 'profile';
    const navBtn = document.querySelector('.nav-tab[data-view="student-dash"]');
    if (navBtn) navBtn.click();
  }

  function openGroups(examKey) {
    if (examKey) selectedExam = examKey;
    subView = 'groups';
    const navBtn = document.querySelector('.nav-tab[data-view="student-dash"]');
    if (navBtn) navBtn.click();
  }

  function bindOnce() {
    document.querySelectorAll('[data-sd-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subView = btn.dataset.sdSubtab;
        render();
      });
    });
  }

  bindOnce();

  global.StudentDash = {
    render,
    openStudent,
    openGroups
  };
})(window);
