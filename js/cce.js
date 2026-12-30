/* ==========================================================================
   Telangana State CCE Calculation Engine
   Verified against uploaded 9-sheet Excel workbook (TELANGANA MODEL SCHOOL)
   ========================================================================== */
(function (global) {
  'use strict';

  const CLASS_OPTIONS = ['VI', 'VII', 'VIII', 'IX', 'X'];

  const SUBJECTS_7 = [
    { id: 'tel', name: 'TELUGU',       short: 'TEL', faToolMax: 5,   faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'hin', name: 'HINDI',        short: 'HIN', faToolMax: 5,   faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: true  },
    { id: 'eng', name: 'ENGLISH',      short: 'ENG', faToolMax: 5,   faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'mat', name: 'MATHEMATICS',  short: 'MAT', faToolMax: 5,   faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'ps',  name: 'PHY SCIENCE',  short: 'PS',  faToolMax: 2.5, faMax: 10, saMax: 40, totalMax: 50,  scale: 2, isSecondLang: false },
    { id: 'bs',  name: 'BIO SCIENCE',  short: 'BS',  faToolMax: 2.5, faMax: 10, saMax: 40, totalMax: 50,  scale: 2, isSecondLang: false },
    { id: 'soc', name: 'SOCIAL',       short: 'SOC', faToolMax: 5,   faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false }
  ];

  // Classes VI & VII: 6 core subjects (Bio Science excluded; Science awarded full 20M FA / 80M SA under `ps` key)
  const SUBJECTS_6 = [
    { id: 'tel', name: 'TELUGU',          short: 'TEL', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'hin', name: 'HINDI',           short: 'HIN', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: true  },
    { id: 'eng', name: 'ENGLISH',         short: 'ENG', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'mat', name: 'MATHEMATICS',     short: 'MAT', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'ps',  name: 'GENERAL SCIENCE', short: 'SCI', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false },
    { id: 'soc', name: 'SOCIAL',          short: 'SOC', faToolMax: 5, faMax: 20, saMax: 80, totalMax: 100, scale: 1, isSecondLang: false }
  ];

  // Backwards-compatible default full key list (7 keys)
  const SUBJECTS = SUBJECTS_7;

  function normalizeClassName(className) {
    const s = String(className || 'VIII').trim().toUpperCase().replace(/^CLASS\s+/, '');
    if (s === '6' || s === '6TH' || s === 'VI') return 'VI';
    if (s === '7' || s === '7TH' || s === 'VII') return 'VII';
    if (s === '8' || s === '8TH' || s === 'VIII') return 'VIII';
    if (s === '9' || s === '9TH' || s === 'IX') return 'IX';
    if (s === '10' || s === '10TH' || s === 'X') return 'X';
    return s || 'VIII';
  }

  function isSixSubjectClass(className) {
    const norm = normalizeClassName(className);
    return norm === 'VI' || norm === 'VII';
  }

  function getSubjectsForClass(className) {
    return isSixSubjectClass(className) ? SUBJECTS_6 : SUBJECTS_7;
  }

  const CO_CURRICULAR = [
    { id: 've',   name: 'Value Education & Life Skills', short: 'VE & LS', maxPerTerm: 50, totalMax: 100 },
    { id: 'arts', name: 'Arts & Cultural Education',     short: 'Arts',    maxPerTerm: 50, totalMax: 100 },
    { id: 'hpe',  name: 'Health & Physical Education',   short: 'HPE',     maxPerTerm: 50, totalMax: 100 },
    { id: 'wce',  name: 'Work & Computer Education',     short: 'Work/IT', maxPerTerm: 50, totalMax: 100 }
  ];

  const MONTHS = [
    { key: 'jun', label: 'JUN', full: 'June' },
    { key: 'jul', label: 'JUL', full: 'July' },
    { key: 'aug', label: 'AUG', full: 'August' },
    { key: 'sep', label: 'SEP', full: 'September' },
    { key: 'oct', label: 'OCT', full: 'October' },
    { key: 'nov', label: 'NOV', full: 'November' },
    { key: 'dec', label: 'DEC', full: 'December' },
    { key: 'jan', label: 'JAN', full: 'January' },
    { key: 'feb', label: 'FEB', full: 'February' },
    { key: 'mar', label: 'MAR', full: 'March' },
    { key: 'apr', label: 'APR', full: 'April' }
  ];

  const FA_KEYS = ['fa1', 'fa2', 'fa3', 'fa4'];
  const FA_LABELS = { fa1: 'FA I', fa2: 'FA II', fa3: 'FA III', fa4: 'FA IV' };
  const SA_KEYS = ['sa1', 'sa2'];
  const SA_LABELS = { sa1: 'SA I', sa2: 'SA II' };

  const FA_GRADE_SCALE = [
    { min: 0,    grade: 'E' },
    { min: 7,    grade: 'D' },
    { min: 8.5,  grade: 'C2' },
    { min: 10.5, grade: 'C1' },
    { min: 12.5, grade: 'B2' },
    { min: 14.5, grade: 'B1' },
    { min: 16.5, grade: 'A2' },
    { min: 18.5, grade: 'A1' }
  ];

  // Main Subjects percentage grade scale (Telangana CCE / SSC)
  const PCT_GRADE_SCALE = [
    { min: 0,  grade: 'E',  gp: 3 },
    { min: 35, grade: 'D',  gp: 4 },
    { min: 41, grade: 'C2', gp: 5 },
    { min: 51, grade: 'C1', gp: 6 },
    { min: 61, grade: 'B2', gp: 7 },
    { min: 71, grade: 'B1', gp: 8 },
    { min: 81, grade: 'A2', gp: 9 },
    { min: 91, grade: 'A1', gp: 10 }
  ];

  // Second Language (Hindi) percentage grade scale
  const SECOND_LANG_PCT_SCALE = [
    { min: 0,  grade: 'E',  gp: 3 },
    { min: 20, grade: 'D',  gp: 4 },
    { min: 32, grade: 'C2', gp: 5 },
    { min: 44, grade: 'C1', gp: 6 },
    { min: 56, grade: 'B2', gp: 7 },
    { min: 68, grade: 'B1', gp: 8 },
    { min: 80, grade: 'A2', gp: 9 },
    { min: 91, grade: 'A1', gp: 10 }
  ];

  const GRADE_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'E'];

  const GRADE_TO_GP = {
    'A1': 10, 'A2': 9, 'B1': 8, 'B2': 7,
    'C1': 6,  'C2': 5, 'D': 4,  'E': 3
  };

  function isNum(v) {
    return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v);
  }

  function isAbsentVal(v) {
    if (typeof v !== 'string') return false;
    const s = v.trim().toUpperCase();
    return s === 'A' || s === 'AB';
  }

  function parseMarkOrAbsent(v) {
    if (isAbsentVal(v)) return 'A';
    return toNumOrNull(v);
  }

  function fmtMarkOrAb(v, decimals) {
    if (isAbsentVal(v)) return 'A';
    return fmtMark(v, decimals);
  }

  function toNumOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v).trim();
    if (!s || s === '-' || s.toUpperCase() === 'AB' || s.toUpperCase() === 'NA') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  // Excel-compatible ROUND(x, 0) for non-negative numbers
  function roundHalfUp(x) {
    if (!isNum(x)) return 0;
    return x >= 0 ? Math.floor(x + 0.5 + 1e-12) : -Math.floor(-x + 0.5 + 1e-12);
  }

  // FA grade lookup (Main subjects: 20M Excel scale; Second Language Hindi: exact Second Language % bands)
  function getFaGrade(score, scaleFactor, isSecondLang) {
    if (!isNum(score)) return '';
    const v = score * (scaleFactor || 1);
    if (isSecondLang) {
      return getPctGrade((v * 100) / 20, true);
    }
    let g = 'E';
    for (let i = 0; i < FA_GRADE_SCALE.length; i++) {
      if (v >= FA_GRADE_SCALE[i].min) g = FA_GRADE_SCALE[i].grade;
    }
    return g;
  }

  // Percentage grade lookup (supports Main Subjects and Second Language Hindi)
  function getPctGrade(pct, isSecondLang) {
    if (!isNum(pct)) return '';
    if (pct < 0) return 'E';
    const scale = isSecondLang ? SECOND_LANG_PCT_SCALE : PCT_GRADE_SCALE;
    let g = 'E';
    for (let i = 0; i < scale.length; i++) {
      if (pct >= scale[i].min) g = scale[i].grade;
    }
    return g;
  }

  function getGradePoint(grade) {
    return Object.prototype.hasOwnProperty.call(GRADE_TO_GP, grade) ? GRADE_TO_GP[grade] : null;
  }

  function fmtMark(v, decimals) {
    if (v === null || v === undefined || v === '') return '';
    if (!isNum(v)) return String(v);
    if (typeof decimals === 'number') return v.toFixed(decimals);
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  }

  function getGradeClass(grade) {
    if (!grade) return 'grade-empty';
    const g = String(grade).toUpperCase();
    if (g === 'A1' || g === 'A2') return 'grade-a';
    if (g === 'B1' || g === 'B2') return 'grade-b';
    if (g === 'C1' || g === 'C2') return 'grade-c';
    if (g === 'D') return 'grade-d';
    if (g === 'E') return 'grade-e';
    return 'grade-empty';
  }

  // Compute full CCE Progress Report for a single student
  function computeStudentReport(student, workingDays, className) {
    const activeSubjects = getSubjectsForClass(className);
    const subjectRows = activeSubjects.map((subj) => {
      const fa = {};
      FA_KEYS.forEach((fk) => {
        const raw = student[fk] && Array.isArray(student[fk][subj.id]) ? student[fk][subj.id] : [null, null, null, null];
        const tools = [0, 1, 2, 3].map((idx) => toNumOrNull(raw[idx]));
        const toolsAbsent = [0, 1, 2, 3].map((idx) => isAbsentVal(raw[idx]));
        const allAbsent = toolsAbsent.every(Boolean);
        const hasAny = tools.some((x) => x !== null) || toolsAbsent.some(Boolean);
        const rawSum = tools.reduce((acc, x) => acc + (x !== null ? x : 0), 0);
        const total = hasAny ? roundHalfUp(rawSum) : null;
        const grade = allAbsent ? 'E' : (hasAny ? getFaGrade(total, subj.scale, subj.isSecondLang) : '');
        fa[fk] = { tools, toolsAbsent, isAbsent: allAbsent, hasAny, rawSum, total, grade };
      });

      // SA I term
      const fa12HasAny = fa.fa1.hasAny || fa.fa2.hasAny;
      const fa12Avg = fa12HasAny
        ? roundHalfUp(((fa.fa1.total || 0) + (fa.fa2.total || 0)) / 2)
        : null;
      const fa12Grade = fa12HasAny ? getFaGrade(fa12Avg, subj.scale, subj.isSecondLang) : '';

      const sa1Raw = student.sa1 ? student.sa1[subj.id] : null;
      const sa1Absent = isAbsentVal(sa1Raw);
      const sa1Mark = sa1Absent ? 0 : (student.sa1 ? toNumOrNull(sa1Raw) : null);
      const sa1Pct = sa1Mark !== null ? (sa1Mark * 100) / subj.saMax : null;
      const sa1Grade = sa1Absent ? 'E' : (sa1Pct !== null ? getPctGrade(sa1Pct, subj.isSecondLang) : '');

      const sa1CombinedHasAny = fa12Avg !== null || sa1Mark !== null || sa1Absent;
      const sa1Total = sa1CombinedHasAny ? (fa12Avg || 0) + (sa1Mark || 0) : null;
      const sa1TotalPct = sa1Total !== null ? sa1Total * subj.scale : null;
      const sa1TotalGrade = sa1Absent ? 'E' : (sa1TotalPct !== null ? getPctGrade(sa1TotalPct, subj.isSecondLang) : '');

      // SA II & Annual Result
      const fa1234HasAny = fa.fa1.hasAny || fa.fa2.hasAny || fa.fa3.hasAny || fa.fa4.hasAny;
      const fa4Avg = fa1234HasAny
        ? roundHalfUp(((fa.fa1.total || 0) + (fa.fa2.total || 0) + (fa.fa3.total || 0) + (fa.fa4.total || 0)) / 4)
        : null;
      const fa4Grade = fa1234HasAny ? getFaGrade(fa4Avg, subj.scale, subj.isSecondLang) : '';

      const sa2Raw = student.sa2 ? student.sa2[subj.id] : null;
      const sa2Absent = isAbsentVal(sa2Raw);
      const sa2Mark = sa2Absent ? 0 : (student.sa2 ? toNumOrNull(sa2Raw) : null);
      const sa2Pct = sa2Mark !== null ? (sa2Mark * 100) / subj.saMax : null;
      const sa2Grade = sa2Absent ? 'E' : (sa2Pct !== null ? getPctGrade(sa2Pct, subj.isSecondLang) : '');

      const annualHasAny = fa4Avg !== null || sa2Mark !== null || sa2Absent;
      const annualTotal = annualHasAny ? (fa4Avg || 0) + (sa2Mark || 0) : null;
      const annualPct = annualTotal !== null ? annualTotal * subj.scale : null;
      const annualGrade = sa2Absent ? 'E' : (annualPct !== null ? getPctGrade(annualPct, subj.isSecondLang) : '');
      const annualGp = annualGrade ? getGradePoint(annualGrade) : null;

      return {
        subject: subj,
        fa,
        term1: {
          faAvg: fa12Avg,
          faGrade: fa12Grade,
          saMark: sa1Mark,
          saAbsent: sa1Absent,
          saPct: sa1Pct,
          saGrade: sa1Grade,
          total: sa1Total,
          totalPct: sa1TotalPct,
          totalGrade: sa1TotalGrade
        },
        annual: {
          faAvg: fa4Avg,
          faGrade: fa4Grade,
          saMark: sa2Mark,
          saAbsent: sa2Absent,
          saPct: sa2Pct,
          saGrade: sa2Grade,
          total: annualTotal,
          totalPct: annualPct,
          totalGrade: annualGrade,
          gp: annualGp
        }
      };
    });

    // Totals row calculations (120M for FAs, 600M for SA1/SA2 Combined)
    const totals = {};
    FA_KEYS.forEach((fk) => {
      const any = subjectRows.some((r) => r.fa[fk].total !== null);
      const sum = subjectRows.reduce((acc, r) => acc + (r.fa[fk].total || 0), 0);
      const pct = any ? (sum * 100) / 120 : null;
      totals[fk] = { total: any ? sum : null, pct, grade: pct !== null ? getPctGrade(pct) : '' };
    });

    const sa1Any = subjectRows.some((r) => r.term1.total !== null);
    const sa1GrandTotal = subjectRows.reduce((acc, r) => acc + (r.term1.total || 0), 0);
    const sa1GrandPct = sa1Any ? (sa1GrandTotal * 100) / 600 : null;
    const sa1GrandGrade = sa1GrandPct !== null ? getPctGrade(sa1GrandPct) : '';

    const annualAny = subjectRows.some((r) => r.annual.total !== null);
    const annualGrandTotal = subjectRows.reduce((acc, r) => acc + (r.annual.total || 0), 0);
    const annualGrandPct = annualAny ? (annualGrandTotal * 100) / 600 : null;
    const annualGrandGrade = annualGrandPct !== null ? getPctGrade(annualGrandPct) : '';
    const excelOverallGpa = annualGrandGrade ? getGradePoint(annualGrandGrade) : null;

    // Subject-averaged GPA (for comparison alongside Excel's overall-grade GPA)
    const gpValues = subjectRows.map((r) => r.annual.gp).filter((x) => x !== null);
    const avgSubjectGpa = gpValues.length > 0
      ? Math.round((gpValues.reduce((a, b) => a + b, 0) / gpValues.length) * 100) / 100
      : null;

    const failedSubjectsTerm1 = subjectRows.filter((r) => r.term1.totalGrade === 'E').map((r) => r.subject.short);
    const failedSubjectsAnnual = subjectRows.filter((r) => r.annual.totalGrade === 'E').map((r) => r.subject.short);

    // Co-curricular
    const coRows = CO_CURRICULAR.map((cc) => {
      const sa1 = student.co && student.co.sa1 ? toNumOrNull(student.co.sa1[cc.id]) : null;
      const sa2 = student.co && student.co.sa2 ? toNumOrNull(student.co.sa2[cc.id]) : null;
      const any = sa1 !== null || sa2 !== null;
      const total = any ? (sa1 || 0) + (sa2 || 0) : null;
      const grade = total !== null ? getPctGrade(total) : '';
      return { item: cc, sa1, sa2, total, grade };
    });

    const coSa1Any = coRows.some((r) => r.sa1 !== null);
    const coSa2Any = coRows.some((r) => r.sa2 !== null);
    const coSa1Total = coRows.reduce((a, r) => a + (r.sa1 || 0), 0);
    const coSa2Total = coRows.reduce((a, r) => a + (r.sa2 || 0), 0);
    const coGrandAny = coSa1Any || coSa2Any;
    const coGrandTotal = coSa1Total + coSa2Total;
    const coGrandPct = coGrandAny ? (coGrandTotal * 100) / 400 : null;
    const coGrandGrade = coGrandPct !== null ? getPctGrade(coGrandPct) : '';

    // Attendance
    const totalWorkingDays = MONTHS.reduce((acc, m) => acc + (toNumOrNull(workingDays[m.key]) || 0), 0);
    const monthlyAttendance = MONTHS.map((m) => {
      const wd = toNumOrNull(workingDays[m.key]) || 0;
      const present = student.attendance ? toNumOrNull(student.attendance[m.key]) : null;
      const pct = wd > 0 && present !== null ? (present * 100) / wd : (wd > 0 ? 0 : null);
      const pctRounded = pct !== null ? roundHalfUp(pct) : null;
      return { key: m.key, label: m.label, full: m.full, workingDays: wd, present, pct, pctRounded };
    });
    const totalPresent = monthlyAttendance.reduce((acc, m) => acc + (m.present || 0), 0);
    const attendancePctExact = totalWorkingDays > 0 ? (totalPresent * 100) / totalWorkingDays : 0;
    const attendancePctRounded = totalWorkingDays > 0 ? roundHalfUp(attendancePctExact) : 0;

    return {
      student,
      subjects: subjectRows,
      totals,
      term1Total: { total: sa1Any ? sa1GrandTotal : null, pct: sa1GrandPct, grade: sa1GrandGrade },
      annualTotal: {
        total: annualAny ? annualGrandTotal : null,
        pct: annualGrandPct,
        grade: annualGrandGrade,
        gpa: excelOverallGpa,
        avgSubjectGpa
      },
      failedSubjectsTerm1,
      failedSubjectsAnnual,
      coCurricular: {
        rows: coRows,
        sa1Total: coSa1Any ? coSa1Total : null,
        sa2Total: coSa2Any ? coSa2Total : null,
        total: coGrandAny ? coGrandTotal : null,
        pct: coGrandPct,
        grade: coGrandGrade
      },
      attendance: {
        months: monthlyAttendance,
        totalWorkingDays,
        totalPresent,
        pctExact: attendancePctExact,
        pctRounded: attendancePctRounded
      }
    };
  }

  function computeAttendanceSummary(students, workingDays) {
    const boys = students.filter((s) => s.sex === 'B');
    const girls = students.filter((s) => s.sex === 'G');
    const totalStudents = students.length;

    const monthlySlabs = MONTHS.map((m) => {
      const wd = toNumOrNull(workingDays[m.key]) || 0;
      const slab = {
        key: m.key,
        label: m.label,
        full: m.full,
        workingDays: wd,
        low: { b: 0, g: 0, t: 0 },
        mid: { b: 0, g: 0, t: 0 },
        high: { b: 0, g: 0, t: 0 },
        tot: { b: 0, g: 0, t: 0 },
        avgRoll: { b: 0, g: 0, t: 0 },
        avgAtt: { b: 0, g: 0, t: 0 }
      };

      let sumPresentB = 0, sumPresentG = 0;

      students.forEach((s) => {
        const present = s.attendance ? (toNumOrNull(s.attendance[m.key]) || 0) : 0;
        const pct = wd > 0 ? (present * 100) / wd : 0;
        const isBoy = s.sex === 'B';
        const isGirl = s.sex === 'G';
        if (isBoy) sumPresentB += present;
        if (isGirl) sumPresentG += present;

        if (pct < 50) {
          if (isBoy) slab.low.b++;
          if (isGirl) slab.low.g++;
          slab.low.t++;
        } else if (pct < 80) {
          if (isBoy) slab.mid.b++;
          if (isGirl) slab.mid.g++;
          slab.mid.t++;
        } else {
          if (isBoy) slab.high.b++;
          if (isGirl) slab.high.g++;
          slab.high.t++;
        }
        if (isBoy) slab.tot.b++;
        if (isGirl) slab.tot.g++;
        slab.tot.t++;
      });

      const sumPresentT = sumPresentB + sumPresentG;
      if (wd > 0) {
        slab.avgRoll.b = sumPresentB / wd;
        slab.avgRoll.g = sumPresentG / wd;
        slab.avgRoll.t = sumPresentT / wd;
      }
      slab.avgAtt.b = boys.length > 0 ? sumPresentB / boys.length : 0;
      slab.avgAtt.g = girls.length > 0 ? sumPresentG / girls.length : 0;
      slab.avgAtt.t = totalStudents > 0 ? sumPresentT / totalStudents : 0;

      return slab;
    });

    const totalWorkingDays = MONTHS.reduce((acc, m) => acc + (toNumOrNull(workingDays[m.key]) || 0), 0);

    return {
      counts: { boys: boys.length, girls: girls.length, total: totalStudents },
      totalWorkingDays,
      monthlySlabs
    };
  }

  function computeClassAnalytics(students, workingDays, className) {
    const activeSubjects = getSubjectsForClass(className);
    const reports = students.map((s) => computeStudentReport(s, workingDays, className));
    const gradeDistAnnual = {};
    const gradeDistTerm1 = {};
    GRADE_ORDER.forEach((g) => {
      gradeDistAnnual[g] = 0;
      gradeDistTerm1[g] = 0;
    });

    reports.forEach((r) => {
      if (r.annualTotal.grade && Object.prototype.hasOwnProperty.call(gradeDistAnnual, r.annualTotal.grade)) {
        gradeDistAnnual[r.annualTotal.grade]++;
      }
      if (r.term1Total.grade && Object.prototype.hasOwnProperty.call(gradeDistTerm1, r.term1Total.grade)) {
        gradeDistTerm1[r.term1Total.grade]++;
      }
    });

    const subjectStats = activeSubjects.map((subj, idx) => {
      const sa1Vals = [], sa2Vals = [], annVals = [];
      let passCount = 0, failCount = 0, maxAnn = -1, minAnn = Infinity;
      const gradeCounts = {};
      GRADE_ORDER.forEach((g) => { gradeCounts[g] = 0; });

      reports.forEach((r) => {
        const sr = r.subjects[idx];
        if (sr.term1.totalPct !== null) sa1Vals.push(sr.term1.totalPct);
        if (sr.annual.saPct !== null) sa2Vals.push(sr.annual.saPct);
        if (sr.annual.totalPct !== null) {
          annVals.push(sr.annual.totalPct);
          if (sr.annual.totalPct > maxAnn) maxAnn = sr.annual.totalPct;
          if (sr.annual.totalPct < minAnn) minAnn = sr.annual.totalPct;
          if (sr.annual.totalGrade === 'E') failCount++;
          else passCount++;
          if (sr.annual.totalGrade) gradeCounts[sr.annual.totalGrade]++;
        }
      });

      const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
      return {
        subject: subj,
        term1AvgPct: avg(sa1Vals),
        sa2AvgPct: avg(sa2Vals),
        annualAvgPct: avg(annVals),
        maxPct: maxAnn >= 0 ? maxAnn : 0,
        minPct: minAnn < Infinity ? minAnn : 0,
        passCount,
        failCount,
        passRate: (passCount + failCount) > 0 ? (passCount * 100) / (passCount + failCount) : 0,
        gradeCounts
      };
    });

    const validAnnualReports = reports.filter((r) => r.annualTotal.total !== null);
    const ranked = [...validAnnualReports].sort((a, b) => (b.annualTotal.total || 0) - (a.annualTotal.total || 0));
    const avgAnnualPct = validAnnualReports.length
      ? validAnnualReports.reduce((acc, r) => acc + (r.annualTotal.pct || 0), 0) / validAnnualReports.length
      : 0;
    const avgAttendancePct = reports.length
      ? reports.reduce((acc, r) => acc + r.attendance.pctExact, 0) / reports.length
      : 0;
    const overallPassCount = validAnnualReports.filter((r) => r.failedSubjectsAnnual.length === 0).length;

    return {
      reports,
      totalStudents: students.length,
      avgAnnualPct,
      avgAttendancePct,
      overallPassCount,
      overallPassRate: validAnnualReports.length ? (overallPassCount * 100) / validAnnualReports.length : 0,
      gradeDistAnnual,
      gradeDistTerm1,
      subjectStats,
      topPerformers: ranked.slice(0, 8),
      needsAttention: reports
        .filter((r) => r.failedSubjectsAnnual.length > 0 || r.attendance.pctExact < 60)
        .sort((a, b) => b.failedSubjectsAnnual.length - a.failedSubjectsAnnual.length || a.attendance.pctExact - b.attendance.pctExact)
    };
  }

  function fillMissingMarksWithZero(targetState) {
    if (!targetState || !Array.isArray(targetState.students)) return 0;
    let filled = 0;
    targetState.students.forEach((stu) => {
      FA_KEYS.forEach((fk) => {
        stu[fk] = stu[fk] || {};
        SUBJECTS.forEach((subj) => {
          if (!Array.isArray(stu[fk][subj.id])) {
            stu[fk][subj.id] = [0, 0, 0, 0];
            filled += 4;
            return;
          }
          for (let i = 0; i < 4; i++) {
            const rv = stu[fk][subj.id][i];
            if (!isAbsentVal(rv) && toNumOrNull(rv) === null) {
              stu[fk][subj.id][i] = 0;
              filled++;
            }
          }
        });
      });

      SA_KEYS.forEach((sk) => {
        stu[sk] = stu[sk] || {};
        SUBJECTS.forEach((subj) => {
          const rv = stu[sk][subj.id];
          if (!isAbsentVal(rv) && toNumOrNull(rv) === null) {
            stu[sk][subj.id] = 0;
            filled++;
          }
        });

        stu.co = stu.co || {};
        stu.co[sk] = stu.co[sk] || {};
        CO_CURRICULAR.forEach((cc) => {
          const rv = stu.co[sk][cc.id];
          if (!isAbsentVal(rv) && toNumOrNull(rv) === null) {
            stu.co[sk][cc.id] = 0;
            filled++;
          }
        });
      });
    });
    return filled;
  }

  function createEmptyStudent(rollNo, name, sex, fatherName) {
    const emptyFa = () => {
      const obj = {};
      SUBJECTS.forEach((s) => { obj[s.id] = [0, 0, 0, 0]; });
      return obj;
    };
    const emptySa = () => {
      const obj = {};
      SUBJECTS.forEach((s) => { obj[s.id] = 0; });
      return obj;
    };
    const emptyCo = () => {
      const obj = {};
      CO_CURRICULAR.forEach((c) => { obj[c.id] = 0; });
      return obj;
    };
    const emptyAtt = {};
    MONTHS.forEach((m) => { emptyAtt[m.key] = null; });

    return {
      id: 'stu_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      rollNo: rollNo !== undefined ? rollNo : null,
      name: name || '',
      fatherName: fatherName || '',
      sex: sex || 'B',
      fa1: emptyFa(),
      fa2: emptyFa(),
      fa3: emptyFa(),
      fa4: emptyFa(),
      sa1: emptySa(),
      sa2: emptySa(),
      co: { sa1: emptyCo(), sa2: emptyCo() },
      attendance: emptyAtt,
      remarks: { sa1: '', sa2: '' },
      health: { height: '', weight: '', vision: '', bloodGroup: '', notes: '' }
    };
  }

  function createBlankState(className) {
    const cls = normalizeClassName(className || 'VIII');
    return {
      school: {
        name: 'YOUR SCHOOL NAME',
        location: 'VILLAGE / MANDAL, DISTRICT',
        academicYear: '2025-26',
        className: cls,
        section: 'A',
        principalName: '',
        classTeacher: ''
      },
      workingDays: {
        jun: 15, jul: 23, aug: 21, sep: 21, oct: 20, nov: 24,
        dec: 23, jan: 18, feb: 22, mar: 22, apr: 18
      },
      students: [],
      selectedRoll: null,
      lastImportedFile: 'Blank Workspace (No Excel uploaded yet)',
      _missingMarksZeroed: true
    };
  }

  function formatMonthListLabel(selectedMonths, suffix) {
    if (!selectedMonths.length) return suffix === 'SO FAR' ? 'SO FAR (NONE ENTERED)' : 'NONE SELECTED';
    const tail = suffix ? ` (${suffix})` : '';
    if (selectedMonths.length === 1) return `${selectedMonths[0].label}${tail}`;
    const indices = selectedMonths.map((m) => MONTHS.findIndex((x) => x.key === m.key));
    const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
    if (isContiguous) {
      return `${selectedMonths[0].label}–${selectedMonths[selectedMonths.length - 1].label}${tail}`;
    }
    return `${selectedMonths.map((m) => m.label).join(', ')}${tail}`;
  }

  function getAttendPeriodInfo(students, workingDays, periodKey, customMonthKeys) {
    const key = periodKey || 'sofar';
    let months = MONTHS;
    let label = 'FULL YEAR';

    if (key === 'sofar') {
      months = MONTHS.filter((m) =>
        (students || []).some((s) => toNumOrNull(s.attendance && s.attendance[m.key]) !== null)
      );
      label = formatMonthListLabel(months, 'SO FAR');
    } else if (key === 'custom') {
      const allowed = new Set(Array.isArray(customMonthKeys) ? customMonthKeys : []);
      months = MONTHS.filter((m) => allowed.has(m.key));
      label = formatMonthListLabel(months, '');
    } else if (key === 'fa1') {
      months = MONTHS.slice(0, 2);
      label = 'JUN & JUL';
    } else if (key === 'term1') {
      months = MONTHS.slice(0, 5);
      label = 'JUN TO OCT';
    } else if (key === 'term2') {
      months = MONTHS.slice(5);
      label = 'NOV TO APR';
    }

    const totalWorkingDays = months.reduce((acc, m) => acc + (toNumOrNull(workingDays && workingDays[m.key]) || 0), 0);
    return { key, months, label, totalWorkingDays };
  }

  function createDemoState(className) {
    const cls = normalizeClassName(className || 'VIII');
    const st = createBlankState(cls);
    st.school.name = 'TELANGANA MODEL SCHOOL (DEMO)';
    st.school.location = 'PEBBAIR, WANAPARTHY (DISTRICT)';
    st.school.academicYear = '2025-26';
    st.school.section = 'A';
    st.school.classTeacher = 'SMT. LAKSHMI DEVI';
    st.school.principalName = 'SRI VENKATESWARA RAO';
    st.lastImportedFile = 'Demo Dataset (10 Sample Students)';

    // 5 Girls + 5 Boys spanning A1..E grades, with Hindi (2L) scores highlighting 2L vs Main scale
    const roster = [
      { roll: 1, name: 'ANANYA REDDY',     father: 'RAMESH REDDY',     sex: 'G', tier: 0.96, hinSa1: 74, hinSa2: 76, att: [15, 22, 20, 21] },
      { roll: 2, name: 'BHAVYA SRI',       father: 'SRINIVASULU',      sex: 'G', tier: 0.87, hinSa1: 65, hinSa2: 66, att: [14, 21, 19, 20] },
      { roll: 3, name: 'CHARANYA DEVI',    father: 'NARASIMHA',        sex: 'G', tier: 0.77, hinSa1: 56, hinSa2: 58, att: [13, 20, 18, 19] },
      { roll: 4, name: 'DEEPIKA RANI',     father: 'MALLIKARJUN',      sex: 'G', tier: 0.65, hinSa1: 48, hinSa2: 50, att: [14, 19, 17, 18] },
      { roll: 5, name: 'GEETHANJALI',      father: 'PRABHAKAR',        sex: 'G', tier: 0.52, hinSa1: 37, hinSa2: 38, att: [12, 18, 16, 17] },
      { roll: 6, name: 'ARJUN KUMAR',      father: 'VENKATAIAH',       sex: 'B', tier: 0.83, hinSa1: 62, hinSa2: 64, att: [15, 21, 20, 19] },
      { roll: 7, name: 'KARTHIK VARMA',    father: 'SURESH VARMA',     sex: 'B', tier: 0.72, hinSa1: 52, hinSa2: 54, att: [13, 20, 19, 18] },
      { roll: 8, name: 'NIKHIL TEJA',      father: 'RAMESH BABU',      sex: 'B', tier: 0.46, hinSa1: 32, hinSa2: 34, att: [11, 16, 14, 15] },
      { roll: 9, name: 'ROHITH NAIDU',     father: 'KRISHNAIAH',       sex: 'B', tier: 0.38, hinSa1: 20, hinSa2: 22, att: [10, 14, 12, 13] },
      { roll: 10, name: 'SAI KIRAN',       father: 'BALAIAH',          sex: 'B', tier: 0.25, hinSa1: 12, hinSa2: 14, att: [8, 11, 10, 10] }
    ];

    const snapQ = (v, max) => Math.max(0, Math.min(max, Math.round(v * 4) / 4));
    const snapI = (v, max) => Math.max(0, Math.min(max, Math.round(v)));

    st.students = roster.map((p, idx) => {
      const stu = createEmptyStudent(p.roll, p.name, p.sex, p.father);
      stu.id = `demo_stu_${p.roll}`;

      // Academic marks for all 7 keys (safe for both 6-subject & 7-subject modes)
      SUBJECTS_7.forEach((subj, si) => {
        const wobble = ((si % 3) - 1) * 0.04;
        const fRatio = Math.max(0.15, Math.min(1, p.tier + wobble));
        FA_KEYS.forEach((fk, fi) => {
          const fw = (fi - 1.5) * 0.025;
          const tBase = subj.faToolMax * Math.max(0.15, Math.min(1, fRatio + fw));
          stu[fk][subj.id] = [
            snapQ(tBase, subj.faToolMax),
            snapQ(Math.min(subj.faToolMax, tBase * 1.03), subj.faToolMax),
            snapQ(Math.max(0, tBase * 0.97), subj.faToolMax),
            snapQ(tBase, subj.faToolMax)
          ];
        });

        if (subj.id === 'hin') {
          stu.sa1[subj.id] = p.hinSa1;
          stu.sa2[subj.id] = p.hinSa2;
        } else {
          stu.sa1[subj.id] = snapI(subj.saMax * Math.max(0.12, Math.min(0.99, p.tier + wobble)), subj.saMax);
          stu.sa2[subj.id] = snapI(subj.saMax * Math.max(0.15, Math.min(1, p.tier + wobble + 0.03)), subj.saMax);
        }
      });

      // Co-Curricular marks (50M each)
      CO_CURRICULAR.forEach((cc, ci) => {
        const cRatio = Math.max(0.45, Math.min(0.98, p.tier + 0.08 + (ci % 2) * 0.03));
        stu.co.sa1[cc.id] = snapI(50 * cRatio, 50);
        stu.co.sa2[cc.id] = snapI(50 * Math.min(1, cRatio + 0.02), 50);
      });

      // Enter attendance ONLY for JUN, JUL, AUG, SEP so "So Far Entered (Auto)" shows 80D cleanly
      ['jun', 'jul', 'aug', 'sep'].forEach((mk, mi) => {
        stu.attendance[mk] = p.att[mi];
      });

      stu.health = {
        height: String(142 + idx * 2),
        weight: String(36 + idx * 1.5),
        vision: '6/6',
        bloodGroup: ['O+', 'A+', 'B+', 'AB+', 'O+', 'B+', 'A+', 'O-', 'B+', 'A+'][idx]
      };
      stu.remarks = {
        sa1: p.tier >= 0.7 ? 'Very good progress. Keep it up!' : p.tier >= 0.45 ? 'Consistent effort; focus on practice.' : 'Needs extra guidance in weak areas.',
        sa2: p.tier >= 0.7 ? 'Excellent year-end performance.' : p.tier >= 0.45 ? 'Satisfactory improvement.' : 'Attended remedial classes.'
      };
      return stu;
    });

    st.selectedRoll = 1;
    return st;
  }

  function buildMarkSelectOptions(max, step, currentVal, allowBlank) {
    const isAb = isAbsentVal(currentVal);
    const cur = isAb ? null : toNumOrNull(currentVal);
    const vals = [];
    const safeMax = Math.max(0, Number(max) || 0);
    const count = Math.round(safeMax / step);
    for (let i = 0; i <= count; i++) {
      vals.push(Math.round(i * step * 100) / 100);
    }
    if (cur !== null && !vals.some((v) => Math.abs(v - cur) < 0.001)) {
      vals.push(cur);
      vals.sort((a, b) => a - b);
    }
    const opts = allowBlank
      ? [`<option value="" ${!isAb && cur === null ? 'selected' : ''}>—</option>`]
      : [];
    opts.push(`<option value="A" ${isAb ? 'selected' : ''}>A (Absent)</option>`);
    vals.forEach((v) => {
      const sel = !isAb && cur !== null && Math.abs(v - cur) < 0.001 ? 'selected' : '';
      opts.push(`<option value="${v}" ${sel}>${v}</option>`);
    });
    return opts.join('');
  }

  global.CCE = {
    CLASS_OPTIONS,
    SUBJECTS,
    SUBJECTS_6,
    SUBJECTS_7,
    normalizeClassName,
    isSixSubjectClass,
    getSubjectsForClass,
    CO_CURRICULAR,
    MONTHS,
    FA_KEYS,
    FA_LABELS,
    SA_KEYS,
    SA_LABELS,
    FA_GRADE_SCALE,
    PCT_GRADE_SCALE,
    SECOND_LANG_PCT_SCALE,
    GRADE_ORDER,
    GRADE_TO_GP,
    isNum,
    isAbsentVal,
    parseMarkOrAbsent,
    fmtMarkOrAb,
    toNumOrNull,
    roundHalfUp,
    getFaGrade,
    getPctGrade,
    getGradePoint,
    getGradeClass,
    fmtMark,
    computeStudentReport,
    computeAttendanceSummary,
    computeClassAnalytics,
    getAttendPeriodInfo,
    buildMarkSelectOptions,
    fillMissingMarksWithZero,
    createEmptyStudent,
    createBlankState,
    createDemoState
  };
})(window);
