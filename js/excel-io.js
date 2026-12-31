/* ==========================================================================
   Excel Import / Export Engine (SheetJS)
   Supports the clean Telangana State CCE Template format:
     INSTRUCTIONS, STUDENTS, FA I, FA II, SA I, FA III, FA IV, SA II, ATTENDANCE
   ========================================================================== */
(function (global) {
  'use strict';

  function findSheet(wb, aliases) {
    const norm = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const list = Array.isArray(aliases) ? aliases : [aliases];
    for (let i = 0; i < list.length; i++) {
      const target = norm(list[i]);
      const match = (wb.SheetNames || []).find((n) => norm(n) === target);
      if (match) return wb.Sheets[match];
    }
    return null;
  }

  function sheetToAoA(ws) {
    if (!ws || !global.XLSX) return [];
    return global.XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
  }

  function cleanStr(v) {
    if (v === null || v === undefined) return '';
    return String(v);
  }

  function parseRollNo(v) {
    if (v === null || v === undefined || v === '') return null;
    const s = String(v).trim();
    if (!s || s.toUpperCase().includes('MAX') || s.toUpperCase().includes('ROLL')) return null;
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function parseSex(v) {
    const s = cleanStr(v).trim().toUpperCase();
    if (s.startsWith('G') || s === 'F') return 'G';
    if (s.startsWith('B') || s === 'M') return 'B';
    return '';
  }

  function parseHeaderSchoolInfo(wb) {
    const school = {
      name: 'YOUR SCHOOL NAME',
      location: 'VILLAGE / MANDAL, DISTRICT',
      academicYear: '2025-26',
      className: 'VIII',
      section: 'A',
      principalName: '',
      classTeacher: ''
    };
    const inst = findSheet(wb, ['INSTRUCTIONS', 'INFO']);
    if (inst) {
      const aoa = sheetToAoA(inst);
      for (let r = 0; r < Math.min(aoa.length, 16); r++) {
        const row = aoa[r] || [];
        const label = cleanStr(row[0]).trim().toUpperCase();
        const val = cleanStr(row[1]).trim();
        if (!val) continue;
        if (label.includes('SCHOOL NAME')) school.name = val;
        else if (label.includes('DISTRICT') || label.includes('VILLAGE') || label.includes('LOCATION')) school.location = val;
        else if (label.includes('ACADEMIC YEAR')) school.academicYear = val;
        else if (label === 'CLASS') school.className = global.CCE.normalizeClassName(val);
        else if (label.includes('SECTION')) school.section = val;
        else if (label.includes('TEACHER')) school.classTeacher = val;
        else if (label.includes('PRINCIPAL')) school.principalName = val;
      }
      return school;
    }
    return school;
  }

  function mapSubjectCol(label) {
    const h = cleanStr(label).trim().toUpperCase();
    if (!h) return null;
    if (h.includes('TELUG')) return 'tel';
    if (h.includes('HIND')) return 'hin';
    if (h.includes('ENGL')) return 'eng';
    if (h.includes('MATH')) return 'mat';
    if (h.includes('BIO')) return 'bs';
    if (h.includes('PHYS') || h.includes('GEN') || h.startsWith('SCIENCE') || h.startsWith('SCI')) return 'ps';
    if (h.includes('SOC')) return 'soc';
    return null;
  }

  function isHintOrHeaderRow(row) {
    const c0 = cleanStr(row && row[0]).trim().toUpperCase();
    const c1 = cleanStr(row && row[1]).trim().toUpperCase();
    return c0.startsWith('MAX') || c0.startsWith('ROLL') || c0.startsWith('R.NO') ||
           c0.includes('DAYS PRESENT') || c0.includes('ENTER DAYS') ||
           c1.includes('NAME OF THE STUDENT') || c1.includes('STUDENT NAME');
  }

  function parseWorkbookToState(wb, fileName) {
    const { SUBJECTS, CO_CURRICULAR, MONTHS, toNumOrNull, createEmptyStudent, fillMissingMarksWithZero } = global.CCE;
    const verification = global.Validator.verifyUploadedWorkbook(wb);

    const studentsByRoll = new Map();
    const studentsByName = new Map();
    const orderedStudents = [];
    const rosterByRowIdx = []; // maps STUDENTS row offset (0-based student slot) -> stu object

    function upsertStudent(rollRaw, nameRaw, sexRaw, slotIdx, fatherRaw) {
      let stu = null;
      const rollNo = parseRollNo(rollRaw);
      const name = cleanStr(nameRaw);
      const fatherName = cleanStr(fatherRaw);
      const normName = name.trim().replace(/\s+/g, ' ').toUpperCase();
      const sex = parseSex(sexRaw);

      if (rollNo && studentsByRoll.has(rollNo)) {
        stu = studentsByRoll.get(rollNo);
      } else if (normName && studentsByName.has(normName)) {
        stu = studentsByName.get(normName);
      } else if (slotIdx !== undefined && rosterByRowIdx[slotIdx] && (!rollNo && !normName)) {
        // Fallback when Excel formula cells weren't cached after editing STUDENTS
        stu = rosterByRowIdx[slotIdx];
      }

      if (!stu) {
        if (!rollNo && !normName) return null;
        stu = createEmptyStudent(rollNo, name, sex || 'B', fatherName);
        stu.id = rollNo ? `stu_${rollNo}` : `stu_imp_${orderedStudents.length + 1}`;
        orderedStudents.push(stu);
      } else {
        if (!stu.rollNo && rollNo) stu.rollNo = rollNo;
        if (!stu.name && name) stu.name = name;
        if (!stu.fatherName && fatherName) stu.fatherName = fatherName;
        if (!stu.sex && sex) stu.sex = sex;
      }

      if (stu.rollNo) studentsByRoll.set(stu.rollNo, stu);
      if (normName) studentsByName.set(normName, stu);
      if (slotIdx !== undefined && !rosterByRowIdx[slotIdx]) rosterByRowIdx[slotIdx] = stu;
      return stu;
    }

    // 1. Parse master STUDENTS roster first (source of truth for linked Excel sheets)
    const wsStu = findSheet(wb, ['STUDENTS']);
    if (wsStu) {
      const aoa = sheetToAoA(wsStu);
      let hdrRowIdx = 2;
      let startRow = 3;
      for (let r = 0; r < Math.min(aoa.length, 6); r++) {
        if (cleanStr((aoa[r] || [])[0]).toUpperCase().includes('ROLL')) {
          hdrRowIdx = r;
          startRow = r + 1;
          break;
        }
      }
      const hdr = aoa[hdrRowIdx] || [];
      let fatherCol = -1;
      let sexCol = 2;
      for (let c = 1; c < hdr.length; c++) {
        const h = cleanStr(hdr[c]).toUpperCase();
        if (h.includes('FATHER')) fatherCol = c;
        else if (h.includes('GENDER') || h.includes('SEX')) sexCol = c;
      }
      for (let r = startRow; r < aoa.length; r++) {
        const row = aoa[r] || [];
        const slotIdx = r - startRow;
        const rn = parseRollNo(row[0]);
        const nm = cleanStr(row[1]).trim();
        if (!rn && !nm) continue;
        upsertStudent(row[0], row[1], row[sexCol], slotIdx, fatherCol >= 0 ? row[fatherCol] : '');
      }
    }

    // 2. Parse FA sheets (auto-detects 6-subject VI–VII or 7-subject VIII–X)
    const faSheetDefs = [
      { key: 'fa1', aliases: ['FA I', 'FA1', 'FA 1'] },
      { key: 'fa2', aliases: ['FA II', 'FA2', 'FA 2'] },
      { key: 'fa3', aliases: ['FA III', 'FA3', 'FA 3'] },
      { key: 'fa4', aliases: ['FA IV', 'FA4', 'FA 4'] }
    ];

    let detectedSixSubj = false;
    faSheetDefs.forEach(({ key, aliases }) => {
      const ws = findSheet(wb, aliases);
      if (!ws) return;
      const aoa = sheetToAoA(ws);

      let headerRowIdx = 1;
      let startRow = 4;
      for (let r = 0; r < Math.min(aoa.length, 6); r++) {
        const row = aoa[r] || [];
        if (row.some((c) => mapSubjectCol(c) === 'tel')) {
          headerRowIdx = r;
          startRow = r + 2;
          break;
        }
      }
      // Skip MAX hint row right beneath T1..T4 row
      if (startRow < aoa.length && isHintOrHeaderRow(aoa[startRow])) {
        startRow++;
      }

      const headerRow = aoa[headerRowIdx] || [];
      const detectedFaCols = [];
      for (let c = 3; c < headerRow.length; c++) {
        const sid = mapSubjectCol(headerRow[c]);
        if (sid && !detectedFaCols.some((x) => x.id === sid)) {
          detectedFaCols.push({ id: sid, col: c });
        }
      }
      if (detectedFaCols.length === 6 && !detectedFaCols.some((x) => x.id === 'bs')) {
        detectedSixSubj = true;
      }

      for (let r = startRow; r < aoa.length; r++) {
        const row = aoa[r] || [];
        if (isHintOrHeaderRow(row)) continue;
        const slotIdx = r - startRow;
        const hasAnyMarks = detectedFaCols.some(({ col }) =>
          [0, 1, 2, 3].some((idx) => toNumOrNull(row[col + idx]) !== null)
        );
        if (!hasAnyMarks && !parseRollNo(row[0]) && !cleanStr(row[1]).trim()) continue;
        const stu = upsertStudent(row[0], row[1], row[2], slotIdx);
        if (!stu) continue;
        detectedFaCols.forEach(({ id, col }) => {
          stu[key][id] = [0, 1, 2, 3].map((idx) => toNumOrNull(row[col + idx]));
        });
      }
    });

    // 3. Parse SA sheets + Co-Curricular
    const saSheetDefs = [
      { key: 'sa1', aliases: ['SA I', 'SA1', 'SA 1'] },
      { key: 'sa2', aliases: ['SA II', 'SA2', 'SA 2'] }
    ];
    saSheetDefs.forEach(({ key, aliases }) => {
      const ws = findSheet(wb, aliases);
      if (!ws) return;
      const aoa = sheetToAoA(ws);

      let headerRowIdx = 2;
      let startRow = 4;
      for (let r = 0; r < Math.min(aoa.length, 6); r++) {
        const row = aoa[r] || [];
        if (row.some((c) => mapSubjectCol(c) === 'tel')) {
          headerRowIdx = r;
          startRow = r + 1;
          break;
        }
      }
      if (startRow < aoa.length && isHintOrHeaderRow(aoa[startRow])) {
        startRow++;
      }

      const header = aoa[headerRowIdx] || [];
      const detectedSaCols = [];
      let coStartCol = -1;
      for (let c = 3; c < header.length; c++) {
        const rawH = cleanStr(header[c]).toUpperCase();
        if (coStartCol < 0 && rawH.includes('VALUE')) {
          coStartCol = c;
          break;
        }
        const sid = mapSubjectCol(rawH);
        if (sid && !detectedSaCols.some((x) => x.id === sid)) {
          detectedSaCols.push({ id: sid, col: c });
        }
      }
      if (detectedSaCols.length === 6 && !detectedSaCols.some((x) => x.id === 'bs')) {
        detectedSixSubj = true;
      }
      if (coStartCol < 0) coStartCol = detectedSaCols.length + 4;

      for (let r = startRow; r < aoa.length; r++) {
        const row = aoa[r] || [];
        if (isHintOrHeaderRow(row)) continue;
        const slotIdx = r - startRow;
        const hasScores = row.slice(3, coStartCol + 4).some((c) => toNumOrNull(c) !== null);
        if (!hasScores && !parseRollNo(row[0]) && !cleanStr(row[1]).trim()) continue;
        const stu = upsertStudent(row[0], row[1], row[2], slotIdx);
        if (!stu) continue;
        detectedSaCols.forEach(({ id, col }) => {
          stu[key][id] = toNumOrNull(row[col]);
        });
        CO_CURRICULAR.forEach((cc, ci) => {
          stu.co[key][cc.id] = toNumOrNull(row[coStartCol + ci]);
        });
      }
    });

    // 4. Parse ATTENDANCE sheet
    const workingDays = { jun: 15, jul: 23, aug: 21, sep: 21, oct: 20, nov: 24, dec: 23, jan: 18, feb: 22, mar: 22, apr: 18 };
    const wsAtt = findSheet(wb, ['ATTENDANCE', 'ATTEND']);
    if (wsAtt) {
      const aoa = sheetToAoA(wsAtt);
      // Working days row
      for (let r = 0; r < Math.min(aoa.length, 5); r++) {
        const row = aoa[r] || [];
        if (cleanStr(row[0]).toUpperCase().includes('WORKING DAYS')) {
          MONTHS.forEach((m, mi) => {
            const val = toNumOrNull(row[3 + mi]);
            if (val !== null) workingDays[m.key] = val;
          });
          break;
        }
      }
      // First student row
      let startRow = 4;
      for (let r = 0; r < Math.min(aoa.length, 6); r++) {
        const row = aoa[r] || [];
        if (cleanStr(row[0]).toUpperCase().includes('ROLL') || cleanStr(row[0]).toUpperCase().includes('R.NO')) {
          startRow = r + 1;
          break;
        }
      }
      if (startRow < aoa.length && isHintOrHeaderRow(aoa[startRow])) {
        startRow++;
      }

      for (let r = startRow; r < aoa.length; r++) {
        const row = aoa[r] || [];
        const label = cleanStr(row[1]).toUpperCase();
        if (label.includes('ATTENDANCE AVERAGE') || label.includes('AVERAGE ROLL')) break;
        if (isHintOrHeaderRow(row)) continue;
        const slotIdx = r - startRow;
        const hasDays = MONTHS.some((_, mi) => toNumOrNull(row[3 + mi]) !== null);
        if (!hasDays && !parseRollNo(row[0]) && !cleanStr(row[1]).trim()) continue;
        const stu = upsertStudent(row[0], row[1], row[2], slotIdx);
        if (!stu) continue;
        MONTHS.forEach((m, mi) => {
          stu.attendance[m.key] = toNumOrNull(row[3 + mi]);
        });
      }
    }

    // Sort by roll number
    orderedStudents.sort((a, b) => {
      if (a.rollNo === null && b.rollNo === null) return 0;
      if (a.rollNo === null) return 1;
      if (b.rollNo === null) return -1;
      return a.rollNo - b.rollNo;
    });

    const school = parseHeaderSchoolInfo(wb);
    // If no INSTRUCTIONS class override found and workbook only had 6 subjects, switch to VI mode
    if (!findSheet(wb, ['INSTRUCTIONS']) && detectedSixSubj) {
      school.className = 'VI';
    }

    const state = {
      school,
      workingDays,
      students: orderedStudents,
      selectedRoll: orderedStudents[0] ? orderedStudents[0].rollNo : null,
      lastImportedFile: fileName || 'Uploaded Workbook.xlsx',
      _missingMarksZeroed: true
    };

    fillMissingMarksWithZero(state);
    return { state, verification };
  }

  function buildFaSheetAoA(students, faKey, className) {
    const SUBJECTS = global.CCE.getSubjectsForClass(className);
    const row1 = ['ROLL NO', 'NAME OF THE STUDENT', 'SEX'];
    const row2 = [null, null, null];
    SUBJECTS.forEach((s) => {
      row1.push(s.name + (s.isSecondLang ? ' (2L)' : ''), null, null, null, null);
      row2.push('T1', 'T2', 'T3', 'T4', 'TOT');
    });
    const aoa = [row1, row2];
    students.forEach((stu) => {
      const row = [stu.rollNo, stu.name, stu.sex];
      SUBJECTS.forEach((s) => {
        const tools = stu[faKey] && stu[faKey][s.id] ? stu[faKey][s.id] : [0, 0, 0, 0];
        const sum = tools.reduce((a, b) => a + (Number(b) || 0), 0);
        row.push(tools[0], tools[1], tools[2], tools[3], global.CCE.roundHalfUp(sum));
      });
      aoa.push(row);
    });
    return aoa;
  }

  function buildSaSheetAoA(students, saKey, className) {
    const SUBJECTS = global.CCE.getSubjectsForClass(className);
    const { CO_CURRICULAR } = global.CCE;
    const row1 = [
      'ROLL NO', 'NAME OF THE STUDENT', 'SEX',
      ...SUBJECTS.map((s) => s.name + (s.isSecondLang ? ' (2L)' : '')),
      'SA TOTAL',
      ...CO_CURRICULAR.map((c) => c.name),
      'CO TOTAL'
    ];
    const aoa = [row1];
    students.forEach((stu) => {
      const marks = SUBJECTS.map((s) => (stu[saKey] ? (stu[saKey][s.id] ?? 0) : 0));
      const sum = marks.reduce((a, b) => a + (Number(b) || 0), 0);
      const coMarks = CO_CURRICULAR.map((c) => (stu.co && stu.co[saKey] ? (stu.co[saKey][c.id] ?? 0) : 0));
      const coSum = coMarks.reduce((a, b) => a + (Number(b) || 0), 0);
      aoa.push([stu.rollNo, stu.name, stu.sex, ...marks, sum, ...coMarks, coSum]);
    });
    return aoa;
  }

  function buildAttendSheetAoA(students, workingDays) {
    const { MONTHS } = global.CCE;
    const totalWd = MONTHS.reduce((acc, m) => acc + (Number(workingDays[m.key]) || 0), 0);
    const aoa = [
      ['NUMBER OF WORKING DAYS', null, null, ...MONTHS.map((m) => Number(workingDays[m.key]) || 0), totalWd],
      ['ROLL NO', 'NAME OF THE STUDENT', 'SEX', ...MONTHS.map((m) => m.label), 'TOTAL', '%']
    ];
    students.forEach((stu) => {
      const days = MONTHS.map((m) => (stu.attendance ? stu.attendance[m.key] : null));
      const tot = days.reduce((a, b) => a + (Number(b) || 0), 0);
      const overallPct = totalWd > 0 ? Math.round((tot * 100) / totalWd) : 0;
      aoa.push([stu.rollNo, stu.name, stu.sex, ...days, tot, overallPct + '%']);
    });
    return aoa;
  }

  function buildConsolidatedSummaryAoA(students, workingDays, className) {
    const header = [
      'ROLL NO', 'NAME', 'FATHER NAME', 'SEX',
      'FA I (120)', 'FA I GR', 'FA II (120)', 'FA II GR', 'SA I TOTAL (600)', 'SA I GR',
      'FA III (120)', 'FA III GR', 'FA IV (120)', 'FA IV GR',
      'ANNUAL TOTAL (600)', 'ANNUAL %', 'ANNUAL GR', 'OVERALL GPA', 'MEAN SUBJ GPA',
      'CO-CURR (400)', 'CO-CURR GR', 'ATTEND DAYS', 'WORKING DAYS', 'ATTEND %'
    ];
    const aoa = [header];
    students.forEach((stu) => {
      const r = global.CCE.computeStudentReport(stu, workingDays, className);
      aoa.push([
        stu.rollNo, stu.name, stu.fatherName || '', stu.sex,
        r.totals.fa1.total, r.totals.fa1.grade,
        r.totals.fa2.total, r.totals.fa2.grade,
        r.term1Total.total, r.term1Total.grade,
        r.totals.fa3.total, r.totals.fa3.grade,
        r.totals.fa4.total, r.totals.fa4.grade,
        r.annualTotal.total,
        r.annualTotal.pct !== null ? Math.round(r.annualTotal.pct * 100) / 100 : 0,
        r.annualTotal.grade,
        r.annualTotal.gpa,
        r.annualTotal.avgSubjectGpa,
        r.coCurricular.total, r.coCurricular.grade,
        r.attendance.totalPresent, r.attendance.totalWorkingDays, r.attendance.pctRounded
      ]);
    });
    return aoa;
  }

  // Build Combined Result Sheet (COM) matching user's exact COM format for any FA (fa1..fa4) or SA (sa1, sa2)
  function buildComSheetAoA(state, examKey, periodKey, customMonthKeys) {
    const {
      getSubjectsForClass, FA_LABELS, GRADE_ORDER,
      computeStudentReport, getAttendPeriodInfo, toNumOrNull
    } = global.CCE;
    const cls = state.school.className;
    const subjList = getSubjectsForClass(cls);
    const isFa = ['fa1', 'fa2', 'fa3', 'fa4'].includes(examKey);
    const isSa80 = examKey === 'sa1_80' || examKey === 'sa2_80';
    const maxTotal = isFa ? 120 : (isSa80 ? 480 : 600);
    const examTitle = isFa
      ? `FORMATIVE ASSESSMENT ${FA_LABELS[examKey].replace('FA ', '')} (${state.school.academicYear})`
      : isSa80
        ? `SUMMATIVE ASSESSMENT ${examKey === 'sa1_80' ? 'I' : 'II'} (80M / SCI 40M EXAM ONLY) (${state.school.academicYear})`
        : `SUMMATIVE ASSESSMENT ${examKey === 'sa1' ? 'I' : 'II / ANNUAL'} (100M COMBINED) (${state.school.academicYear})`;

    const attInfo = getAttendPeriodInfo(state.students, state.workingDays, periodKey || 'sofar', customMonthKeys);
    const periodMonths = attInfo.months;
    const attWd = attInfo.totalWorkingDays;

    const markHeaders = subjList.map((s) => `${s.short}-${isFa ? s.faMax : (isSa80 ? s.saMax : s.totalMax)}M`);
    const gradeHeaders = subjList.map((s) => s.short + (s.isSecondLang ? '(2L)' : ''));

    const aoa = [
      [`${state.school.name} — ${state.school.location}`],
      [examTitle],
      ['COMBINED RESULT', null, null, `CLASS: ${cls} ${state.school.section} ${state.school.academicYear} | ATTD: ${attInfo.label}`],
      ['R.NO', 'STUDENT NAME', 'GENDER', ...markHeaders, `TOTAL-${maxTotal}M`, 'PER', ...gradeHeaders, 'TOTAL-GRADE', `ATTD (${attWd} DAYS)`]
    ];

    const gradeStats = {};
    GRADE_ORDER.forEach((g) => { gradeStats[g] = { b: 0, g: 0, t: 0 }; });

    state.students.forEach((stu) => {
      const r = computeStudentReport(stu, state.workingDays, cls);
      const isT1 = examKey === 'sa1_80' || examKey === 'sa1';
      const marks = subjList.map((_, i) => {
        const sr = r.subjects[i];
        if (isFa) return sr.fa[examKey].isAbsent ? 'A' : sr.fa[examKey].total;
        if (isSa80) {
          const t = isT1 ? sr.term1 : sr.annual;
          return t.saAbsent ? 'A' : t.saMark;
        }
        const t = isT1 ? sr.term1 : sr.annual;
        return t.saAbsent ? 'A' : t.total;
      });
      const grades = subjList.map((_, i) => {
        const sr = r.subjects[i];
        if (isFa) return sr.fa[examKey].grade;
        if (isSa80) return isT1 ? sr.term1.saGrade : sr.annual.saGrade;
        return isT1 ? sr.term1.totalGrade : sr.annual.totalGrade;
      });
      let totObj;
      if (isFa) {
        totObj = r.totals[examKey];
      } else if (isSa80) {
        const hasAny = r.subjects.some((sr) => {
          const t = isT1 ? sr.term1 : sr.annual;
          return t.saMark !== null || t.saAbsent;
        });
        const sum = r.subjects.reduce((acc, sr) => acc + ((isT1 ? sr.term1.saMark : sr.annual.saMark) || 0), 0);
        const pct = hasAny ? (sum * 100) / 480 : null;
        totObj = { total: hasAny ? sum : null, pct, grade: pct !== null ? global.CCE.getPctGrade(pct, false) : '' };
      } else {
        totObj = isT1 ? r.term1Total : r.annualTotal;
      }
      const attDays = periodMonths.length > 0
        ? periodMonths.reduce((a, m) => a + (toNumOrNull(stu.attendance && stu.attendance[m.key]) || 0), 0)
        : '';

      if (totObj.grade && gradeStats[totObj.grade]) {
        if (stu.sex === 'B') gradeStats[totObj.grade].b++;
        else if (stu.sex === 'G') gradeStats[totObj.grade].g++;
        gradeStats[totObj.grade].t++;
      }

      aoa.push([
        stu.rollNo, stu.name, stu.sex,
        ...marks,
        totObj.total,
        totObj.pct !== null ? Math.round(totObj.pct * 100) / 100 : 0,
        ...grades,
        totObj.grade,
        attDays
      ]);
    });

    // Append GRADING B/G/T summary rows right beneath
    aoa.push([]);
    aoa.push(['GRADING SUMMARY', 'BOYS', 'GIRLS', 'TOTAL']);
    let totB = 0, totG = 0, totT = 0;
    GRADE_ORDER.forEach((g) => {
      const gs = gradeStats[g];
      totB += gs.b; totG += gs.g; totT += gs.t;
      aoa.push([g, gs.b, gs.g, gs.t]);
    });
    aoa.push(['TOTAL', totB, totG, totT]);

    return aoa;
  }

  // ---------- Rich Styled Sheet Builders (via window.StyledXLSX) ----------
  function c(v, s) { return { v, s: s || 'cell' }; }

  function buildStyledInstructionsSheet(state) {
    const cls = state.school.className;
    const isSix = global.CCE.isSixSubjectClass(cls);
    const rows = [
      [c('TELANGANA STATE CCE PROGRESS REPORT — SCHOOL DETAILS', 'banner'), c('', 'banner'), c('', 'banner')],
      [c('Workbook Information & Configuration', 'examBanner'), c('', 'examBanner'), c('', 'examBanner')],
      [c('Field', 'hdr'), c('Value', 'hdr'), c('Notes', 'hdr')],
      [c('School Name', 'name'), c(state.school.name, 'bold'), c('Printed on all report cards & COM sheets', 'note')],
      [c('Village / Mandal / District', 'nameAlt'), c(state.school.location, 'cellAlt'), c('Shown beneath school name', 'note')],
      [c('Academic Year', 'name'), c(state.school.academicYear, 'bold'), c('e.g. 2025-26', 'note')],
      [c('Class', 'nameAlt'), c(cls, 'boldAlt'), c(isSix ? '6 Core Subjects (Biology excluded · Science 20/80)' : '7 Core Subjects (PS 10/40 & BS 10/40)', 'note')],
      [c('Section', 'name'), c(state.school.section, 'bold'), c('Class section', 'note')],
      [c('Class Teacher Name', 'nameAlt'), c(state.school.classTeacher || '', 'cellAlt'), c('Optional signature label', 'note')],
      [c('Principal / HM Name', 'name'), c(state.school.principalName || '', 'cell'), c('Optional signature label', 'note')],
      [],
      [c('GRADING SCALE REFERENCE (MAIN vs SECOND LANGUAGE HINDI 2L)', 'examBanner'), c('', 'examBanner'), c('', 'examBanner')],
      [c('Grade (GP)', 'hdr'), c('Main Subjects (%)', 'hdr'), c('Second Lang — Hindi 2L (%)', 'hdrGrade')],
      [c('A1 (10)', 'gradeA1'), c('91 – 100', 'cell'), c('91 – 100', 'cell')],
      [c('A2 (9)', 'gradeA2'), c('81 – 90', 'cellAlt'), c('80 – 90', 'cellAlt')],
      [c('B1 (8)', 'gradeB1'), c('71 – 80', 'cell'), c('68 – 79', 'cell')],
      [c('B2 (7)', 'gradeB2'), c('61 – 70', 'cellAlt'), c('56 – 67', 'cellAlt')],
      [c('C1 (6)', 'gradeC1'), c('51 – 60', 'cell'), c('44 – 55', 'cell')],
      [c('C2 (5)', 'gradeC2'), c('41 – 50', 'cellAlt'), c('32 – 43', 'cellAlt')],
      [c('D (4)', 'gradeD'), c('35 – 40', 'cell'), c('20 – 31', 'cell')],
      [c('E (3)', 'gradeE'), c('0 – 34', 'cellAlt'), c('0 – 19', 'cellAlt')],
      [],
      [c('Prepared By', 'hdr'), c('RAVI KUMAR AGUNOOR', 'bold'), c('TGT MATHEMATICS · TGMS PEBBAIR · 8333966609', 'note')],
      [c('Website', 'hdr'), c('mathematicswithai.my.canva.site', 'bold'), c('Mathematics With AI — Official Website', 'note')]
    ];
    return {
      name: 'INSTRUCTIONS',
      rows,
      merges: ['A1:C1', 'A2:C2', 'A12:C12'],
      colWidths: [28, 34, 42],
      rowHeights: { 1: 28, 2: 20, 3: 22, 12: 22 },
      orientation: 'portrait'
    };
  }

  function buildStyledStudentsSheet(state) {
    const rows = [
      [c(`${state.school.name} — STUDENT MASTER ROSTER`, 'banner'), c('', 'banner'), c('', 'banner'), c('', 'banner')],
      [c(`CLASS: ${state.school.className} - ${state.school.section}  |  ACADEMIC YEAR: ${state.school.academicYear}`, 'examBanner'), c('', 'examBanner'), c('', 'examBanner'), c('', 'examBanner')],
      [c('ROLL NO', 'hdr'), c('NAME OF THE STUDENT', 'hdr'), c('FATHER NAME', 'hdr'), c('GENDER (B / G)', 'hdr')]
    ];
    state.students.forEach((s, i) => {
      const alt = i % 2 === 1;
      rows.push([
        c(s.rollNo, alt ? 'boldAlt' : 'bold'),
        c(s.name, alt ? 'nameAlt' : 'name'),
        c(s.fatherName || '', alt ? 'nameAlt' : 'name'),
        c(s.sex, alt ? 'cellAlt' : 'cell')
      ]);
    });
    return {
      name: 'STUDENTS',
      rows,
      merges: ['A1:D1', 'A2:D2'],
      colWidths: [10, 28, 28, 16],
      rowHeights: { 1: 26, 2: 20, 3: 22 },
      freeze: { rows: 3, cols: 2 },
      orientation: 'portrait'
    };
  }

  function buildStyledFaSheet(state, faKey) {
    const { getSubjectsForClass, FA_LABELS, computeStudentReport, roundHalfUp } = global.CCE;
    const { gradeStyleKey, colLetters } = global.StyledXLSX;
    const subjList = getSubjectsForClass(state.school.className);
    const totalCols = 3 + subjList.length * 6 + 2;
    const lastCol = colLetters(totalCols - 1);

    const r1 = [c(`${state.school.name} — ${FA_LABELS[faKey]} MARKS SHEET (${state.school.className} ${state.school.section})`, 'banner')];
    for (let i = 1; i < totalCols; i++) r1.push(c('', 'banner'));

    const r2 = [c('ROLL', 'hdr'), c('NAME OF THE STUDENT', 'hdr'), c('SEX', 'hdr')];
    const r3 = [c('', 'hdr'), c('', 'hdr'), c('', 'hdr')];
    const rMax = [c('MAX', 'maxHint'), c('MAXIMUM MARKS', 'maxHintL'), c('—', 'maxHint')];
    const merges = [`A1:${lastCol}1`, 'A2:A3', 'B2:B3', 'C2:C3'];

    let colCursor = 3;
    subjList.forEach((s) => {
      const startL = colLetters(colCursor);
      const endL = colLetters(colCursor + 5);
      merges.push(`${startL}2:${endL}2`);
      r2.push(c(`${s.name}${s.isSecondLang ? ' (2L)' : ''} (${s.faMax}M)`, 'hdr'), c('', 'hdr'), c('', 'hdr'), c('', 'hdr'), c('', 'hdr'), c('', 'hdr'));
      r3.push(c('T1', 'hdr'), c('T2', 'hdr'), c('T3', 'hdr'), c('T4', 'hdr'), c('TOT', 'hdrPer'), c('GR', 'hdrGrade'));
      rMax.push(c(s.faToolMax, 'maxHint'), c(s.faToolMax, 'maxHint'), c(s.faToolMax, 'maxHint'), c(s.faToolMax, 'maxHint'), c(s.faMax, 'maxHint'), c('—', 'maxHint'));
      colCursor += 6;
    });
    const totL = colLetters(colCursor);
    const grL = colLetters(colCursor + 1);
    r2.push(c('TOTAL\n120M', 'hdrTotal'), c('GR', 'hdrGrade'));
    r3.push(c('', 'hdrTotal'), c('', 'hdrGrade'));
    merges.push(`${totL}2:${totL}3`, `${grL}2:${grL}3`);
    rMax.push(c(120, 'maxHint'), c('—', 'maxHint'));

    const rows = [r1, r2, r3, rMax];
    state.students.forEach((stu, i) => {
      const alt = i % 2 === 1;
      const rep = computeStudentReport(stu, state.workingDays, state.school.className);
      const row = [c(stu.rollNo, alt ? 'boldAlt' : 'bold'), c(stu.name, alt ? 'nameAlt' : 'name'), c(stu.sex, alt ? 'cellAlt' : 'cell')];
      subjList.forEach((s, si) => {
        const tools = stu[faKey] && stu[faKey][s.id] ? stu[faKey][s.id] : [0, 0, 0, 0];
        const f = rep.subjects[si].fa[faKey];
        tools.forEach((t) => row.push(c(Number(t) || 0, alt ? 'cellAlt' : 'cell')));
        row.push(c(roundHalfUp(f.total), 'tot'));
        row.push(c(f.grade || '', gradeStyleKey(f.grade)));
      });
      row.push(c(rep.totals[faKey].total, 'tot'));
      row.push(c(rep.totals[faKey].grade || '', gradeStyleKey(rep.totals[faKey].grade)));
      rows.push(row);
    });

    const colWidths = [7, 24, 6];
    subjList.forEach(() => colWidths.push(5.5, 5.5, 5.5, 5.5, 6.5, 5.5));
    colWidths.push(8, 6);

    return {
      name: FA_LABELS[faKey],
      rows,
      merges,
      colWidths,
      rowHeights: { 1: 26, 2: 20, 3: 18, 4: 18 },
      freeze: { rows: 4, cols: 2 },
      orientation: 'portrait'
    };
  }

  function buildStyledSaSheet(state, saKey) {
    const { getSubjectsForClass, CO_CURRICULAR, SA_LABELS, getPctGrade } = global.CCE;
    const { gradeStyleKey, colLetters } = global.StyledXLSX;
    const subjList = getSubjectsForClass(state.school.className);
    const totalCols = 3 + subjList.length + 1 + CO_CURRICULAR.length + 2;
    const lastCol = colLetters(totalCols - 1);

    const r1 = [c(`${state.school.name} — ${SA_LABELS[saKey]} & CO-CURRICULAR (${state.school.className} ${state.school.section})`, 'banner')];
    for (let i = 1; i < totalCols; i++) r1.push(c('', 'banner'));

    const acadStart = colLetters(3);
    const acadEnd = colLetters(3 + subjList.length);
    const coStart = colLetters(3 + subjList.length + 1);
    const coEnd = colLetters(totalCols - 1);

    const r2 = [c('ROLL', 'hdr'), c('NAME OF THE STUDENT', 'hdr'), c('SEX', 'hdr')];
    for (let i = 0; i < subjList.length + 1; i++) r2.push(c(i === 0 ? `${SA_LABELS[saKey]} ACADEMIC (480M)` : '', 'hdr'));
    for (let i = 0; i < CO_CURRICULAR.length + 2; i++) r2.push(c(i === 0 ? 'CO-CURRICULAR (50M EACH · 200M)' : '', 'hdrGrade'));

    const r3 = [
      c('', 'hdr'), c('', 'hdr'), c('', 'hdr'),
      ...subjList.map((s) => c(`${s.short}${s.isSecondLang ? ' (2L)' : ''}\n${s.saMax}M`, 'hdr')),
      c('SA TOT\n480M', 'hdrTotal'),
      ...CO_CURRICULAR.map((cc) => c(`${cc.short}\n50M`, 'hdrGrade')),
      c('CO TOT\n200M', 'hdrPer'),
      c('CO GR', 'hdrGrade')
    ];

    const rows = [r1, r2, r3];
    state.students.forEach((stu, i) => {
      const alt = i % 2 === 1;
      const marks = subjList.map((s) => Number(stu[saKey] ? (stu[saKey][s.id] ?? 0) : 0));
      const sum = marks.reduce((a, b) => a + b, 0);
      const coMarks = CO_CURRICULAR.map((cc) => Number(stu.co && stu.co[saKey] ? (stu.co[saKey][cc.id] ?? 0) : 0));
      const coSum = coMarks.reduce((a, b) => a + b, 0);
      const coGr = getPctGrade((coSum * 100) / 200);
      rows.push([
        c(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        c(stu.name, alt ? 'nameAlt' : 'name'),
        c(stu.sex, alt ? 'cellAlt' : 'cell'),
        ...marks.map((m) => c(m, alt ? 'cellAlt' : 'cell')),
        c(sum, 'tot'),
        ...coMarks.map((m) => c(m, alt ? 'cellAlt' : 'cell')),
        c(coSum, 'tot'),
        c(coGr, gradeStyleKey(coGr))
      ]);
    });

    return {
      name: SA_LABELS[saKey],
      rows,
      merges: [`A1:${lastCol}1`, 'A2:A3', 'B2:B3', 'C2:C3', `${acadStart}2:${acadEnd}2`, `${coStart}2:${coEnd}2`],
      colWidths: [7, 24, 6, ...subjList.map(() => 8.5), 9, ...CO_CURRICULAR.map(() => 9.5), 9, 7],
      rowHeights: { 1: 26, 2: 20, 3: 28 },
      freeze: { rows: 3, cols: 2 },
      orientation: 'portrait'
    };
  }

  function buildStyledAttendSheet(state) {
    const { MONTHS } = global.CCE;
    const { colLetters } = global.StyledXLSX;
    const totalWd = MONTHS.reduce((acc, m) => acc + (Number(state.workingDays[m.key]) || 0), 0);
    const totalCols = 3 + MONTHS.length + 2;
    const lastCol = colLetters(totalCols - 1);

    const r1 = [c(`${state.school.name} — ATTENDANCE REGISTER (${state.school.academicYear})`, 'banner')];
    for (let i = 1; i < totalCols; i++) r1.push(c('', 'banner'));

    const rWd = [
      c('', 'maxHint'), c('NUMBER OF WORKING DAYS', 'maxHintL'), c('—', 'maxHint'),
      ...MONTHS.map((m) => c(Number(state.workingDays[m.key]) || 0, 'maxHint')),
      c(totalWd, 'maxHint'), c(100, 'maxHint')
    ];
    const rHdr = [
      c('ROLL', 'hdr'), c('NAME OF THE STUDENT', 'hdr'), c('SEX', 'hdr'),
      ...MONTHS.map((m) => c(m.label, 'hdrAttd')),
      c('TOTAL', 'hdrTotal'), c('%', 'hdrPer')
    ];

    const rows = [r1, rWd, rHdr];
    state.students.forEach((stu, i) => {
      const alt = i % 2 === 1;
      const days = MONTHS.map((m) => (stu.attendance && stu.attendance[m.key] !== null && stu.attendance[m.key] !== undefined ? Number(stu.attendance[m.key]) : ''));
      const tot = days.reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
      const pct = totalWd > 0 ? Math.round((tot * 1000) / totalWd) / 10 : 0;
      rows.push([
        c(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        c(stu.name, alt ? 'nameAlt' : 'name'),
        c(stu.sex, alt ? 'cellAlt' : 'cell'),
        ...days.map((d) => c(d, alt ? 'cellAlt' : 'cell')),
        c(tot, 'tot'),
        c(pct, 'per')
      ]);
    });

    return {
      name: 'ATTENDANCE',
      rows,
      merges: [`A1:${lastCol}1`],
      colWidths: [7, 24, 6, ...MONTHS.map(() => 7), 8, 8],
      rowHeights: { 1: 26, 2: 20, 3: 22 },
      freeze: { rows: 3, cols: 2 },
      orientation: 'portrait'
    };
  }

  // Styled Combined Result Sheet (COM) with right-side GRADING (B/G/T) & Signature Boxes!
  function buildStyledComSheet(state, examKey, periodKey, customMonthKeys) {
    const {
      getSubjectsForClass, FA_LABELS, GRADE_ORDER,
      computeStudentReport, getAttendPeriodInfo, toNumOrNull
    } = global.CCE;
    const { gradeStyleKey, colLetters } = global.StyledXLSX;

    const cls = state.school.className;
    const subjList = getSubjectsForClass(cls);
    const isFa = ['fa1', 'fa2', 'fa3', 'fa4'].includes(examKey);
    const isSa80 = examKey === 'sa1_80' || examKey === 'sa2_80';
    const maxTotal = isFa ? 120 : (isSa80 ? 480 : 600);
    const examTitle = isFa
      ? `FORMATIVE ASSESSMENT ${FA_LABELS[examKey].replace('FA ', '')} — ${state.school.academicYear}`
      : isSa80
        ? `SUMMATIVE ASSESSMENT ${examKey === 'sa1_80' ? 'I' : 'II'} (80M / SCI 40M EXAM ONLY) — ${state.school.academicYear}`
        : `SUMMATIVE ASSESSMENT ${examKey === 'sa1' ? 'I' : 'II & ANNUAL RESULT'} (100M COMBINED) — ${state.school.academicYear}`;

    const attInfo = getAttendPeriodInfo(state.students, state.workingDays, periodKey || 'sofar', customMonthKeys);
    const periodMonths = attInfo.months;
    const attWd = attInfo.totalWorkingDays;

    const mainCols = 7 + subjList.length * 2;
    const gapCol = mainCols;       // blank spacer column
    const gStart = mainCols + 1;   // GRADING panel starts here (3 cols: B, G, T)
    const totalCols = gStart + 3;
    const mainEndL = colLetters(mainCols - 1);
    const leftEndL = colLetters(Math.floor(mainCols / 2) - 1);
    const rightStartL = colLetters(Math.floor(mainCols / 2));
    const gStartL = colLetters(gStart);
    const gEndL = colLetters(gStart + 2);

    const makeBannerRow = (text, sKey, includeGradingTitle) => {
      const row = [];
      for (let i = 0; i < mainCols; i++) row.push(c(i === 0 ? text : '', sKey));
      row.push(null); // gap
      for (let j = 0; j < 3; j++) row.push(c(includeGradingTitle && j === 0 ? 'GRADING' : '', 'banner'));
      return row;
    };

    const r1 = makeBannerRow(`${state.school.name}${state.school.location ? ' — ' + state.school.location : ''}`, 'banner', true);
    const r2 = makeBannerRow(examTitle, 'examBanner', false);

    const r3 = [];
    const half = Math.floor(mainCols / 2);
    for (let i = 0; i < half; i++) r3.push(c(i === 0 ? `COMBINED RESULT (${subjList.length} CORE SUBJECTS)` : '', 'subBannerL'));
    for (let i = half; i < mainCols; i++) r3.push(c(i === half ? `CLASS : ${cls} ${state.school.section} | ${state.school.academicYear} | ATTD: ${attInfo.label}` : '', 'subBannerR'));
    r3.push(null, c('', 'banner'), c('', 'banner'), c('', 'banner'));

    const r4 = [
      c('R.NO', 'hdr'), c('STUDENT NAME', 'hdr'), c('GEN', 'hdr'),
      ...subjList.map((s) => c(`${s.short}\n${isFa ? s.faMax : (isSa80 ? s.saMax : s.totalMax)}M`, 'hdr')),
      c(`TOTAL\n${maxTotal}M`, 'hdrTotal'),
      c('PER', 'hdrPer'),
      ...subjList.map((s) => c(`${s.short}${s.isSecondLang ? '\n(2L)' : ''}`, 'hdrGrade')),
      c('TOTAL\nGRADE', 'hdrGrade'),
      c(`ATTD\n${attWd}D`, 'hdrAttd'),
      null,
      c('', 'banner'), c('', 'banner'), c('', 'banner')
    ];

    const merges = [
      `A1:${mainEndL}1`,
      `A2:${mainEndL}2`,
      `A3:${leftEndL}3`,
      `${rightStartL}3:${mainEndL}3`,
      `${gStartL}1:${gEndL}4`
    ];

    const gradeStats = {};
    GRADE_ORDER.forEach((g) => { gradeStats[g] = { b: 0, g: 0, t: 0 }; });

    const dataRows = state.students.map((stu, i) => {
      const alt = i % 2 === 1;
      const r = computeStudentReport(stu, state.workingDays, cls);
      const isT1 = examKey === 'sa1_80' || examKey === 'sa1';
      let totObj;
      if (isFa) {
        totObj = r.totals[examKey];
      } else if (isSa80) {
        const hasAny = r.subjects.some((sr) => {
          const t = isT1 ? sr.term1 : sr.annual;
          return t.saMark !== null || t.saAbsent;
        });
        const sum = r.subjects.reduce((acc, sr) => acc + ((isT1 ? sr.term1.saMark : sr.annual.saMark) || 0), 0);
        const pct = hasAny ? (sum * 100) / 480 : null;
        totObj = { total: hasAny ? sum : null, pct, grade: pct !== null ? global.CCE.getPctGrade(pct, false) : '' };
      } else {
        totObj = isT1 ? r.term1Total : r.annualTotal;
      }
      if (totObj.grade && gradeStats[totObj.grade]) {
        if (stu.sex === 'B') gradeStats[totObj.grade].b++;
        else if (stu.sex === 'G') gradeStats[totObj.grade].g++;
        gradeStats[totObj.grade].t++;
      }
      const marks = subjList.map((_, si) => {
        const sr = r.subjects[si];
        if (isFa) return sr.fa[examKey].isAbsent ? 'A' : sr.fa[examKey].total;
        if (isSa80) {
          const t = isT1 ? sr.term1 : sr.annual;
          return t.saAbsent ? 'A' : t.saMark;
        }
        const t = isT1 ? sr.term1 : sr.annual;
        return t.saAbsent ? 'A' : t.total;
      });
      const grades = subjList.map((_, si) => {
        const sr = r.subjects[si];
        if (isFa) return sr.fa[examKey].grade;
        if (isSa80) return isT1 ? sr.term1.saGrade : sr.annual.saGrade;
        return isT1 ? sr.term1.totalGrade : sr.annual.totalGrade;
      });
      const attDays = periodMonths.length > 0
        ? periodMonths.reduce((a, m) => a + (toNumOrNull(stu.attendance && stu.attendance[m.key]) || 0), 0)
        : '';
      const pctNum = totObj.pct !== null && Number.isFinite(totObj.pct) ? Math.round(totObj.pct * 10) / 10 : 0;

      return [
        c(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        c(stu.name, alt ? 'nameAlt' : 'name'),
        c(stu.sex, alt ? 'cellAlt' : 'cell'),
        ...marks.map((m) => c(m, alt ? 'cellAlt' : 'cell')),
        c(totObj.total, 'tot'),
        c(pctNum, 'per'),
        ...grades.map((g) => c(g || '', gradeStyleKey(g))),
        c(totObj.grade || '', gradeStyleKey(totObj.grade)),
        c(attDays, alt ? 'boldAlt' : 'bold')
      ];
    });

    // Build right-side GRADING table rows (rows index 4..30 -> Excel rows 5..31)
    const gradingSide = [];
    let tb = 0, tg = 0, tt = 0;
    GRADE_ORDER.forEach((g) => {
      const gs = gradeStats[g];
      tb += gs.b; tg += gs.g; tt += gs.t;
      gradingSide.push([{ cells: [c(g, g === 'E' ? 'bandE' : 'hdr'), c('', g === 'E' ? 'bandE' : 'hdr'), c('', g === 'E' ? 'bandE' : 'hdr')], merge: true }]);
      gradingSide.push([{ cells: [c('B', 'bgtHdr'), c('G', 'bgtHdr'), c('T', 'bgtHdr')] }]);
      gradingSide.push([{ cells: [c(gs.b, 'cell'), c(gs.g, 'cell'), c(gs.t, 'bold')] }]);
    });
    gradingSide.push([{ cells: [c('TOTAL', 'bandTot'), c('', 'bandTot'), c('', 'bandTot')], merge: true }]);
    gradingSide.push([{ cells: [c('B', 'bgtHdr'), c('G', 'bgtHdr'), c('T', 'bgtHdr')] }]);
    gradingSide.push([{ cells: [c(tb, 'tot'), c(tg, 'tot'), c(tt, 'tot')] }]);
    // Signature boxes underneath GRADING
    gradingSide.push([{ cells: [null, null, null] }]);
    gradingSide.push([{ cells: [c('SUBJECT TEACHER', 'signBox'), c('', 'signBox'), c('', 'signBox')], merge2: true }]);
    gradingSide.push([{ cells: [c('', 'signBox'), c('', 'signBox'), c('', 'signBox')] }]);
    gradingSide.push([{ cells: [c('CLASS TEACHER', 'signBox'), c('', 'signBox'), c('', 'signBox')], merge2: true }]);
    gradingSide.push([{ cells: [c('', 'signBox'), c('', 'signBox'), c('', 'signBox')] }]);
    gradingSide.push([{ cells: [c('PRINCIPAL / HM', 'signBox'), c('', 'signBox'), c('', 'signBox')], merge2: true }]);
    gradingSide.push([{ cells: [c('', 'signBox'), c('', 'signBox'), c('', 'signBox')] }]);

    const maxBodyRows = Math.max(dataRows.length, gradingSide.length);
    const rows = [r1, r2, r3, r4];
    for (let i = 0; i < maxBodyRows; i++) {
      const base = dataRows[i] ? dataRows[i].slice() : Array(mainCols).fill(null);
      base.push(null); // spacer
      const side = gradingSide[i] ? gradingSide[i][0] : null;
      if (side) {
        const excelRow = 5 + i;
        if (side.merge) merges.push(`${gStartL}${excelRow}:${gEndL}${excelRow}`);
        if (side.merge2) merges.push(`${gStartL}${excelRow}:${gEndL}${excelRow + 1}`);
        base.push(...side.cells);
      }
      rows.push(base);
    }

    const colWidths = [5.5, 21, 5.5, ...subjList.map(() => 6.2), 7.5, 7, ...subjList.map(() => 5.6), 7, 7, 1.8, 5.5, 5.5, 5.5];
    const sheetNameMap = {
      fa1: 'FA I COM',
      fa2: 'FA II COM',
      sa1_80: 'SA I 80M COM',
      sa1: 'SA I COM',
      fa3: 'FA III COM',
      fa4: 'FA IV COM',
      sa2_80: 'SA II 80M COM',
      sa2: 'SA II COM'
    };
    const sheetName = sheetNameMap[examKey] || (examKey.toUpperCase() + ' COM');

    return {
      name: sheetName,
      rows,
      merges,
      colWidths,
      rowHeights: { 1: 28, 2: 20, 3: 18, 4: 28 },
      freeze: { rows: 4, cols: 2 },
      orientation: 'portrait'
    };
  }

  function buildStyledProgReportSheet(state) {
    const { computeStudentReport } = global.CCE;
    const { gradeStyleKey, colLetters } = global.StyledXLSX;
    const cls = state.school.className;
    const headers = [
      'ROLL', 'NAME', 'FATHER NAME', 'SEX',
      'FA I\n120', 'FA I\nGR', 'FA II\n120', 'FA II\nGR', 'SA I\n600', 'SA I\nGR',
      'FA III\n120', 'FA III\nGR', 'FA IV\n120', 'FA IV\nGR',
      'ANNUAL\n600', 'ANNUAL\n%', 'ANNUAL\nGR', 'OVERALL\nGPA', 'MEAN\nGPA',
      'CO-CURR\n400', 'CO\nGR', 'ATTD\nDAYS', 'WORK\nDAYS', 'ATTD\n%'
    ];
    const lastCol = colLetters(headers.length - 1);
    const r1 = [c(`${state.school.name} — CONSOLIDATED PROGRESS REPORT (${cls} ${state.school.section} · ${state.school.academicYear})`, 'banner')];
    for (let i = 1; i < headers.length; i++) r1.push(c('', 'banner'));
    const r2 = headers.map((h, i) => {
      if (h.includes('GR')) return c(h, 'hdrGrade');
      if (h.includes('%')) return c(h, 'hdrPer');
      if (h.includes('ATTD') || h.includes('WORK')) return c(h, 'hdrAttd');
      if (h.includes('ANNUAL\n600')) return c(h, 'hdrTotal');
      return c(h, 'hdr');
    });

    const rows = [r1, r2];
    state.students.forEach((stu, i) => {
      const alt = i % 2 === 1;
      const r = computeStudentReport(stu, state.workingDays, cls);
      rows.push([
        c(stu.rollNo, alt ? 'boldAlt' : 'bold'),
        c(stu.name, alt ? 'nameAlt' : 'name'),
        c(stu.fatherName || '', alt ? 'nameAlt' : 'name'),
        c(stu.sex, alt ? 'cellAlt' : 'cell'),
        c(r.totals.fa1.total, alt ? 'cellAlt' : 'cell'), c(r.totals.fa1.grade || '', gradeStyleKey(r.totals.fa1.grade)),
        c(r.totals.fa2.total, alt ? 'cellAlt' : 'cell'), c(r.totals.fa2.grade || '', gradeStyleKey(r.totals.fa2.grade)),
        c(r.term1Total.total, 'tot'), c(r.term1Total.grade || '', gradeStyleKey(r.term1Total.grade)),
        c(r.totals.fa3.total, alt ? 'cellAlt' : 'cell'), c(r.totals.fa3.grade || '', gradeStyleKey(r.totals.fa3.grade)),
        c(r.totals.fa4.total, alt ? 'cellAlt' : 'cell'), c(r.totals.fa4.grade || '', gradeStyleKey(r.totals.fa4.grade)),
        c(r.annualTotal.total, 'tot'),
        c(r.annualTotal.pct !== null ? Math.round(r.annualTotal.pct * 10) / 10 : 0, 'per'),
        c(r.annualTotal.grade || '', gradeStyleKey(r.annualTotal.grade)),
        c(r.annualTotal.gpa ?? '', alt ? 'boldAlt' : 'bold'),
        c(r.annualTotal.avgSubjectGpa ?? '', alt ? 'cellAlt' : 'cell'),
        c(r.coCurricular.total, 'tot'), c(r.coCurricular.grade || '', gradeStyleKey(r.coCurricular.grade)),
        c(r.attendance.totalPresent, alt ? 'cellAlt' : 'cell'),
        c(r.attendance.totalWorkingDays, alt ? 'cellAlt' : 'cell'),
        c(r.attendance.pctRounded, 'per')
      ]);
    });

    return {
      name: 'PROG REPORT',
      rows,
      merges: [`A1:${lastCol}1`],
      colWidths: [6, 22, 20, 5, 7, 5.5, 7, 5.5, 7.5, 5.5, 7, 5.5, 7, 5.5, 8.5, 7.5, 6.5, 7, 6.5, 8, 5.5, 7, 7, 7],
      rowHeights: { 1: 28, 2: 28 },
      freeze: { rows: 2, cols: 2 },
      orientation: 'landscape'
    };
  }

  function exportSingleComToExcel(state, examKey, periodKey, customMonthKeys) {
    if (!global.StyledXLSX) throw new Error('StyledXLSX writer not loaded.');
    const sheet = buildStyledComSheet(state, examKey, periodKey || 'sofar', customMonthKeys);
    const outName = `TG_CCE_${sheet.name.replace(/\s+/g, '_')}_Class_${state.school.className}_${state.school.section}.xlsx`;
    global.StyledXLSX.writeWorkbook([sheet], outName);
  }

  function exportStateToExcel(state, filename) {
    if (!global.StyledXLSX) throw new Error('StyledXLSX writer not loaded.');
    const cls = state.school.className;
    const sheets = [
      buildStyledInstructionsSheet(state),
      buildStyledStudentsSheet(state),
      buildStyledFaSheet(state, 'fa1'),
      buildStyledFaSheet(state, 'fa2'),
      buildStyledSaSheet(state, 'sa1'),
      buildStyledFaSheet(state, 'fa3'),
      buildStyledFaSheet(state, 'fa4'),
      buildStyledSaSheet(state, 'sa2'),
      buildStyledAttendSheet(state),
      buildStyledComSheet(state, 'fa1', 'sofar'),
      buildStyledComSheet(state, 'fa2', 'sofar'),
      buildStyledComSheet(state, 'sa1_80', 'sofar'),
      buildStyledComSheet(state, 'sa1', 'sofar'),
      buildStyledComSheet(state, 'fa3', 'sofar'),
      buildStyledComSheet(state, 'fa4', 'sofar'),
      buildStyledComSheet(state, 'sa2_80', 'sofar'),
      buildStyledComSheet(state, 'sa2', 'sofar'),
      buildStyledProgReportSheet(state)
    ];
    const outName = filename || `TG_CCE_Class_${cls}_${state.school.section}_${state.school.academicYear}.xlsx`.replace(/\s+/g, '_');
    global.StyledXLSX.writeWorkbook(sheets, outName);
  }

  function triggerDownload(href, name) {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function downloadBlankTemplate(mode) {
    if (mode === '6' || mode === 'VI' || mode === 'VII') {
      triggerDownload('templates/TG_CCE_Template_Class_VI_VII_6_Subjects.xlsx', 'TG_CCE_Template_Class_VI_VII_6_Subjects.xlsx');
    } else {
      triggerDownload('templates/TG_CCE_Template_Class_VIII_X_7_Subjects.xlsx', 'TG_CCE_Template_Class_VIII_X_7_Subjects.xlsx');
    }
  }

  global.ExcelIO = {
    parseWorkbookToState,
    exportStateToExcel,
    exportSingleComToExcel,
    buildComSheetAoA,
    downloadBlankTemplate
  };
})(window);
