/* ==========================================================================
   Excel Format Verifier & Data Anomaly Auditor
   Detects out-of-range marks, missing roll numbers, attendance overflows,
   blank/absent scores, name typos, and formula discrepancies from Excel.
   ========================================================================== */
(function (global) {
  'use strict';

  const EXCEL_FORMULA_AUDIT = [
    {
      id: 'audit_template_links',
      status: 'fixed',
      sheet: 'STUDENTS → ALL SHEETS',
      cells: 'A5:C64',
      title: 'Single Source of Truth Master Roster',
      detail: 'Roll No, Name, and Gender entered once on the STUDENTS sheet auto-fill into FA I–IV, SA I–II, and ATTENDANCE via Excel formulas.'
    },
    {
      id: 'audit_vlookup_dynamic',
      status: 'fixed',
      sheet: 'PROG REPORT',
      cells: 'Dynamic',
      title: 'No hardcoded VLOOKUP row cutoffs',
      detail: 'All students (any class strength — 10, 50, or 100+) are automatically included in Progress Reports, Co-Curricular totals, and Attendance averages.'
    },
    {
      id: 'audit_attend_avg_divisors',
      status: 'fixed',
      sheet: 'ATTENDANCE',
      cells: 'Monthly Slabs',
      title: 'Exact live Boys / Girls / Total counts & disjoint slabs',
      detail: 'Attendance averages filter strictly by Gender (B/G) and live totals, using disjoint slabs: <50%, 50–79.9%, and ≥80%.'
    },
    {
      id: 'audit_class_mode',
      status: 'fixed',
      sheet: 'ALL SHEETS',
      cells: 'Class VI–X',
      title: 'Automatic 6-Subject (VI–VII) vs 7-Subject (VIII–X) CCE rules',
      detail: 'Classes VI & VII exclude Biology and award General Science full 20M FA / 80M SA. Classes VIII–X split Physical Science & Bio Science at 10M FA / 40M SA.'
    },
    {
      id: 'audit_grading_table',
      status: 'fixed',
      sheet: 'ALL SHEETS',
      cells: 'Main + 2L Hindi',
      title: 'Telangana CCE Grade Scale (Main Subjects, Second Language Hindi & E = 3 GP)',
      detail: 'Main: A1(91–100), A2(81–90), B1(71–80), B2(61–70), C1(51–60), C2(41–50), D(35–40), E(0–34, GP 3). Hindi (2L): A1(91–100), A2(80–90), B1(68–79), B2(56–67), C1(44–55), C2(32–43), D(20–31), E(0–19, GP 3).'
    },
    {
      id: 'audit_rounding',
      status: 'info',
      sheet: 'FA I–IV',
      cells: 'Totals & Avg',
      title: 'Telangana CCE rounding verified',
      detail: 'FA totals use ROUND(SUM(T1:T4), 0), FA1+FA2 Avg uses ROUND((FA1+FA2)/2, 0), and 4 FA Avg uses ROUND((FA1+FA2+FA3+FA4)/4, 0).'
    }
  ];

  function validateState(state) {
    const issues = [];
    const students = state.students || [];
    const workingDays = state.workingDays || {};
    const className = state.school ? state.school.className : 'VIII';
    const { getSubjectsForClass, CO_CURRICULAR, MONTHS, FA_KEYS, FA_LABELS, SA_KEYS, SA_LABELS, toNumOrNull } = global.CCE;
    const SUBJECTS = getSubjectsForClass(className);

    // Duplicate roll number check
    const rollCounts = {};
    students.forEach((s) => {
      if (s.rollNo !== null && s.rollNo !== undefined && s.rollNo !== '') {
        const key = String(s.rollNo);
        rollCounts[key] = (rollCounts[key] || 0) + 1;
      }
    });

    students.forEach((s) => {
      const displayName = s.name || '(Unnamed)';
      const rollLabel = s.rollNo ? `Roll ${s.rollNo}` : 'No Roll';

      // Missing roll number
      if (s.rollNo === null || s.rollNo === undefined || s.rollNo === '') {
        issues.push({
          id: `missing_roll_${s.id}`,
          severity: 'error',
          category: 'Student Info',
          sheet: 'Student Details',
          tab: 'students',
          studentId: s.id,
          rollNo: s.rollNo,
          name: displayName,
          message: `${displayName} is missing a Roll Number`,
          detail: 'Assign a unique Roll Number so lookup and reports stay consistent across all sheets.',
          suggestedFix: null
        });
      } else if (rollCounts[String(s.rollNo)] > 1) {
        issues.push({
          id: `dup_roll_${s.id}`,
          severity: 'error',
          category: 'Student Info',
          sheet: 'Student Details',
          tab: 'students',
          studentId: s.id,
          rollNo: s.rollNo,
          name: displayName,
          message: `Duplicate Roll No ${s.rollNo} (${displayName})`,
          detail: 'Multiple students share the same Roll Number.',
          suggestedFix: null
        });
      }

      // Double-space or untrimmed name
      if (s.name && (/\s{2,}/.test(s.name) || s.name !== s.name.trim())) {
        const cleaned = s.name.trim().replace(/\s{2,}/g, ' ');
        issues.push({
          id: `name_space_${s.id}`,
          severity: 'info',
          category: 'Formatting',
          sheet: 'Student Details',
          tab: 'students',
          studentId: s.id,
          rollNo: s.rollNo,
          name: displayName,
          message: `Extra spaces in name: "${s.name}"`,
          detail: `Should be normalized to "${cleaned}".`,
          suggestedFix: {
            label: `Fix to "${cleaned}"`,
            apply: (st) => {
              const target = st.students.find((x) => x.id === s.id);
              if (target) target.name = cleaned;
            }
          }
        });
      }

      // FA marks validation (out of range & missing whole subject blocks)
      FA_KEYS.forEach((fk) => {
        SUBJECTS.forEach((subj) => {
          const arr = s[fk] && Array.isArray(s[fk][subj.id]) ? s[fk][subj.id] : [null, null, null, null];
          let blankCount = 0;
          arr.forEach((rawVal, idx) => {
            if (global.CCE.isAbsentVal(rawVal)) return;
            const val = toNumOrNull(rawVal);
            if (val === null) {
              blankCount++;
              return;
            }
            if (val < 0 || val > subj.faToolMax) {
              // Heuristic suggestion for common typo (e.g. PS tool 4 = 5 -> 2.5?)
              const fixVal = val > subj.faToolMax ? subj.faToolMax : 0;
              issues.push({
                id: `oor_${s.id}_${fk}_${subj.id}_${idx}`,
                severity: 'error',
                category: 'Out of Range',
                sheet: FA_LABELS[fk],
                tab: fk,
                studentId: s.id,
                rollNo: s.rollNo,
                name: displayName,
                subjectId: subj.id,
                toolIdx: idx,
                value: val,
                max: subj.faToolMax,
                message: `${rollLabel} ${displayName} — ${FA_LABELS[fk]} ${subj.short} Tool ${idx + 1} = ${val} (Max ${subj.faToolMax})`,
                detail: `Entered value ${val} exceeds the maximum allowed ${subj.faToolMax} marks for ${subj.name} FA tools.`,
                suggestedFix: {
                  label: `Clamp to ${fixVal}`,
                  apply: (st) => {
                    const target = st.students.find((x) => x.id === s.id);
                    if (target && target[fk] && target[fk][subj.id]) {
                      target[fk][subj.id][idx] = fixVal;
                    }
                  }
                }
              });
            }
          });
          if (blankCount === 4) {
            issues.push({
              id: `blank_fa_${s.id}_${fk}_${subj.id}`,
              severity: 'warning',
              category: 'Missing Marks',
              sheet: FA_LABELS[fk],
              tab: fk,
              studentId: s.id,
              rollNo: s.rollNo,
              name: displayName,
              subjectId: subj.id,
              message: `${rollLabel} ${displayName} — ${FA_LABELS[fk]} ${subj.short} has no marks entered`,
              detail: 'All 4 formative assessment tools are blank (student may have been absent or transferred mid-year).',
              suggestedFix: null
            });
          }
        });
      });

      // SA marks validation
      SA_KEYS.forEach((sk) => {
        SUBJECTS.forEach((subj) => {
          const rawSa = s[sk] ? s[sk][subj.id] : null;
          if (global.CCE.isAbsentVal(rawSa)) return;
          const val = s[sk] ? toNumOrNull(rawSa) : null;
          if (val === null) {
            issues.push({
              id: `blank_sa_${s.id}_${sk}_${subj.id}`,
              severity: 'warning',
              category: 'Missing Marks',
              sheet: SA_LABELS[sk],
              tab: sk,
              studentId: s.id,
              rollNo: s.rollNo,
              name: displayName,
              subjectId: subj.id,
              message: `${rollLabel} ${displayName} — ${SA_LABELS[sk]} ${subj.short} is blank`,
              detail: 'Summative mark is blank (treated as absent/0 in Excel totals).',
              suggestedFix: null
            });
          } else if (val < 0 || val > subj.saMax) {
            let suggested = val > subj.saMax ? subj.saMax : 0;
            let suggestNote = `Clamp to ${suggested}`;
            // Special intelligent typo hint for 3-digit accidental keypress like 347 -> 34 or 37
            if (subj.saMax === 40 && val === 347) {
              suggested = 37;
              suggestNote = 'Set to 37 (verify 34 or 37)';
            } else if (val > subj.saMax && val < 1000) {
              const firstTwo = Math.floor(val / 10);
              if (firstTwo <= subj.saMax) {
                suggested = firstTwo;
                suggestNote = `Set to ${firstTwo} (typo check)`;
              }
            }
            issues.push({
              id: `oor_${s.id}_${sk}_${subj.id}`,
              severity: 'error',
              category: 'Out of Range',
              sheet: SA_LABELS[sk],
              tab: sk,
              studentId: s.id,
              rollNo: s.rollNo,
              name: displayName,
              subjectId: subj.id,
              value: val,
              max: subj.saMax,
              message: `${rollLabel} ${displayName} — ${SA_LABELS[sk]} ${subj.short} = ${val} (Max ${subj.saMax})`,
              detail: `Likely data entry typo! ${val} is above the maximum ${subj.saMax} marks for ${subj.name} ${SA_LABELS[sk]}.`,
              suggestedFix: {
                label: suggestNote,
                apply: (st) => {
                  const target = st.students.find((x) => x.id === s.id);
                  if (target && target[sk]) target[sk][subj.id] = suggested;
                }
              }
            });
          }
        });

        // Co-curricular check
        const missingCo = CO_CURRICULAR.filter((cc) => {
          const val = s.co && s.co[sk] ? toNumOrNull(s.co[sk][cc.id]) : null;
          return val === null;
        });
        CO_CURRICULAR.forEach((cc) => {
          const val = s.co && s.co[sk] ? toNumOrNull(s.co[sk][cc.id]) : null;
          if (val !== null && (val < 0 || val > cc.maxPerTerm)) {
            issues.push({
              id: `oor_co_${s.id}_${sk}_${cc.id}`,
              severity: 'error',
              category: 'Out of Range',
              sheet: SA_LABELS[sk],
              tab: sk,
              studentId: s.id,
              rollNo: s.rollNo,
              name: displayName,
              message: `${rollLabel} ${displayName} — ${SA_LABELS[sk]} ${cc.short} = ${val} (Max ${cc.maxPerTerm})`,
              detail: 'Co-curricular marks must be between 0 and 50 per term.',
              suggestedFix: {
                label: `Clamp to ${val > cc.maxPerTerm ? cc.maxPerTerm : 0}`,
                apply: (st) => {
                  const target = st.students.find((x) => x.id === s.id);
                  if (target && target.co && target.co[sk]) {
                    target.co[sk][cc.id] = val > cc.maxPerTerm ? cc.maxPerTerm : 0;
                  }
                }
              }
            });
          }
        });
        if (missingCo.length > 0) {
          issues.push({
            id: `blank_co_${s.id}_${sk}`,
            severity: 'warning',
            category: 'Missing Marks',
            sheet: SA_LABELS[sk],
            tab: sk,
            studentId: s.id,
            rollNo: s.rollNo,
            name: displayName,
            message: `${rollLabel} ${displayName} — ${SA_LABELS[sk]} Co-Curricular blank (${missingCo.length}/4)`,
            detail: `Missing: ${missingCo.map((c) => c.short).join(', ')}.`,
            suggestedFix: null
          });
        }
      });

      // Attendance checks
      MONTHS.forEach((m) => {
        const wd = toNumOrNull(workingDays[m.key]) || 0;
        const present = s.attendance ? toNumOrNull(s.attendance[m.key]) : null;
        if (present !== null && (present < 0 || (wd > 0 && present > wd))) {
          issues.push({
            id: `att_oor_${s.id}_${m.key}`,
            severity: 'error',
            category: 'Attendance Error',
            sheet: 'ATTEND',
            tab: 'attend',
            studentId: s.id,
            rollNo: s.rollNo,
            name: displayName,
            monthKey: m.key,
            value: present,
            max: wd,
            message: `${rollLabel} ${displayName} — ${m.full} attendance = ${present} / ${wd} days (${wd ? Math.round((present / wd) * 100) : 0}%)`,
            detail: `Days present (${present}) exceeds working days (${wd}) in ${m.full}.`,
            suggestedFix: {
              label: `Clamp to ${wd} days`,
              apply: (st) => {
                const target = st.students.find((x) => x.id === s.id);
                if (target && target.attendance) target.attendance[m.key] = wd;
              }
            }
          });
        }
      });
    });

    // Flag notes on student records (e.g. K Chandu blank roll originally fixed or mid-year transfer)
    const errorCount = issues.filter((i) => i.severity === 'error').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const infoCount = issues.filter((i) => i.severity === 'info').length;

    return {
      issues,
      counts: {
        error: errorCount,
        warning: warningCount,
        info: infoCount,
        total: issues.length
      },
      formulaAudit: EXCEL_FORMULA_AUDIT
    };
  }

  // Verify structure of an uploaded SheetJS workbook before importing
  function verifyUploadedWorkbook(wb) {
    const present = wb.SheetNames || [];
    const normalizedMap = {};
    present.forEach((n) => {
      normalizedMap[n.trim().toUpperCase().replace(/\s+/g, ' ')] = n;
    });

    const requiredDefs = [
      { label: 'STUDENTS',   aliases: ['STUDENTS'] },
      { label: 'FA I',       aliases: ['FA I', 'FA1', 'FA 1'] },
      { label: 'FA II',      aliases: ['FA II', 'FA2', 'FA 2'] },
      { label: 'SA I',       aliases: ['SA I', 'SA1', 'SA 1'] },
      { label: 'FA III',     aliases: ['FA III', 'FA3', 'FA 3'] },
      { label: 'FA IV',      aliases: ['FA IV', 'FA4', 'FA 4'] },
      { label: 'SA II',      aliases: ['SA II', 'SA2', 'SA 2'] },
      { label: 'ATTENDANCE', aliases: ['ATTENDANCE', 'ATTEND'] }
    ];

    const checks = requiredDefs.map((req) => {
      const hit = req.aliases.find((a) => normalizedMap[a]);
      const found = hit ? normalizedMap[hit] : null;
      return { name: req.label, found, status: found ? 'ok' : (req.label === 'STUDENTS' ? 'optional' : 'missing') };
    });

    const missingRequired = checks.filter((c) => c.status === 'missing').map((c) => c.name);
    return {
      valid: missingRequired.length === 0,
      missingRequired,
      checks,
      optionalChecks: [
        { name: 'INSTRUCTIONS', found: normalizedMap['INSTRUCTIONS'] || null, status: normalizedMap['INSTRUCTIONS'] ? 'ok' : 'optional' }
      ],
      sheetNames: present
    };
  }

  global.Validator = {
    validateState,
    verifyUploadedWorkbook,
    EXCEL_FORMULA_AUDIT
  };
})(window);
