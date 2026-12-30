/* ==========================================================================
   Govt. of Telangana - Department of School Education
   Exact Official A4 Portrait Student Progress Card + Student/School Info Excel
   ========================================================================== */
(function (global) {
  'use strict';

  const FORMAT_KEY = 'tg_cce_report_format_v1'; // 'govt' (A4 Portrait) | 'cce' (A4 Landscape)
  const RESULT_MODE_KEY = 'tg_cce_result_mode_v1'; // 'auto' | 'passed' | 'blank'

  let currentFormat = (() => {
    try {
      const v = localStorage.getItem(FORMAT_KEY);
      return v === 'cce' ? 'cce' : 'govt';
    } catch (e) { return 'govt'; }
  })();

  let resultMode = (() => {
    try {
      const v = localStorage.getItem(RESULT_MODE_KEY);
      return ['auto', 'passed', 'blank'].includes(v) ? v : 'auto';
    } catch (e) { return 'auto'; }
  })();

  let pendingInfoPayload = null;

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt2(v) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return '-';
    return Number(v).toFixed(2);
  }

  function excelDateToText(val) {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      const dd = String(val.getDate()).padStart(2, '0');
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      return `${dd}-${mm}-${val.getFullYear()}`;
    }
    if (typeof val === 'number' && val > 20000 && val < 80000) {
      // Excel serial date (1900 epoch)
      const ms = Math.round((val - 25569) * 86400 * 1000);
      const d = new Date(ms);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        return `${dd}-${mm}-${d.getUTCFullYear()}`;
      }
    }
    return String(val).trim();
  }

  function parseLocationFallback(loc) {
    const raw = String(loc || '').trim();
    if (!raw) return { village: '', mandal: '', district: '' };
    const cleaned = raw.replace(/\(\s*DISTRICT\s*\)/gi, '').replace(/\bDIST(?:RICT)?\b/gi, '').trim();
    const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 3) return { village: parts[0], mandal: parts[1], district: parts[2] };
    if (parts.length === 2) return { village: '', mandal: parts[0], district: parts[1] };
    return { village: '', mandal: parts[0] || '', district: '' };
  }

  function formatStudyingClass(cls) {
    const s = String(cls || '').trim().toUpperCase();
    const map = { VI: '6', VII: '7', VIII: '8', IX: '9', X: '10', V: '5', IV: '4', III: '3', II: '2', I: '1' };
    return map[s] || s;
  }

  function formatAcademicYearTitle(yr) {
    const s = String(yr || '').trim();
    if (!s) return '';
    return s.replace(/(\d{4})\s*-\s*(\d{2,4})/, '$1 - $2');
  }

  function sumMonths(workingDays, stuAtt, keys) {
    let wdAny = false, wdSum = 0;
    let pAny = false, pSum = 0;
    keys.forEach((k) => {
      const wd = global.CCE.toNumOrNull(workingDays ? workingDays[k] : null);
      if (wd !== null) { wdAny = true; wdSum += wd; }
      const p = global.CCE.toNumOrNull(stuAtt ? stuAtt[k] : null);
      if (p !== null) { pAny = true; pSum += p; }
    });
    return {
      wd: wdAny ? wdSum : null,
      present: pAny ? pSum : null
    };
  }

  function buildOfficialCardHTML(state, stu) {
    const CCE = global.CCE;
    const sch = state.school || {};
    const normCls = CCE.normalizeClassName(sch.className);
    const isSix = CCE.isSixSubjectClass(normCls);
    const r = CCE.computeStudentReport(stu, state.workingDays, sch.className);
    const locParts = parseLocationFallback(sch.location);

    // Student info — use existing fields cleanly, leave unknown blank
    const genderLabel = stu.sex === 'B' ? 'BOY' : stu.sex === 'G' ? 'GIRL' : '';
    const studyingClass = stu.studyingClass || formatStudyingClass(normCls);
    const medium = stu.medium || sch.medium || '';

    // School info — use existing fields cleanly, leave unknown blank
    const udiseCode = sch.udiseCode || '';
    const schoolType = sch.schoolType || '';
    const schoolName = sch.name || '';
    const villageName = sch.village || locParts.village || '';
    const mandalName = sch.mandal || locParts.mandal || '';
    const districtName = sch.district || locParts.district || '';

    // Official subject label mapping (matching the uploaded Govt of Telangana PDF!)
    const subjectDisplayName = (subj) => {
      if (subj.id === 'tel') return 'First Language';
      if (subj.id === 'hin') return 'Second Language';
      if (subj.id === 'eng') return 'English';
      if (subj.id === 'mat') return 'Mathematics';
      if (subj.id === 'ps') return isSix ? 'General Science' : 'Physical Science (50M)';
      if (subj.id === 'bs') return 'Biological Science (50M)';
      if (subj.id === 'soc') return 'Social Studies';
      return subj.name;
    };

    const renderTriple = (marks, grade, gp, isAbsent) => {
      if (isAbsent) {
        return `<td class="gc-c gc-absent">A</td><td class="gc-c">E</td><td class="gc-c">3</td>`;
      }
      if (marks === null || marks === undefined || !Number.isFinite(Number(marks))) {
        return `<td class="gc-num">-</td><td class="gc-c">-</td><td class="gc-c">-</td>`;
      }
      return `<td class="gc-num">${fmt2(marks)}</td><td class="gc-c">${esc(grade || '-')}</td><td class="gc-c">${gp !== null && gp !== undefined ? esc(gp) : '-'}</td>`;
    };

    // Curricular rows
    const curricularRowsHtml = r.subjects.map((sr, i) => {
      const s = sr.subject;
      const gpOf = (g) => (g ? CCE.getGradePoint(g) : null);

      const fa1 = sr.fa.fa1;
      const fa2 = sr.fa.fa2;
      const sa1 = sr.term1;
      const fa3 = sr.fa.fa3;
      const fa4 = sr.fa.fa4;
      const ann = sr.annual;

      return `
        <tr>
          <td class="gc-c">${i + 1}</td>
          <td class="gc-subj">${esc(subjectDisplayName(s))}</td>
          ${renderTriple(fa1.total, fa1.grade, gpOf(fa1.grade), fa1.isAbsent)}
          ${renderTriple(fa2.total, fa2.grade, gpOf(fa2.grade), fa2.isAbsent)}
          ${renderTriple(sa1.total, sa1.totalGrade, gpOf(sa1.totalGrade), sa1.saAbsent)}
          ${renderTriple(fa3.total, fa3.grade, gpOf(fa3.grade), fa3.isAbsent)}
          ${renderTriple(fa4.total, fa4.grade, gpOf(fa4.grade), fa4.isAbsent)}
          ${renderTriple(ann.total, ann.totalGrade, ann.gp, ann.saAbsent)}
        </tr>
      `;
    }).join('');

    // Curricular Totals row
    const gpOf = (g) => (g ? CCE.getGradePoint(g) : null);
    const totalRowHtml = `
      <tr class="gc-total-row">
        <td></td>
        <td class="gc-subj"><strong>Total</strong></td>
        ${renderTriple(r.totals.fa1.total, r.totals.fa1.grade, gpOf(r.totals.fa1.grade))}
        ${renderTriple(r.totals.fa2.total, r.totals.fa2.grade, gpOf(r.totals.fa2.grade))}
        ${renderTriple(r.term1Total.total, r.term1Total.grade, gpOf(r.term1Total.grade))}
        ${renderTriple(r.totals.fa3.total, r.totals.fa3.grade, gpOf(r.totals.fa3.grade))}
        ${renderTriple(r.totals.fa4.total, r.totals.fa4.grade, gpOf(r.totals.fa4.grade))}
        ${renderTriple(r.annualTotal.total, r.annualTotal.grade, gpOf(r.annualTotal.grade))}
      </tr>
    `;

    // Co-Curricular subjects in exact PDF order
    const coOrder = [
      { id: 'hpe',  label: 'Health & Physical Education' },
      { id: 'arts', label: 'Art & Cultural Education' },
      { id: 'wce',  label: 'Work & Computer Education' },
      { id: 've',   label: 'Value Education & Life Skills' }
    ];
    const coMap = new Map(r.coCurricular.rows.map((cr) => [cr.item.id, cr]));
    let coSa1Sum = 0, coSa1Any = false;
    let coSa2Sum = 0, coSa2Any = false;

    const coRowsHtml = coOrder.map((coDef, i) => {
      const cr = coMap.get(coDef.id) || { sa1: null, sa2: null };
      const sa1m = cr.sa1;
      const sa2m = cr.sa2;
      if (sa1m !== null) { coSa1Any = true; coSa1Sum += sa1m; }
      if (sa2m !== null) { coSa2Any = true; coSa2Sum += sa2m; }
      const sa1g = sa1m !== null ? CCE.getPctGrade(sa1m * 2, false) : '';
      const sa2g = sa2m !== null ? CCE.getPctGrade(sa2m * 2, false) : '';
      return `
        <tr>
          <td class="gc-c">${i + 1}</td>
          <td class="gc-subj">${esc(coDef.label)}</td>
          <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
          <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
          ${renderTriple(sa1m, sa1g, gpOf(sa1g))}
          <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
          <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
          ${renderTriple(sa2m, sa2g, gpOf(sa2g))}
        </tr>
      `;
    }).join('');

    const coSa1Gr = coSa1Any ? CCE.getPctGrade(coSa1Sum / 2, false) : '';
    const coSa2Gr = coSa2Any ? CCE.getPctGrade(coSa2Sum / 2, false) : '';
    const coTotalRowHtml = `
      <tr class="gc-total-row">
        <td></td>
        <td class="gc-subj"><strong>Total</strong></td>
        <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
        <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
        ${renderTriple(coSa1Any ? coSa1Sum : null, coSa1Gr, gpOf(coSa1Gr))}
        <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
        <td class="gc-c">-</td><td class="gc-c">-</td><td class="gc-c">-</td>
        ${renderTriple(coSa2Any ? coSa2Sum : null, coSa2Gr, gpOf(coSa2Gr))}
      </tr>
    `;

    // Attendance mapped to exact PDF columns: F.A-I | F.A-II | S.A-I | F.A-III | F.A-IV | S.A-II | Total
    const att = stu.attendance || {};
    const wd = state.workingDays || {};
    const aFa1 = sumMonths(wd, att, ['jun', 'jul']);
    const aFa2 = sumMonths(wd, att, ['aug', 'sep']);
    const aSa1 = sumMonths(wd, att, ['jun', 'jul', 'aug', 'sep', 'oct']);
    const aFa3 = sumMonths(wd, att, ['nov', 'dec']);
    const aFa4 = sumMonths(wd, att, ['jan', 'feb']);
    const aSa2 = sumMonths(wd, att, ['nov', 'dec', 'jan', 'feb', 'mar', 'apr']);
    const aTot = sumMonths(wd, att, ['jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'jan', 'feb', 'mar', 'apr']);
    const fmtAtt = (v) => (v === null || v === undefined ? '' : String(v));

    // Result line
    let resultText = '';
    if (resultMode === 'passed') {
      resultText = 'Passed / Promoted';
    } else if (resultMode === 'blank') {
      resultText = '';
    } else {
      if (r.annualTotal.total !== null) {
        resultText = r.failedSubjectsAnnual.length === 0 ? 'Passed / Promoted' : 'Needs Improvement';
      } else {
        resultText = '';
      }
    }

    const vHdr = `
      <th class="gc-vh"><span>Marks</span></th>
      <th class="gc-vh"><span>Grade</span></th>
      <th class="gc-vh"><span>Grade<br/>Points</span></th>
    `;

    return `
      <article class="govt-card">
        <header class="gc-header">
          <div class="gc-header-row">
            <div class="gc-logo-slot">${sch.tgLogo ? `<img class="gc-logo-img" src="${sch.tgLogo}" alt="Telangana Logo" />` : ''}</div>
            <div class="gc-header-text">
              <div class="gc-h-top">Govt. of Telangana - Department of School Education</div>
              <div class="gc-h-sub">Student Progress Card - ${esc(formatAcademicYearTitle(sch.academicYear))}</div>
            </div>
            <div class="gc-logo-slot">${sch.schoolLogo ? `<img class="gc-logo-img" src="${sch.schoolLogo}" alt="School Logo" />` : ''}</div>
          </div>
        </header>

        <!-- A) Student Information -->
        <h3 class="gc-sec-title">A) Student Information</h3>
        <table class="gc-info-table">
          <colgroup>
            <col style="width:13.5%" />
            <col style="width:19.5%" />
            <col style="width:13%" />
            <col style="width:14%" />
            <col style="width:12%" />
            <col style="width:10%" />
            <col style="width:9%" />
            <col style="width:9%" />
          </colgroup>
          <tbody>
            <tr>
              <td class="gc-lbl">Name of the<br/>Student</td>
              <td class="gc-val" colspan="2">${esc(stu.name || '')}</td>
              <td class="gc-lbl">Student PEN Id</td>
              <td class="gc-val" colspan="2">${esc(stu.penId || '')}</td>
              <td class="gc-lbl">Gender</td>
              <td class="gc-val">${esc(genderLabel)}</td>
            </tr>
            <tr>
              <td class="gc-lbl">Date of Birth</td>
              <td class="gc-val">${esc(stu.dob || '')}</td>
              <td class="gc-lbl">Aadhaar<br/>Number</td>
              <td class="gc-val">${esc(stu.aadhaar || '')}</td>
              <td class="gc-lbl">Admission No.</td>
              <td class="gc-val">${esc(stu.admissionNo || '')}</td>
              <td class="gc-lbl">Date of<br/>Admission</td>
              <td class="gc-val">${esc(stu.dateOfAdmission || '')}</td>
            </tr>
            <tr>
              <td class="gc-lbl">Father/Guardian<br/>Name</td>
              <td class="gc-val" colspan="2">${esc(stu.fatherName || '')}</td>
              <td class="gc-lbl">Mother Name</td>
              <td class="gc-val" colspan="2">${esc(stu.motherName || '')}</td>
              <td class="gc-lbl">Studying Class</td>
              <td class="gc-val">${esc(studyingClass)}</td>
            </tr>
            <tr>
              <td class="gc-lbl">Medium</td>
              <td class="gc-val">${esc(medium)}</td>
              <td class="gc-lbl">Address</td>
              <td class="gc-val" colspan="5">${esc(stu.address || '')}</td>
            </tr>
          </tbody>
        </table>

        <!-- B) School Information -->
        <h3 class="gc-sec-title">B) School Information</h3>
        <table class="gc-info-table">
          <colgroup>
            <col style="width:13.5%" />
            <col style="width:19.5%" />
            <col style="width:13%" />
            <col style="width:20%" />
            <col style="width:13%" />
            <col style="width:21%" />
          </colgroup>
          <tbody>
            <tr>
              <td class="gc-lbl">U-DISE Code</td>
              <td class="gc-val">${esc(udiseCode)}</td>
              <td class="gc-lbl">School Type</td>
              <td class="gc-val">${esc(schoolType)}</td>
              <td class="gc-lbl">School Name</td>
              <td class="gc-val">${esc(schoolName)}</td>
            </tr>
            <tr>
              <td class="gc-lbl">Village Name</td>
              <td class="gc-val">${esc(villageName)}</td>
              <td class="gc-lbl">Mandal Name</td>
              <td class="gc-val">${esc(mandalName)}</td>
              <td class="gc-lbl">District Name</td>
              <td class="gc-val">${esc(districtName)}</td>
            </tr>
          </tbody>
        </table>

        <!-- C) Child's Performance -->
        <h3 class="gc-sec-title">C) Child&apos;s Performance</h3>
        <table class="gc-perf-table">
          <thead>
            <tr>
              <th rowspan="2" class="gc-sno-h">S.<br/>No.</th>
              <th rowspan="2" class="gc-subj-h">Subjects</th>
              <th colspan="3">F.A - I(20M)</th>
              <th colspan="3">F.A - II(20M)</th>
              <th colspan="3">S.A - I (100M)</th>
              <th colspan="3">F.A - III(20M)</th>
              <th colspan="3">F.A - IV(20M)</th>
              <th colspan="3">S.A - II (100M)</th>
            </tr>
            <tr>
              ${vHdr}${vHdr}${vHdr}${vHdr}${vHdr}${vHdr}
            </tr>
          </thead>
          <tbody>
            <tr class="gc-band-row">
              <td class="gc-c"><strong>A</strong></td>
              <td colspan="19" class="gc-band-title">Curricular Subjects</td>
            </tr>
            ${curricularRowsHtml}
            ${totalRowHtml}
            <tr class="gc-band-row">
              <td class="gc-c"><strong>B</strong></td>
              <td colspan="19" class="gc-band-title">Co-Curricular Subjects</td>
            </tr>
            ${coRowsHtml}
            ${coTotalRowHtml}
          </tbody>
        </table>

        <!-- Child's Attendance -->
        <table class="gc-att-table">
          <thead>
            <tr>
              <th class="gc-att-lbl">Child&apos;s Attendance</th>
              <th>F.A - I</th>
              <th>F.A - II</th>
              <th>S.A - I</th>
              <th>F.A - III</th>
              <th>F.A - IV</th>
              <th>S.A - II</th>
              <th>Total(S.A - I+S.A - II)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="gc-att-lbl">No. of Working Days</td>
              <td>${fmtAtt(aFa1.wd)}</td>
              <td>${fmtAtt(aFa2.wd)}</td>
              <td>${fmtAtt(aSa1.wd)}</td>
              <td>${fmtAtt(aFa3.wd)}</td>
              <td>${fmtAtt(aFa4.wd)}</td>
              <td>${fmtAtt(aSa2.wd)}</td>
              <td>${fmtAtt(aTot.wd)}</td>
            </tr>
            <tr>
              <td class="gc-att-lbl">No. of Days Attended</td>
              <td>${fmtAtt(aFa1.present)}</td>
              <td>${fmtAtt(aFa2.present)}</td>
              <td>${fmtAtt(aSa1.present)}</td>
              <td>${fmtAtt(aFa3.present)}</td>
              <td>${fmtAtt(aFa4.present)}</td>
              <td>${fmtAtt(aSa2.present)}</td>
              <td>${fmtAtt(aTot.present)}</td>
            </tr>
          </tbody>
        </table>

        <!-- Result Line -->
        <div class="gc-result-line">
          Result:---------------------------- ${resultText ? `<span>${esc(resultText)}</span>` : '<span class="gc-result-blank"></span>'}
        </div>

        <!-- Signatures -->
        <div class="gc-signs-row1">
          <div>Signature of the Class Teacher</div>
          <div>Signature of the Head Master</div>
        </div>
        <div class="gc-signs-row2">
          <div>Signature of the Father / Mother / Guardian</div>
        </div>

        <!-- Footnote -->
        <footer class="gc-footnote">
          <span class="gc-note-red">Note* :</span>
          <span>1. S.A-I(100M) = F.A-I + F.A-II Avg(20M) + S.A-I(80M)</span>
          <span class="gc-note-gap">2. S.A-II(100M) = F.A-I + F.A-II + F.A-III + F.A-IV Avg(20M) + S.A-II(80M)</span>
        </footer>
      </article>
    `;
  }

  // ---------- Download Styled Blank Excel Template for Student & School Info ----------
  function downloadInfoTemplate() {
    if (!global.CT_API || !global.StyledXLSX) return;
    const state = global.CT_API.getState();
    const sch = state.school || {};
    const locParts = parseLocationFallback(sch.location);
    const c = (v, s) => ({ v: v === undefined || v === null ? '' : v, s });

    const schoolRows = [
      [c('GOVT. OF TELANGANA — SCHOOL INFORMATION (FOR STUDENT PROGRESS CARD)', 'banner'), c('', 'banner'), c('', 'banner')],
      [c('Fill available details in Column B. Leave any unknown field blank — existing app values are preserved.', 'examBanner'), c('', 'examBanner'), c('', 'examBanner')],
      [c('Field', 'hdr'), c('Value', 'hdr'), c('Example / Notes', 'hdr')],
      [c('U-DISE Code', 'name'), c(sch.udiseCode || '', 'cell'), c('11-digit UDISE code, e.g. 36271100744', 'note')],
      [c('School Type', 'nameAlt'), c(sch.schoolType || '', 'cellAlt'), c('e.g. HIGH SCHOOL / MODEL SCHOOL / UPS', 'note')],
      [c('School Name', 'name'), c(sch.name || '', 'bold'), c('Printed in Section B of Progress Card', 'note')],
      [c('Village Name', 'nameAlt'), c(sch.village || locParts.village || '', 'cellAlt'), c('Village / Town name', 'note')],
      [c('Mandal Name', 'name'), c(sch.mandal || locParts.mandal || '', 'cell'), c('e.g. PEBBAIR', 'note')],
      [c('District Name', 'nameAlt'), c(sch.district || locParts.district || '', 'cellAlt'), c('e.g. WANAPARTHY', 'note')],
      [c('Medium', 'name'), c(sch.medium || '', 'cell'), c('Default medium, e.g. English / Telugu', 'note')],
      [c('Academic Year', 'nameAlt'), c(sch.academicYear || '', 'cellAlt'), c('e.g. 2025-26', 'note')],
      [c('Class Teacher Name', 'name'), c(sch.classTeacher || '', 'cell'), c('Optional', 'note')],
      [c('Head Master Name', 'nameAlt'), c(sch.principalName || '', 'cellAlt'), c('Optional', 'note')]
    ];

    const stuHeader = [
      'Roll No', 'Name of the Student', 'Student PEN Id', 'Gender (BOY/GIRL)',
      'Date of Birth', 'Aadhaar Number', 'Admission No.', 'Date of Admission',
      'Father/Guardian Name', 'Mother Name', 'Studying Class', 'Medium', 'Address'
    ];
    const stuRows = [
      [c('GOVT. OF TELANGANA — STUDENT INFORMATION (FOR PROGRESS CARD)', 'banner'), ...Array(12).fill(c('', 'banner'))],
      [c('Pre-filled with your existing class roster. Add PEN Id, DOB, Aadhaar, Admission No., Mother Name, Medium & Address (leave unknown cells blank).', 'examBanner'), ...Array(12).fill(c('', 'examBanner'))],
      stuHeader.map((h) => c(h, 'hdr'))
    ];

    state.students.forEach((s, i) => {
      const alt = i % 2 === 1;
      const cs = alt ? 'cellAlt' : 'cell';
      const ns = alt ? 'nameAlt' : 'name';
      stuRows.push([
        c(s.rollNo, alt ? 'boldAlt' : 'bold'),
        c(s.name || '', ns),
        c(s.penId || '', cs),
        c(s.sex === 'B' ? 'BOY' : s.sex === 'G' ? 'GIRL' : '', cs),
        c(s.dob || '', cs),
        c(s.aadhaar || '', cs),
        c(s.admissionNo || '', cs),
        c(s.dateOfAdmission || '', cs),
        c(s.fatherName || '', ns),
        c(s.motherName || '', ns),
        c(s.studyingClass || formatStudyingClass(sch.className), cs),
        c(s.medium || sch.medium || '', cs),
        c(s.address || '', ns)
      ]);
    });

    global.StyledXLSX.download(
      `TG_Student_School_Info_Template_${formatStudyingClass(sch.className) || 'Class'}.xlsx`,
      [
        {
          name: 'SCHOOL INFO',
          rows: schoolRows,
          merges: ['A1:C1', 'A2:C2'],
          colWidths: [26, 34, 42],
          rowHeights: { 1: 26, 2: 20, 3: 22 },
          orientation: 'portrait'
        },
        {
          name: 'STUDENT INFO',
          rows: stuRows,
          merges: ['A1:M1', 'A2:M2'],
          colWidths: [9, 24, 16, 13, 14, 16, 13, 15, 22, 22, 12, 12, 32],
          rowHeights: { 1: 26, 2: 20, 3: 26 },
          freeze: { rows: 3, cols: 2 },
          orientation: 'landscape'
        }
      ]
    );
    if (global.CT_API.showToast) {
      global.CT_API.showToast('Downloaded Student & School Info Excel template!', 'success');
    }
  }

  // ---------- Flexible Excel Parser (2-sheet template OR single-sheet export) ----------
  function parseInfoWorkbook(wb, state) {
    const XLSX = global.XLSX;
    const schoolUpdates = {};
    const studentUpdates = []; // [{ matchBy, rollNo, name, penId, fields }]
    const sheetNames = wb.SheetNames || [];

    const norm = (s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

    // 1. Parse SCHOOL INFO sheet if present
    const schSheetName = sheetNames.find((n) => norm(n).includes('SCHOOL'));
    if (schSheetName) {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[schSheetName], { header: 1, defval: '', raw: true });
      aoa.forEach((row) => {
        if (!row || row.length < 2) return;
        const k = norm(row[0]);
        const v = String(row[1] === null || row[1] === undefined ? '' : row[1]).trim();
        if (!k || !v) return;
        if (k.includes('UDISE') || k.includes('U DISE')) schoolUpdates.udiseCode = v;
        else if (k.includes('SCHOOL TYPE')) schoolUpdates.schoolType = v;
        else if (k === 'SCHOOL NAME' || k === 'NAME OF SCHOOL' || k === 'NAME OF THE SCHOOL') schoolUpdates.name = v;
        else if (k.includes('VILLAGE')) schoolUpdates.village = v;
        else if (k.includes('MANDAL')) schoolUpdates.mandal = v;
        else if (k.includes('DISTRICT')) schoolUpdates.district = v;
        else if (k === 'MEDIUM') schoolUpdates.medium = v;
        else if (k.includes('ACADEMIC YEAR')) schoolUpdates.academicYear = v;
        else if (k.includes('CLASS TEACHER') || k === 'TEACHER NAME') schoolUpdates.classTeacher = v;
        else if (k.includes('HEAD MASTER') || k.includes('HEADMASTER') || k.includes('PRINCIPAL')) schoolUpdates.principalName = v;
      });
    }

    // 2. Parse STUDENT INFO sheet (or first sheet with recognizable student columns)
    let stuSheetName = sheetNames.find((n) => norm(n).includes('STUDENT'));
    if (!stuSheetName) {
      stuSheetName = sheetNames.find((n) => n !== schSheetName);
    }

    const colMatchers = [
      { key: 'rollNo', match: (h) => h === 'ROLL' || h === 'ROLL NO' || h === 'R NO' || h === 'S NO' || h === 'SL NO' || h.includes('ROLL NUM') },
      { key: 'name', match: (h) => h.includes('STUDENT NAME') || h.includes('NAME OF THE STUDENT') || h === 'NAME' || h.includes('CHILD NAME') },
      { key: 'penId', match: (h) => h.includes('PEN') },
      { key: 'sex', match: (h) => h.includes('GENDER') || h === 'SEX' || h.includes('BOY GIRL') },
      { key: 'dob', match: (h) => h === 'DOB' || h.includes('DATE OF BIRTH') || h.includes('BIRTH DATE'), isDate: true },
      { key: 'aadhaar', match: (h) => h.includes('AADHAAR') || h.includes('AADHAR') || h.includes('UID') },
      { key: 'admissionNo', match: (h) => h.includes('ADMISSION NO') || h.includes('ADM NO') || h.includes('ADMN NO') },
      { key: 'dateOfAdmission', match: (h) => h.includes('DATE OF ADMISSION') || h === 'DOA' || h.includes('ADM DATE'), isDate: true },
      { key: 'fatherName', match: (h) => h.includes('FATHER') || h.includes('GUARDIAN') },
      { key: 'motherName', match: (h) => h.includes('MOTHER') },
      { key: 'studyingClass', match: (h) => h.includes('STUDYING CLASS') || h === 'CLASS' || h.includes('PRESENT CLASS') },
      { key: 'medium', match: (h) => h.includes('MEDIUM') },
      { key: 'address', match: (h) => h.includes('ADDRESS') },
      // Also support flat single-sheet exports containing school columns!
      { key: '_udise', match: (h) => h.includes('UDISE') || h.includes('U DISE') },
      { key: '_schoolType', match: (h) => h.includes('SCHOOL TYPE') },
      { key: '_schoolName', match: (h) => h.includes('SCHOOL NAME') },
      { key: '_village', match: (h) => h.includes('VILLAGE') },
      { key: '_mandal', match: (h) => h.includes('MANDAL') },
      { key: '_district', match: (h) => h.includes('DISTRICT') }
    ];

    if (stuSheetName) {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[stuSheetName], { header: 1, defval: '', raw: true });
      let headerRowIdx = -1;
      let colMap = {};

      for (let r = 0; r < Math.min(aoa.length, 12); r++) {
        const row = aoa[r] || [];
        const tempMap = {};
        let hits = 0;
        row.forEach((cell, cIdx) => {
          const h = norm(cell);
          if (!h) return;
          for (const cm of colMatchers) {
            if (tempMap[cm.key] === undefined && cm.match(h)) {
              tempMap[cm.key] = { idx: cIdx, isDate: !!cm.isDate };
              hits++;
              break;
            }
          }
        });
        if (hits >= 3 && (tempMap.name !== undefined || tempMap.rollNo !== undefined || tempMap.penId !== undefined)) {
          headerRowIdx = r;
          colMap = tempMap;
          break;
        }
      }

      if (headerRowIdx >= 0) {
        for (let r = headerRowIdx + 1; r < aoa.length; r++) {
          const row = aoa[r] || [];
          const getVal = (k) => {
            const def = colMap[k];
            if (!def) return '';
            const raw = row[def.idx];
            if (raw === null || raw === undefined || raw === '') return '';
            return def.isDate ? excelDateToText(raw) : String(raw).trim();
          };

          // Pick up school fields from flat single-sheet export (first non-empty value)
          if (!schoolUpdates.udiseCode && getVal('_udise')) schoolUpdates.udiseCode = getVal('_udise');
          if (!schoolUpdates.schoolType && getVal('_schoolType')) schoolUpdates.schoolType = getVal('_schoolType');
          if (!schoolUpdates.name && getVal('_schoolName')) schoolUpdates.name = getVal('_schoolName');
          if (!schoolUpdates.village && getVal('_village')) schoolUpdates.village = getVal('_village');
          if (!schoolUpdates.mandal && getVal('_mandal')) schoolUpdates.mandal = getVal('_mandal');
          if (!schoolUpdates.district && getVal('_district')) schoolUpdates.district = getVal('_district');

          const rollStr = getVal('rollNo');
          const name = getVal('name');
          const penId = getVal('penId');
          if (!rollStr && !name && !penId) continue;

          const fields = {};
          ['penId', 'dob', 'aadhaar', 'admissionNo', 'dateOfAdmission', 'fatherName', 'motherName', 'studyingClass', 'medium', 'address'].forEach((fk) => {
            const val = getVal(fk);
            if (val) fields[fk] = val;
          });
          const sexRaw = getVal('sex').toUpperCase();
          if (sexRaw) {
            if (sexRaw.startsWith('B') || sexRaw === 'MALE' || sexRaw === 'M') fields.sex = 'B';
            else if (sexRaw.startsWith('G') || sexRaw.startsWith('F') || sexRaw === 'FEMALE') fields.sex = 'G';
          }
          if (name) fields.name = name;

          const rollNum = Number(rollStr);
          studentUpdates.push({
            rollNo: Number.isFinite(rollNum) && rollNum > 0 ? rollNum : null,
            nameNorm: name.replace(/\s+/g, ' ').toUpperCase(),
            penId,
            fields
          });
        }
      }
    }

    // Match preview against existing students
    let matchedCount = 0;
    let unmatchedCount = 0;
    const byRoll = new Map(state.students.map((s) => [Number(s.rollNo), s]));
    const byName = new Map(state.students.map((s) => [String(s.name || '').trim().replace(/\s+/g, ' ').toUpperCase(), s]));
    const byPen = new Map(state.students.filter((s) => s.penId).map((s) => [String(s.penId).trim(), s]));

    const resolved = studentUpdates.map((u) => {
      let stu = null;
      if (u.penId && byPen.has(u.penId)) stu = byPen.get(u.penId);
      else if (u.rollNo && byRoll.has(u.rollNo)) stu = byRoll.get(u.rollNo);
      else if (u.nameNorm && byName.has(u.nameNorm)) stu = byName.get(u.nameNorm);
      if (stu) matchedCount++;
      else unmatchedCount++;
      return { stu, u };
    });

    return { schoolUpdates, resolved, matchedCount, unmatchedCount, schoolSheetFound: !!schSheetName, stuSheetFound: !!stuSheetName };
  }

  function applyInfoPayload(payload) {
    if (!global.CT_API || !payload) return;
    const state = global.CT_API.getState();

    // Merge school info (only non-blank values override!)
    Object.keys(payload.schoolUpdates).forEach((k) => {
      if (payload.schoolUpdates[k]) {
        state.school[k] = payload.schoolUpdates[k];
      }
    });
    // Keep location synced cleanly if mandal/district updated
    if (payload.schoolUpdates.mandal || payload.schoolUpdates.district) {
      const m = state.school.mandal || '';
      const d = state.school.district || '';
      if (m && d) state.school.location = `${m}, ${d} (DISTRICT)`;
      else if (m || d) state.school.location = m || d;
    }

    // Merge student info (never deletes marks/attendance!)
    let updated = 0;
    payload.resolved.forEach(({ stu, u }) => {
      if (stu) {
        Object.keys(u.fields).forEach((fk) => {
          if (u.fields[fk]) stu[fk] = u.fields[fk];
        });
        updated++;
      }
    });

    global.CT_API.saveAndRefresh();
    if (global.CT_API.showToast) {
      const scCount = Object.keys(payload.schoolUpdates).length;
      global.CT_API.showToast(`Updated ${updated} student${updated === 1 ? '' : 's'} & ${scCount} school info field${scCount === 1 ? '' : 's'}!`, 'success');
    }
  }

  // ---------- Modal Control ----------
  function openInfoModal() {
    const modal = document.getElementById('stuInfoImportModal');
    if (modal) modal.classList.add('open');
  }

  function closeInfoModal() {
    const modal = document.getElementById('stuInfoImportModal');
    if (modal) modal.classList.remove('open');
    pendingInfoPayload = null;
    const preview = document.getElementById('infoImportPreview');
    if (preview) { preview.style.display = 'none'; preview.innerHTML = ''; }
    const btn = document.getElementById('btnConfirmInfoImport');
    if (btn) btn.disabled = true;
    const inp = document.getElementById('infoExcelInput');
    if (inp) inp.value = '';
  }

  function handleInfoFile(file) {
    if (!file || !global.XLSX || !global.CT_API) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = global.XLSX.read(new Uint8Array(ev.target.result), { type: 'array', cellDates: false });
        const payload = parseInfoWorkbook(wb, global.CT_API.getState());
        pendingInfoPayload = payload;
        const scKeys = Object.keys(payload.schoolUpdates);

        const preview = document.getElementById('infoImportPreview');
        if (preview) {
          preview.style.display = 'block';
          preview.innerHTML = `
            <div class="info-preview-box">
              <div style="font-weight:800; font-size:13px; color:var(--ink); margin-bottom:6px;">File: ${esc(file.name)}</div>
              <div class="info-preview-stats">
                <span class="verify-chip ok">School Fields Found <strong>${scKeys.length}</strong></span>
                <span class="verify-chip ok">Students Matched <strong>${payload.matchedCount}</strong></span>
                ${payload.unmatchedCount > 0 ? `<span class="verify-chip missing">Unmatched Rows <strong>${payload.unmatchedCount}</strong></span>` : ''}
              </div>
              ${scKeys.length ? `<div style="margin-top:8px; font-size:11.5px; color:var(--ink-muted);"><strong>School Info:</strong> ${scKeys.map((k) => `${esc(k)}: <em>${esc(payload.schoolUpdates[k])}</em>`).join(' · ')}</div>` : ''}
              <div style="margin-top:8px; font-size:11.5px; color:var(--primary); font-weight:600;">Marks, grades, and attendance will NOT be modified. Blank cells stay blank.</div>
            </div>
          `;
        }
        const btn = document.getElementById('btnConfirmInfoImport');
        if (btn) btn.disabled = scKeys.length === 0 && payload.matchedCount === 0;
      } catch (err) {
        if (global.CT_API.showToast) global.CT_API.showToast('Could not read Excel file: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function bindModalEvents() {
    const closeBtn = document.getElementById('btnCloseInfoImport');
    const cancelBtn = document.getElementById('btnCancelInfoImport');
    const confirmBtn = document.getElementById('btnConfirmInfoImport');
    const dz = document.getElementById('infoExcelDropzone');
    const inp = document.getElementById('infoExcelInput');
    const dlBtn = document.getElementById('btnDownloadInfoTemplate');

    if (closeBtn) closeBtn.addEventListener('click', closeInfoModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeInfoModal);
    if (dlBtn) dlBtn.addEventListener('click', downloadInfoTemplate);
    if (confirmBtn) confirmBtn.addEventListener('click', () => {
      if (pendingInfoPayload) applyInfoPayload(pendingInfoPayload);
      closeInfoModal();
    });
    if (dz && inp) {
      dz.addEventListener('click', () => inp.click());
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) handleInfoFile(e.dataTransfer.files[0]);
      });
      inp.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) handleInfoFile(e.target.files[0]);
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeInfoModal();
    });
  }

  bindModalEvents();

  global.OfficialCard = {
    getFormat: () => currentFormat,
    setFormat: (fmt) => {
      currentFormat = fmt === 'cce' ? 'cce' : 'govt';
      try { localStorage.setItem(FORMAT_KEY, currentFormat); } catch (e) { /* ignore */ }
    },
    getResultMode: () => resultMode,
    setResultMode: (m) => {
      resultMode = ['auto', 'passed', 'blank'].includes(m) ? m : 'auto';
      try { localStorage.setItem(RESULT_MODE_KEY, resultMode); } catch (e) { /* ignore */ }
    },
    buildHTML: buildOfficialCardHTML,
    openInfoModal,
    downloadInfoTemplate
  };
})(window);
