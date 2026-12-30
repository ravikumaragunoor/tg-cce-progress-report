/* ==========================================================================
   Quick Entry — 5-Step Mobile-First Dropdown Wizard
   Exact order requested by user:
     1. Class / Subject Teacher
     2. Class with Subject (Subject Teacher) | Only Class (Class Teacher)
     3. Exam / Attendance
     4. Marks (Student dropdown + mark dropdowns)
     5. Save (Commits staged draft to storage & refreshes all views)
   ========================================================================== */
(function (global) {
  'use strict';

  const {
    CLASS_OPTIONS, CO_CURRICULAR, MONTHS, FA_KEYS, FA_LABELS, SA_LABELS,
    toNumOrNull, roundHalfUp, fmtMark, getFaGrade, getPctGrade, getGradeClass,
    getSubjectsForClass, normalizeClassName, isSixSubjectClass, buildMarkSelectOptions
  } = global.CCE;

  let qeRole = 'class';      // 'class' | 'subject'
  let qeExam = 'fa1';        // 'fa1'|'fa2'|'sa1'|'fa3'|'fa4'|'sa2'|'co'|'att'
  let qeSubjId = 'tel';      // selected subject id in CT FA/SA ('all' for all subjects)
  let qeCoId = 've';         // selected co-curricular id ('all' for all 4)
  let qeMonthKey = 'jun';    // selected attendance month ('all' for all 11)
  let qeStuKey = null;       // rollNo (CT) or stu.id (ST)
  let qeDraft = null;        // staged copy of current student's fields for chosen exam
  let qeDirty = false;       // true when user changed a mark before tapping Save

  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function gradeSpan(g) {
    if (!g) return '<span class="gr-badge grade-empty">—</span>';
    return `<span class="gr-badge ${getGradeClass(g)}">${esc(g)}</span>`;
  }

  function getCtState() { return global.CT_API ? global.CT_API.getState() : null; }
  function getStClasses() { return global.ST_API ? global.ST_API.getClasses() : []; }

  function getActiveStClass() {
    const classes = getStClasses();
    if (!classes.length) return null;
    const aid = global.ST_API.getActiveClassId();
    return classes.find((c) => c.id === aid) || classes[0];
  }

  function getStudentsForCurrent() {
    if (qeRole === 'class') {
      const st = getCtState();
      return st ? st.students : [];
    }
    const cls = getActiveStClass();
    return cls ? cls.students : [];
  }

  function findCurrentStudent() {
    const list = getStudentsForCurrent();
    if (!list.length) return null;
    if (qeRole === 'class') {
      let stu = list.find((s) => String(s.rollNo) === String(qeStuKey));
      if (!stu) { stu = list[0]; qeStuKey = String(stu.rollNo); }
      return stu;
    }
    let stu = list.find((s) => s.id === qeStuKey);
    if (!stu) { stu = list[0]; qeStuKey = stu.id; }
    return stu;
  }

  function loadDraftFromStudent() {
    qeDirty = false;
    const stu = findCurrentStudent();
    if (!stu) { qeDraft = null; return; }

    if (qeRole === 'class') {
      const st = getCtState();
      const subjList = getSubjectsForClass(st.school.className);
      if (FA_KEYS.includes(qeExam)) {
        const obj = {};
        subjList.forEach((s) => {
          const arr = stu[qeExam] && Array.isArray(stu[qeExam][s.id]) ? stu[qeExam][s.id] : [0, 0, 0, 0];
          obj[s.id] = [0, 1, 2, 3].map((i) => global.CCE.parseMarkOrAbsent(arr[i]) ?? 0);
        });
        qeDraft = { type: 'ct_fa', exam: qeExam, data: obj };
      } else if (qeExam === 'sa1' || qeExam === 'sa2') {
        const obj = {};
        subjList.forEach((s) => { obj[s.id] = global.CCE.parseMarkOrAbsent(stu[qeExam] ? stu[qeExam][s.id] : null) ?? 0; });
        qeDraft = { type: 'ct_sa', exam: qeExam, data: obj };
      } else if (qeExam === 'co') {
        const sa1 = {}, sa2 = {};
        CO_CURRICULAR.forEach((cc) => {
          sa1[cc.id] = global.CCE.parseMarkOrAbsent(stu.co && stu.co.sa1 ? stu.co.sa1[cc.id] : null) ?? 0;
          sa2[cc.id] = global.CCE.parseMarkOrAbsent(stu.co && stu.co.sa2 ? stu.co.sa2[cc.id] : null) ?? 0;
        });
        qeDraft = { type: 'ct_co', data: { sa1, sa2 } };
      } else if (qeExam === 'att') {
        const obj = {};
        MONTHS.forEach((m) => {
          const v = stu.attendance ? toNumOrNull(stu.attendance[m.key]) : null;
          obj[m.key] = v;
        });
        qeDraft = { type: 'ct_att', data: obj };
      }
    } else {
      if (FA_KEYS.includes(qeExam)) {
        const arr = Array.isArray(stu[qeExam]) ? stu[qeExam] : [0, 0, 0, 0];
        qeDraft = { type: 'st_fa', exam: qeExam, data: [0, 1, 2, 3].map((i) => toNumOrNull(arr[i]) ?? 0) };
      } else {
        const sk = qeExam === 'sa2' ? 'sa2' : 'sa1';
        qeDraft = { type: 'st_sa', exam: sk, data: toNumOrNull(stu[sk]) ?? 0 };
      }
    }
  }

  function commitDraft() {
    const stu = findCurrentStudent();
    if (!stu || !qeDraft) return false;

    if (qeRole === 'class') {
      const st = getCtState();
      if (qeDraft.type === 'ct_fa') {
        Object.keys(qeDraft.data).forEach((sid) => {
          stu[qeDraft.exam][sid] = qeDraft.data[sid].slice();
        });
      } else if (qeDraft.type === 'ct_sa') {
        Object.keys(qeDraft.data).forEach((sid) => {
          stu[qeDraft.exam][sid] = qeDraft.data[sid];
        });
      } else if (qeDraft.type === 'ct_co') {
        CO_CURRICULAR.forEach((cc) => {
          stu.co.sa1[cc.id] = qeDraft.data.sa1[cc.id];
          stu.co.sa2[cc.id] = qeDraft.data.sa2[cc.id];
        });
      } else if (qeDraft.type === 'ct_att') {
        MONTHS.forEach((m) => {
          stu.attendance[m.key] = qeDraft.data[m.key];
        });
      }
      st.selectedRoll = stu.rollNo;
      global.CT_API.saveAndRefresh();
      global.CT_API.showToast(`Saved ${qeExam.toUpperCase()} for Roll ${stu.rollNo} — ${stu.name}!`, 'success');
    } else {
      const cls = getActiveStClass();
      if (!cls) return false;
      if (qeDraft.type === 'st_fa') {
        stu[qeDraft.exam] = qeDraft.data.slice();
      } else if (qeDraft.type === 'st_sa') {
        stu[qeDraft.exam] = qeDraft.data;
      }
      global.ST_API.saveAndRefresh();
      global.ST_API.showToast(`Saved ${qeDraft.exam.toUpperCase()} (${cls.className} ${cls.section}) for Roll ${stu.rollNo} — ${stu.name}!`, 'success');
    }

    qeDirty = false;
    return true;
  }

  // ---------- Render Wizard (Exact 1 → 2 → 3 → 4 → 5 Order) ----------
  function renderWizard() {
    const body = document.getElementById('quickEntryBody');
    if (!body) return;

    const ctState = getCtState();
    const stClasses = getStClasses();
    const activeStCls = getActiveStClass();

    // Ensure valid exam for role
    if (qeRole === 'subject' && (qeExam === 'co' || qeExam === 'att')) qeExam = 'fa1';

    // Step 2 dropdown options
    let step2Html = '';
    if (qeRole === 'class') {
      const normCls = normalizeClassName(ctState.school.className);
      step2Html = `
        <select id="qeClassSelect" class="qe-select" aria-label="Select Class">
          ${CLASS_OPTIONS.map((c) => {
            const six = isSixSubjectClass(c);
            return `<option value="${c}" ${normCls === c ? 'selected' : ''}>Class ${c} – ${esc(ctState.school.section)} (${six ? '6 Core Subjects · No Bio' : '7 Core Subjects · PS & BS'})</option>`;
          }).join('')}
        </select>
      `;
    } else {
      step2Html = `
        <select id="qeClassSelect" class="qe-select" aria-label="Select Class with Subject">
          ${stClasses.map((c) => {
            const sc = global.ST_API.getScheme(c.className, c.subjectId);
            return `<option value="${esc(c.id)}" ${activeStCls && c.id === activeStCls.id ? 'selected' : ''}>${esc(sc.className)} ${esc(c.section)} — ${esc(sc.subjectName)} (${sc.faMax}M FA / ${sc.saMax}M SA${sc.isSecondLang ? ' · 2L' : ''})</option>`;
          }).join('')}
          <option value="__ADD_NEW__">+ Add New Class (Max 6)…</option>
        </select>
      `;
    }

    // Step 3 dropdown options
    const examOptions = qeRole === 'class'
      ? [
          { k: 'fa1', l: 'FA I (Formative Assessment 1)' },
          { k: 'fa2', l: 'FA II (Formative Assessment 2)' },
          { k: 'sa1', l: 'SA I (Summative Assessment 1)' },
          { k: 'fa3', l: 'FA III (Formative Assessment 3)' },
          { k: 'fa4', l: 'FA IV (Formative Assessment 4)' },
          { k: 'sa2', l: 'SA II (Annual Summative)' },
          { k: 'co',  l: 'Co-Curricular (SA I & SA II · 50M)' },
          { k: 'att', l: 'Attendance (JUN – APR)' }
        ]
      : [
          { k: 'fa1', l: 'FA I (Formative Assessment 1)' },
          { k: 'fa2', l: 'FA II (Formative Assessment 2)' },
          { k: 'sa1', l: 'SA I (Summative Assessment 1)' },
          { k: 'fa3', l: 'FA III (Formative Assessment 3)' },
          { k: 'fa4', l: 'FA IV (Formative Assessment 4)' },
          { k: 'sa2', l: 'SA II (Annual Summative)' }
        ];

    // Step 4: Student dropdown + Marks dropdowns
    const students = getStudentsForCurrent();
    const stu = findCurrentStudent();
    if (stu && !qeDraft) loadDraftFromStudent();
    const stuIdx = stu ? students.findIndex((s) => s === stu) : -1;

    let step4Inner = '';
    if (qeRole === 'subject' && !activeStCls) {
      step4Inner = `
        <div style="text-align:center; padding:18px; color:var(--ink-muted);">
          No Subject Teacher classes added yet. Choose <strong>+ Add New Class…</strong> in Step 2 above.
        </div>`;
    } else if (!stu) {
      step4Inner = `
        <div style="text-align:center; padding:18px; color:var(--ink-muted);">
          No students in this class yet. Add students in <strong>Student Details</strong> / <strong>ENTRY</strong> or load Demo Data.
        </div>`;
    } else {
      const stuSelect = `
        <div class="qe-stu-nav">
          <button type="button" class="btn btn-sm" id="btnQePrevStu" ${stuIdx <= 0 ? 'disabled' : ''}>←</button>
          <select id="qeStudentSelect" class="qe-select" aria-label="Select Student">
            ${students.map((s) => {
              const val = qeRole === 'class' ? s.rollNo : s.id;
              const isSel = s === stu;
              return `<option value="${esc(val)}" ${isSel ? 'selected' : ''}>Roll ${esc(s.rollNo ?? '?')} — ${esc(s.name)} (${esc(s.sex)})</option>`;
            }).join('')}
          </select>
          <button type="button" class="btn btn-sm" id="btnQeNextStu" ${stuIdx >= students.length - 1 ? 'disabled' : ''}>→</button>
        </div>
      `;
      step4Inner = stuSelect + buildStep4MarksHTML(stu, ctState, activeStCls);
    }

    const canSave = Boolean(stu && qeDraft);
    const hasNext = Boolean(stu && stuIdx < students.length - 1);

    body.innerHTML = `
      <!-- Step 1: Class / Subject Teacher -->
      <div class="qe-step-card">
        <div class="qe-step-head">
          <span class="qe-step-num">1</span>
          <span class="qe-step-label">Class / Subject Teacher</span>
        </div>
        <select id="qeRoleSelect" class="qe-select" aria-label="Select Teacher Role">
          <option value="class" ${qeRole === 'class' ? 'selected' : ''}>Class Teacher (All Subjects &amp; Attendance)</option>
          <option value="subject" ${qeRole === 'subject' ? 'selected' : ''}>Subject Teacher (Up to 6 Classes)</option>
        </select>
      </div>

      <!-- Step 2: Class (with Subject for Subject Teacher) -->
      <div class="qe-step-card">
        <div class="qe-step-head">
          <span class="qe-step-num">2</span>
          <span class="qe-step-label">${qeRole === 'class' ? 'Class' : 'Class with Subject'}</span>
          <span class="qe-step-meta">${qeRole === 'class' ? 'Only Class' : `${stClasses.length}/6 classes`}</span>
        </div>
        ${step2Html}
      </div>

      <!-- Step 3: Exam / Attendance -->
      <div class="qe-step-card">
        <div class="qe-step-head">
          <span class="qe-step-num">3</span>
          <span class="qe-step-label">${qeRole === 'class' ? 'Exam / Attendance' : 'Exam'}</span>
        </div>
        <select id="qeExamSelect" class="qe-select" aria-label="Select Exam or Attendance">
          ${examOptions.map((o) => `<option value="${o.k}" ${qeExam === o.k ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}
        </select>
      </div>

      <!-- Step 4: Marks -->
      <div class="qe-step-card">
        <div class="qe-step-head">
          <span class="qe-step-num">4</span>
          <span class="qe-step-label">${qeExam === 'att' ? 'Attendance Days' : 'Student & Marks'}</span>
          <span class="qe-step-meta" id="qeStep4Meta">${stu ? `Student ${stuIdx + 1} / ${students.length}` : ''}</span>
        </div>
        <div id="qeMarksArea">${step4Inner}</div>
      </div>

      <!-- Step 5: Save -->
      <div class="qe-step-card is-save-card">
        <div class="qe-step-head">
          <span class="qe-step-num">5</span>
          <span class="qe-step-label">Save</span>
          <span class="${qeDirty ? 'qe-dirty-pill' : 'qe-saved-pill'}" id="qeSaveStatus" style="margin-left:auto;">
            ${qeDirty ? 'Unsaved changes' : 'Saved ✓'}
          </span>
        </div>
        <div class="qe-save-actions">
          <button type="button" class="btn btn-primary" id="btnQeSave" ${canSave ? '' : 'disabled'}>✓ Save Entry</button>
          <button type="button" class="btn btn-accent" id="btnQeSaveNext" ${canSave && hasNext ? '' : 'disabled'}>Save &amp; Next Student →</button>
        </div>
      </div>
    `;
  }

  function buildStep4MarksHTML(stu, ctState, activeStCls) {
    if (!qeDraft) return '';

    if (qeDraft.type === 'ct_fa') {
      const subjList = getSubjectsForClass(ctState.school.className);
      if (qeSubjId !== 'all' && !subjList.some((s) => s.id === qeSubjId)) qeSubjId = subjList[0].id;
      const visible = qeSubjId === 'all' ? subjList : subjList.filter((s) => s.id === qeSubjId);

      const subjSelectHtml = `
        <div style="margin-bottom:10px;">
          <label for="qeSubjectSelect" style="display:block; font-size:10.5px; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.4px; margin-bottom:4px;">Subject</label>
          <select id="qeSubjectSelect" class="qe-select" aria-label="Select Subject">
            ${subjList.map((s) => `<option value="${s.id}" ${qeSubjId === s.id ? 'selected' : ''}>${esc(s.name)}${s.isSecondLang ? ' (2L)' : ''} — ${s.faMax}M FA (${s.faToolMax}×4)</option>`).join('')}
            <option value="all" ${qeSubjId === 'all' ? 'selected' : ''}>— Show All ${subjList.length} Subjects —</option>
          </select>
        </div>
      `;

      return subjSelectHtml + visible.map((subj) => {
        const arr = qeDraft.data[subj.id];
        const sum = roundHalfUp(arr.reduce((a, b) => a + (Number(b) || 0), 0));
        const gr = getFaGrade(sum, subj.scale, subj.isSecondLang);
        return `
          <div class="qe-mark-block">
            <div class="qe-mark-block-hdr">
              <span>${esc(subj.name)}${subj.isSecondLang ? ' <span class="badge badge-info" style="font-size:9.5px;">2L</span>' : ''} <span style="color:var(--ink-muted); font-weight:600;">(/${subj.faMax}M)</span></span>
              <span id="qe_tot_${subj.id}">${fmtMark(sum)}/${subj.faMax} · ${gradeSpan(gr)}</span>
            </div>
            <div class="qe-tools-grid">
              ${[0, 1, 2, 3].map((ti) => `
                <div class="qe-tool-box">
                  <label>T${ti + 1} (/${subj.faToolMax})</label>
                  <select class="qe-select" data-qe-ctfa="${subj.id}" data-qe-tool="${ti}">
                    ${buildMarkSelectOptions(subj.faToolMax, 0.25, arr[ti], false)}
                  </select>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }).join('');
    }

    if (qeDraft.type === 'ct_sa') {
      const subjList = getSubjectsForClass(ctState.school.className);
      if (qeSubjId !== 'all' && !subjList.some((s) => s.id === qeSubjId)) qeSubjId = subjList[0].id;
      const visible = qeSubjId === 'all' ? subjList : subjList.filter((s) => s.id === qeSubjId);
      const isSa1 = qeDraft.exam === 'sa1';

      const subjSelectHtml = `
        <div style="margin-bottom:10px;">
          <label for="qeSubjectSelect" style="display:block; font-size:10.5px; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.4px; margin-bottom:4px;">Subject</label>
          <select id="qeSubjectSelect" class="qe-select" aria-label="Select Subject">
            ${subjList.map((s) => `<option value="${s.id}" ${qeSubjId === s.id ? 'selected' : ''}>${esc(s.name)}${s.isSecondLang ? ' (2L)' : ''} — ${s.saMax}M SA (${s.totalMax}M Total)</option>`).join('')}
            <option value="all" ${qeSubjId === 'all' ? 'selected' : ''}>— Show All ${subjList.length} Subjects —</option>
          </select>
        </div>
      `;

      return subjSelectHtml + visible.map((subj) => {
        const val = qeDraft.data[subj.id];
        const faSum = (fk) => (stu[fk] && Array.isArray(stu[fk][subj.id]) ? stu[fk][subj.id].reduce((a, b) => a + (toNumOrNull(b) || 0), 0) : 0);
        const faAvg = isSa1
          ? roundHalfUp((faSum('fa1') + faSum('fa2')) / 2)
          : roundHalfUp((faSum('fa1') + faSum('fa2') + faSum('fa3') + faSum('fa4')) / 4);
        const tot = faAvg + (Number(val) || 0);
        const gr = getPctGrade((tot * 100) / subj.totalMax, subj.isSecondLang);
        return `
          <div class="qe-mark-block">
            <div class="qe-sa-row">
              <div>
                <div style="font-size:12.5px; font-weight:800;">${esc(subj.name)}${subj.isSecondLang ? ' <span class="badge badge-info" style="font-size:9.5px;">2L</span>' : ''}</div>
                <div style="font-size:11px; color:var(--ink-muted);">FA Avg: ${fmtMark(faAvg)} + ${SA_LABELS[qeDraft.exam]} (/${subj.saMax})</div>
              </div>
              <select class="qe-select" data-qe-ctsa="${subj.id}">
                ${buildMarkSelectOptions(subj.saMax, 1, val, false)}
              </select>
              <div class="qe-live-tag" id="qe_satot_${subj.id}" style="font-weight:800; font-size:12.5px; color:var(--primary); white-space:nowrap;">
                ${fmtMark(tot)}/${subj.totalMax} ${gradeSpan(gr)}
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    if (qeDraft.type === 'ct_co') {
      const visible = qeCoId === 'all' ? CO_CURRICULAR : CO_CURRICULAR.filter((cc) => cc.id === qeCoId);
      const coSelectHtml = `
        <div style="margin-bottom:10px;">
          <label for="qeCoSelect" style="display:block; font-size:10.5px; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.4px; margin-bottom:4px;">Co-Curricular Subject</label>
          <select id="qeCoSelect" class="qe-select" aria-label="Select Co-Curricular Subject">
            ${CO_CURRICULAR.map((cc) => `<option value="${cc.id}" ${qeCoId === cc.id ? 'selected' : ''}>${esc(cc.name)} (50M each term)</option>`).join('')}
            <option value="all" ${qeCoId === 'all' ? 'selected' : ''}>— Show All 4 Activities —</option>
          </select>
        </div>
      `;

      return coSelectHtml + visible.map((cc) => {
        const v1 = qeDraft.data.sa1[cc.id];
        const v2 = qeDraft.data.sa2[cc.id];
        const tot = v1 + v2;
        const gr = getPctGrade((tot * 100) / 100);
        return `
          <div class="qe-mark-block">
            <div class="qe-mark-block-hdr">
              <span>${esc(cc.name)}</span>
              <span id="qe_cotot_${cc.id}">${fmtMark(tot)}/100 · ${gradeSpan(gr)}</span>
            </div>
            <div class="qe-tools-grid" style="grid-template-columns: 1fr 1fr;">
              <div class="qe-tool-box">
                <label>SA I (/50)</label>
                <select class="qe-select" data-qe-co="sa1" data-qe-cc="${cc.id}">${buildMarkSelectOptions(50, 1, v1, false)}</select>
              </div>
              <div class="qe-tool-box">
                <label>SA II (/50)</label>
                <select class="qe-select" data-qe-co="sa2" data-qe-cc="${cc.id}">${buildMarkSelectOptions(50, 1, v2, false)}</select>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    if (qeDraft.type === 'ct_att') {
      const totalWd = MONTHS.reduce((a, m) => a + (toNumOrNull(ctState.workingDays[m.key]) || 0), 0);
      const totalP = MONTHS.reduce((a, m) => a + (toNumOrNull(qeDraft.data[m.key]) || 0), 0);
      const pct = totalWd > 0 ? Math.round((totalP * 100) / totalWd) : 0;
      const visible = qeMonthKey === 'all' ? MONTHS : MONTHS.filter((m) => m.key === qeMonthKey);
      const monthSelectHtml = `
        <div style="margin-bottom:10px;">
          <label for="qeMonthSelect" style="display:block; font-size:10.5px; font-weight:800; color:var(--primary); text-transform:uppercase; letter-spacing:0.4px; margin-bottom:4px;">Month</label>
          <select id="qeMonthSelect" class="qe-select" aria-label="Select Month">
            ${MONTHS.map((m) => {
              const wd = toNumOrNull(ctState.workingDays[m.key]) || 0;
              return `<option value="${m.key}" ${qeMonthKey === m.key ? 'selected' : ''}>${m.full} (${m.label} · ${wd} working days)</option>`;
            }).join('')}
            <option value="all" ${qeMonthKey === 'all' ? 'selected' : ''}>— Show All 11 Months —</option>
          </select>
        </div>
      `;

      return monthSelectHtml + `
        <div class="qe-mark-block">
          <div class="qe-mark-block-hdr">
            <span>Days Present</span>
            <span id="qe_atttot">${fmtMark(totalP)} / ${totalWd} days (${pct}%)</span>
          </div>
          <div class="qe-tools-grid" style="grid-template-columns: ${qeMonthKey === 'all' ? 'repeat(auto-fill, minmax(96px, 1fr))' : '1fr'};">
            ${visible.map((m) => {
              const wd = toNumOrNull(ctState.workingDays[m.key]) || 0;
              return `
                <div class="qe-tool-box">
                  <label>${m.label} (/${wd})</label>
                  <select class="qe-select" data-qe-att="${m.key}">${buildMarkSelectOptions(wd, 1, qeDraft.data[m.key], true)}</select>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (qeDraft.type === 'st_fa') {
      const sc = global.ST_API.getScheme(activeStCls.className, activeStCls.subjectId);
      const arr = qeDraft.data;
      const sum = roundHalfUp(arr.reduce((a, b) => a + (Number(b) || 0), 0));
      const gr = getFaGrade(sum, sc.scale, sc.isSecondLang);
      const labels = ['OBS', 'WRT', 'PRJ', 'SLP'];
      return `
        <div class="qe-mark-block">
          <div class="qe-mark-block-hdr">
            <span>${esc(sc.subjectName)}${sc.isSecondLang ? ' (2L)' : ''} — ${FA_LABELS[qeDraft.exam]}</span>
            <span id="qe_stfatot">${fmtMark(sum)}/${sc.faMax} · ${gradeSpan(gr)}</span>
          </div>
          <div class="qe-tools-grid">
            ${[0, 1, 2, 3].map((ti) => `
              <div class="qe-tool-box">
                <label>${labels[ti]} (/${sc.faToolMax})</label>
                <select class="qe-select" data-qe-stfa="${ti}">${buildMarkSelectOptions(sc.faToolMax, 0.25, arr[ti], false)}</select>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (qeDraft.type === 'st_sa') {
      const sc = global.ST_API.getScheme(activeStCls.className, activeStCls.subjectId);
      const computed = global.ST_API.computeStStudent(stu, sc)[qeDraft.exam];
      const tot = computed.faAvg + (Number(qeDraft.data) || 0);
      const pct = (tot * 100) / sc.totalMax;
      const gr = getPctGrade(pct, sc.isSecondLang);
      return `
        <div class="qe-mark-block">
          <div class="qe-sa-row">
            <div>
              <div style="font-size:13px; font-weight:800;">${esc(sc.subjectName)}${sc.isSecondLang ? ' (2L)' : ''} — ${SA_LABELS[qeDraft.exam]}</div>
              <div style="font-size:11.5px; color:var(--ink-muted);">${qeDraft.exam === 'sa1' ? 'FA 1+2 Avg' : '4 FA Avg'}: ${fmtMark(computed.faAvg)} + ${SA_LABELS[qeDraft.exam]} (/${sc.saMax})</div>
            </div>
            <select class="qe-select" data-qe-stsa="1">${buildMarkSelectOptions(sc.saMax, 1, qeDraft.data, false)}</select>
            <div class="qe-live-tag" id="qe_stsatot" style="font-weight:800; font-size:13px; color:var(--primary); white-space:nowrap;">
              ${fmtMark(tot)}/${sc.totalMax} (${pct.toFixed(1)}%) ${gradeSpan(gr)}
            </div>
          </div>
        </div>
      `;
    }
    return '';
  }

  function markDirty() {
    qeDirty = true;
    const st = document.getElementById('qeSaveStatus');
    if (st) {
      st.className = 'qe-dirty-pill';
      st.textContent = 'Unsaved changes';
    }
  }

  function openQuickEntry() {
    qeRole = document.body.classList.contains('mode-subject') ? 'subject' : 'class';
    qeStuKey = null;
    loadDraftFromStudent();
    document.body.classList.add('mode-quick-entry');
    renderWizard();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function closeQuickEntry() {
    document.body.classList.remove('mode-quick-entry');
    if (global.SubjectTeacher) global.SubjectTeacher.refresh();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    const openBtn = document.getElementById('btnOpenQuickEntry');
    if (openBtn) openBtn.addEventListener('click', openQuickEntry);
    const closeBtn = document.getElementById('btnCloseQuickEntry');
    if (closeBtn) closeBtn.addEventListener('click', closeQuickEntry);

    const body = document.getElementById('quickEntryBody');
    if (!body) return;

    body.addEventListener('change', (e) => {
      const el = e.target;

      // Step 1: Role
      if (el.id === 'qeRoleSelect') {
        qeRole = el.value;
        qeStuKey = null;
        if (qeRole === 'subject' && (qeExam === 'co' || qeExam === 'att')) qeExam = 'fa1';
        loadDraftFromStudent();
        renderWizard();
        return;
      }

      // Step 2: Class / Class with Subject
      if (el.id === 'qeClassSelect') {
        if (qeRole === 'class') {
          global.CT_API.setClassName(el.value);
          loadDraftFromStudent();
          renderWizard();
        } else if (el.value === '__ADD_NEW__') {
          closeQuickEntry();
          global.SubjectTeacher.setMode('subject');
          global.ST_API.openAddClassModal();
        } else {
          global.ST_API.setActiveClassId(el.value);
          qeStuKey = null;
          loadDraftFromStudent();
          renderWizard();
        }
        return;
      }

      // Step 3: Exam / Attendance
      if (el.id === 'qeExamSelect') {
        qeExam = el.value;
        loadDraftFromStudent();
        renderWizard();
        return;
      }

      // Step 4: Student switcher
      if (el.id === 'qeStudentSelect') {
        qeStuKey = el.value;
        loadDraftFromStudent();
        renderWizard();
        return;
      }

      // Step 4: Subject / Co-Curricular / Month dropdown filter (keeps staged draft!)
      if (el.id === 'qeSubjectSelect') {
        qeSubjId = el.value;
        renderWizard();
        return;
      }
      if (el.id === 'qeCoSelect') {
        qeCoId = el.value;
        renderWizard();
        return;
      }
      if (el.id === 'qeMonthSelect') {
        qeMonthKey = el.value;
        renderWizard();
        return;
      }

      // Step 4: Live mark dropdown edits (staged in draft!)
      const stu = findCurrentStudent();
      const ctState = getCtState();
      const activeStCls = getActiveStClass();
      if (!stu || !qeDraft) return;

      if (el.dataset.qeCtfa) {
        const sid = el.dataset.qeCtfa;
        const ti = Number(el.dataset.qeTool);
        const parsed = global.CCE.parseMarkOrAbsent(el.value);
        qeDraft.data[sid][ti] = parsed === null ? 0 : parsed;
        const subj = getSubjectsForClass(ctState.school.className).find((s) => s.id === sid);
        const sum = roundHalfUp(qeDraft.data[sid].reduce((a, b) => a + (toNumOrNull(b) || 0), 0));
        const allAb = qeDraft.data[sid].every((x) => global.CCE.isAbsentVal(x));
        const gr = allAb ? 'E' : getFaGrade(sum, subj.scale, subj.isSecondLang);
        const tEl = document.getElementById(`qe_tot_${sid}`);
        if (tEl) tEl.innerHTML = allAb ? `<strong class="absent-mark">A</strong> · ${gradeSpan('E')}` : `${fmtMark(sum)}/${subj.faMax} · ${gradeSpan(gr)}`;
        markDirty();
      } else if (el.dataset.qeCtsa) {
        const sid = el.dataset.qeCtsa;
        const parsed = global.CCE.parseMarkOrAbsent(el.value);
        const isAb = global.CCE.isAbsentVal(parsed);
        const val = isAb ? 0 : (parsed ?? 0);
        qeDraft.data[sid] = isAb ? 'A' : val;
        const subj = getSubjectsForClass(ctState.school.className).find((s) => s.id === sid);
        const faSum = (fk) => (stu[fk] && Array.isArray(stu[fk][sid]) ? stu[fk][sid].reduce((a, b) => a + (toNumOrNull(b) || 0), 0) : 0);
        const faAvg = qeDraft.exam === 'sa1'
          ? roundHalfUp((faSum('fa1') + faSum('fa2')) / 2)
          : roundHalfUp((faSum('fa1') + faSum('fa2') + faSum('fa3') + faSum('fa4')) / 4);
        const tot = faAvg + val;
        const gr = isAb ? 'E' : getPctGrade((tot * 100) / subj.totalMax, subj.isSecondLang);
        const tEl = document.getElementById(`qe_satot_${sid}`);
        if (tEl) tEl.innerHTML = isAb ? `<strong class="absent-mark">A</strong> (${fmtMark(tot)}/${subj.totalMax}) ${gradeSpan('E')}` : `${fmtMark(tot)}/${subj.totalMax} ${gradeSpan(gr)}`;
        markDirty();
      } else if (el.dataset.qeCo) {
        const sk = el.dataset.qeCo;
        const ccId = el.dataset.qeCc;
        const parsed = global.CCE.parseMarkOrAbsent(el.value);
        qeDraft.data[sk][ccId] = parsed === null ? 0 : parsed;
        const tot = (toNumOrNull(qeDraft.data.sa1[ccId]) || 0) + (toNumOrNull(qeDraft.data.sa2[ccId]) || 0);
        const gr = getPctGrade((tot * 100) / 100);
        const tEl = document.getElementById(`qe_cotot_${ccId}`);
        if (tEl) tEl.innerHTML = `${fmtMark(tot)}/100 · ${gradeSpan(gr)}`;
        markDirty();
      } else if (el.dataset.qeAtt) {
        const mk = el.dataset.qeAtt;
        qeDraft.data[mk] = toNumOrNull(el.value);
        const totalWd = MONTHS.reduce((a, m) => a + (toNumOrNull(ctState.workingDays[m.key]) || 0), 0);
        const totalP = MONTHS.reduce((a, m) => a + (toNumOrNull(qeDraft.data[m.key]) || 0), 0);
        const pct = totalWd > 0 ? Math.round((totalP * 100) / totalWd) : 0;
        const tEl = document.getElementById('qe_atttot');
        if (tEl) tEl.textContent = `${fmtMark(totalP)} / ${totalWd} days (${pct}%)`;
        markDirty();
      } else if (el.dataset.qeStfa !== undefined) {
        const ti = Number(el.dataset.qeStfa);
        const parsed = global.CCE.parseMarkOrAbsent(el.value);
        qeDraft.data[ti] = parsed === null ? 0 : parsed;
        const sc = global.ST_API.getScheme(activeStCls.className, activeStCls.subjectId);
        const sum = roundHalfUp(qeDraft.data.reduce((a, b) => a + (toNumOrNull(b) || 0), 0));
        const allAb = qeDraft.data.every((x) => global.CCE.isAbsentVal(x));
        const gr = allAb ? 'E' : getFaGrade(sum, sc.scale, sc.isSecondLang);
        const tEl = document.getElementById('qe_stfatot');
        if (tEl) tEl.innerHTML = allAb ? `<strong class="absent-mark">A</strong> · ${gradeSpan('E')}` : `${fmtMark(sum)}/${sc.faMax} · ${gradeSpan(gr)}`;
        markDirty();
      } else if (el.dataset.qeStsa) {
        const parsed = global.CCE.parseMarkOrAbsent(el.value);
        const isAb = global.CCE.isAbsentVal(parsed);
        const val = isAb ? 0 : (parsed ?? 0);
        qeDraft.data = isAb ? 'A' : val;
        const sc = global.ST_API.getScheme(activeStCls.className, activeStCls.subjectId);
        const computed = global.ST_API.computeStStudent(stu, sc)[qeDraft.exam];
        const tot = computed.faAvg + val;
        const pct = (tot * 100) / sc.totalMax;
        const gr = isAb ? 'E' : getPctGrade(pct, sc.isSecondLang);
        const tEl = document.getElementById('qe_stsatot');
        if (tEl) tEl.innerHTML = isAb ? `<strong class="absent-mark">A</strong> (${fmtMark(tot)}/${sc.totalMax}) ${gradeSpan('E')}` : `${fmtMark(tot)}/${sc.totalMax} (${pct.toFixed(1)}%) ${gradeSpan(gr)}`;
        if (tEl) tEl.innerHTML = `${fmtMark(tot)}/${sc.totalMax} (${pct.toFixed(1)}%) ${gradeSpan(gr)}`;
        markDirty();
      }
    });

    body.addEventListener('click', (e) => {
      const students = getStudentsForCurrent();
      const stu = findCurrentStudent();
      const idx = stu ? students.findIndex((s) => s === stu) : -1;

      if (e.target.id === 'btnQePrevStu' && idx > 0) {
        const prev = students[idx - 1];
        qeStuKey = qeRole === 'class' ? String(prev.rollNo) : prev.id;
        loadDraftFromStudent();
        renderWizard();
      } else if (e.target.id === 'btnQeNextStu' && idx >= 0 && idx < students.length - 1) {
        const next = students[idx + 1];
        qeStuKey = qeRole === 'class' ? String(next.rollNo) : next.id;
        loadDraftFromStudent();
        renderWizard();
      } else if (e.target.id === 'btnQeSave') {
        if (commitDraft()) renderWizard();
      } else if (e.target.id === 'btnQeSaveNext') {
        if (commitDraft() && idx >= 0 && idx < students.length - 1) {
          const next = students[idx + 1];
          qeStuKey = qeRole === 'class' ? String(next.rollNo) : next.id;
          loadDraftFromStudent();
          renderWizard();
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    });

    // Exit Quick Entry cleanly if user switches header mode pill
    document.querySelectorAll('#appModeSwitch .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (document.body.classList.contains('mode-quick-entry')) {
          document.body.classList.remove('mode-quick-entry');
        }
      });
    });
  }

  bindEvents();
  global.QuickEntry = { open: openQuickEntry, close: closeQuickEntry };
})(window);
