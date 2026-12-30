/* ==========================================================================
   Offline Pure-JS Styled OOXML (.xlsx) Writer
   Produces richly styled, print-ready Excel workbooks (colors, bold headers,
   merged banners, borders, column widths, frozen panes, grade badges,
   auto A4 Portrait/Landscape fit-to-width page setup).
   Zero external dependencies — valid STORE-compressed OOXML ZIP.
   ========================================================================== */
(function (global) {
  'use strict';

  const encoder = new TextEncoder();

  // ---------- XML & Excel Helpers ----------
  function xmlEsc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  }

  function colLetters(colIdx) {
    let n = colIdx + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function sanitizeSheetName(name, used) {
    let clean = String(name || 'Sheet').replace(/[:\\\/\?\*\[\]]/g, ' ').trim();
    if (!clean) clean = 'Sheet';
    clean = clean.slice(0, 31);
    let candidate = clean;
    let i = 2;
    while (used.has(candidate.toUpperCase())) {
      const suffix = ` (${i++})`;
      candidate = clean.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(candidate.toUpperCase());
    return candidate;
  }

  // ---------- CRC32 + Pure-JS STORE ZIP Builder ----------
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZip(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((f) => {
      const nameBytes = encoder.encode(f.name);
      const dataBytes = typeof f.content === 'string' ? encoder.encode(f.content) : f.content;
      const crc = crc32(dataBytes);
      const len = dataBytes.length;

      // Local file header (30 + nameBytes.length)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);      // version needed
      lv.setUint16(6, 0x0800, true);  // UTF-8 flag
      lv.setUint16(8, 0, true);       // STORE (no compression)
      lv.setUint16(10, 0, true);      // mod time
      lv.setUint16(12, 0x5421, true); // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, len, true);
      lv.setUint32(22, len, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central directory header (46 + nameBytes.length)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, len, true);
      cv.setUint32(24, len, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    });

    const cdSize = centralParts.reduce((a, p) => a + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  // ---------- Style Registry (styles.xml) ----------
  const FONTS = [
    { sz: 9.5, color: 'FF1E293B', bold: false }, // 0: regular body
    { sz: 9.5, color: 'FF0F4C4C', bold: true },  // 1: teal bold
    { sz: 13,  color: 'FFFFFFFF', bold: true },  // 2: banner white large
    { sz: 10.5,color: 'FF0F4C4C', bold: true },  // 3: exam banner teal
    { sz: 9,   color: 'FF4A3B10', bold: true },  // 4: amber/per header
    { sz: 9,   color: 'FF4A1942', bold: true },  // 5: plum/grade header
    { sz: 9,   color: 'FF7C3F00', bold: true },  // 6: attd header
    { sz: 9,   color: 'FFFFFFFF', bold: true },  // 7: white bold small
    { sz: 9,   color: 'FF166534', bold: true },  // 8: A1 green
    { sz: 9,   color: 'FF065F46', bold: true },  // 9: A2 emerald
    { sz: 9,   color: 'FF1E40AF', bold: true },  // 10: B1 blue
    { sz: 9,   color: 'FF075985', bold: true },  // 11: B2 sky
    { sz: 9,   color: 'FF92400E', bold: true },  // 12: C1 amber
    { sz: 9,   color: 'FF9A3412', bold: true },  // 13: C2 orange
    { sz: 9,   color: 'FF991B1B', bold: true },  // 14: D red
    { sz: 9,   color: 'FF7F1D1D', bold: true },  // 15: E dark red
    { sz: 9,   color: 'FF713F12', bold: true },  // 16: max hint brown
    { sz: 9,   color: 'FF1E293B', bold: true },  // 17: dark bold
    { sz: 8.5, color: 'FF0F4C4C', bold: true },  // 18: sign box
    { sz: 9.5, color: 'FF3F3210', bold: true }   // 19: per cell
  ];

  const FILLS = [
    null,         // 0: none
    'gray125',    // 1: gray125 (required by OOXML)
    'FF0F4C4C',   // 2: deep teal
    'FFE6F0EF',   // 3: soft teal
    'FFFAF9F6',   // 4: warm ivory
    'FFD8E6E6',   // 5: table hdr teal
    'FFE8E4D8',   // 6: per hdr
    'FFEFE6F2',   // 7: grade/cocurr hdr plum
    'FFFEF3C7',   // 8: attd hdr yellow
    'FFFFFFFF',   // 9: white
    'FFF8FAF9',   // 10: zebra alt
    'FFF4F1EA',   // 11: total cream
    'FFECE8DC',   // 12: per cream
    'FFDCFCE7',   // 13: A1
    'FFD1FAE5',   // 14: A2
    'FFDBEAFE',   // 15: B1
    'FFE0F2FE',   // 16: B2
    'FFFEF3C7',   // 17: C1
    'FFFFEDD5',   // 18: C2
    'FFFEE2E2',   // 19: D / bandE
    'FFFCA5A5',   // 20: E
    'FFFEF9C3',   // 21: max hint yellow
    'FFF8F7F2'    // 22: BGT subhdr
  ];

  // xf definitions: [fontIdx, fillIdx, borderIdx, hAlign, vAlign, wrap, numFmtId]
  const XF_MAP = {
    plain:      [0,  0,  0, 'left',   'center', false, 0],
    banner:     [2,  2,  2, 'center', 'center', true,  0],
    examBanner: [3,  3,  1, 'center', 'center', true,  0],
    subBannerL: [17, 4,  1, 'left',   'center', true,  0],
    subBannerR: [17, 4,  1, 'right',  'center', true,  0],
    subBannerC: [17, 4,  1, 'center', 'center', true,  0],
    hdr:        [1,  5,  1, 'center', 'center', true,  0],
    hdrPer:     [4,  6,  1, 'center', 'center', true,  0],
    hdrGrade:   [5,  7,  1, 'center', 'center', true,  0],
    hdrAttd:    [6,  8,  1, 'center', 'center', true,  0],
    hdrTotal:   [7,  2,  1, 'center', 'center', true,  0],
    cell:       [0,  9,  1, 'center', 'center', false, 0],
    cellAlt:    [0,  10, 1, 'center', 'center', false, 0],
    bold:       [17, 9,  1, 'center', 'center', false, 0],
    boldAlt:    [17, 10, 1, 'center', 'center', false, 0],
    name:       [17, 9,  1, 'left',   'center', false, 0],
    nameAlt:    [17, 10, 1, 'left',   'center', false, 0],
    tot:        [1,  11, 1, 'center', 'center', false, 0],
    per:        [19, 12, 1, 'center', 'center', false, 164],
    gradeA1:    [8,  13, 1, 'center', 'center', false, 0],
    gradeA2:    [9,  14, 1, 'center', 'center', false, 0],
    gradeB1:    [10, 15, 1, 'center', 'center', false, 0],
    gradeB2:    [11, 16, 1, 'center', 'center', false, 0],
    gradeC1:    [12, 17, 1, 'center', 'center', false, 0],
    gradeC2:    [13, 18, 1, 'center', 'center', false, 0],
    gradeD:     [14, 19, 1, 'center', 'center', false, 0],
    gradeE:     [15, 20, 1, 'center', 'center', false, 0],
    bandE:      [14, 19, 1, 'center', 'center', false, 0],
    bandTot:    [1,  5,  1, 'center', 'center', false, 0],
    bgtHdr:     [17, 22, 1, 'center', 'center', false, 0],
    maxHint:    [16, 21, 1, 'center', 'center', true,  0],
    maxHintL:   [16, 21, 1, 'left',   'center', true,  0],
    signBox:    [18, 4,  1, 'center', 'bottom', true,  0],
    note:       [0,  4,  1, 'left',   'center', true,  0]
  };

  const STYLE_INDEX = {};
  const XF_LIST = [];
  Object.keys(XF_MAP).forEach((k, idx) => {
    STYLE_INDEX[k] = idx;
    XF_LIST.push(XF_MAP[k]);
  });

  function gradeStyleKey(g) {
    const map = { A1: 'gradeA1', A2: 'gradeA2', B1: 'gradeB1', B2: 'gradeB2', C1: 'gradeC1', C2: 'gradeC2', D: 'gradeD', E: 'gradeE' };
    return map[String(g || '').trim().toUpperCase()] || 'cell';
  }

  function buildStylesXml() {
    const fontsXml = FONTS.map((f) =>
      `<font>${f.bold ? '<b/>' : ''}<sz val="${f.sz}"/><color rgb="${f.color}"/><name val="Calibri"/></font>`
    ).join('');

    const fillsXml = FILLS.map((f) => {
      if (f === null) return '<fill><patternFill patternType="none"/></fill>';
      if (f === 'gray125') return '<fill><patternFill patternType="gray125"/></fill>';
      return `<fill><patternFill patternType="solid"><fgColor rgb="${f}"/><bgColor indexed="64"/></patternFill></fill>`;
    }).join('');

    const bordersXml =
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border><left style="thin"><color rgb="FF4B5A63"/></left><right style="thin"><color rgb="FF4B5A63"/></right><top style="thin"><color rgb="FF4B5A63"/></top><bottom style="thin"><color rgb="FF4B5A63"/></bottom><diagonal/></border>' +
      '<border><left style="medium"><color rgb="FF0F4C4C"/></left><right style="medium"><color rgb="FF0F4C4C"/></right><top style="medium"><color rgb="FF0F4C4C"/></top><bottom style="medium"><color rgb="FF0F4C4C"/></bottom><diagonal/></border>';

    const xfsXml = XF_LIST.map(([fi, fl, bi, ha, va, wr, nf]) =>
      `<xf numFmtId="${nf}" fontId="${fi}" fillId="${fl}" borderId="${bi}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${nf ? ' applyNumberFormat="1"' : ''}>` +
      `<alignment horizontal="${ha}" vertical="${va}"${wr ? ' wrapText="1"' : ''}/></xf>`
    ).join('');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="0.0&quot;%&quot;"/></numFmts>
  <fonts count="${FONTS.length}">${fontsXml}</fonts>
  <fills count="${FILLS.length}">${fillsXml}</fills>
  <borders count="3">${bordersXml}</borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${XF_LIST.length}">${xfsXml}</cellXfs>
</styleSheet>`;
  }

  function buildSheetXml(sheet) {
    const rows = sheet.rows || [];
    const merges = sheet.merges || [];
    const colWidths = sheet.colWidths || [];
    const rowHeights = sheet.rowHeights || {};
    const orientation = sheet.orientation === 'landscape' ? 'landscape' : 'portrait';
    const gridlines = sheet.showGridlines ? '1' : '0';

    let viewXml = `<sheetView tabSelected="0" workbookViewId="0" showGridLines="${gridlines}">`;
    if (sheet.freeze && (sheet.freeze.rows || sheet.freeze.cols)) {
      const fr = sheet.freeze.rows || 0;
      const fc = sheet.freeze.cols || 0;
      const tl = `${colLetters(fc)}${fr + 1}`;
      viewXml += `<pane ${fc ? `xSplit="${fc}" ` : ''}${fr ? `ySplit="${fr}" ` : ''}topLeftCell="${tl}" activePane="bottomRight" state="frozen"/>`;
    }
    viewXml += '</sheetView>';

    let colsXml = '';
    if (colWidths.length > 0) {
      colsXml = '<cols>' + colWidths.map((w, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
      ).join('') + '</cols>';
    }

    const rowsXml = rows.map((row, rIdx) => {
      if (!row || !row.length) {
        const h = rowHeights[rIdx + 1];
        return `<row r="${rIdx + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}/>`;
      }
      const h = rowHeights[rIdx + 1];
      const cells = row.map((cell, cIdx) => {
        if (cell === null || cell === undefined) return '';
        const ref = `${colLetters(cIdx)}${rIdx + 1}`;
        let val = cell;
        let sKey = 'plain';
        let formula = null;

        if (typeof cell === 'object' && !Array.isArray(cell)) {
          val = cell.v;
          sKey = cell.s || 'plain';
          formula = cell.f || null;
        }
        const sIdx = STYLE_INDEX[sKey] !== undefined ? STYLE_INDEX[sKey] : 0;

        if (formula) {
          return `<c r="${ref}" s="${sIdx}"><f>${xmlEsc(formula)}</f>${typeof val === 'number' && Number.isFinite(val) ? `<v>${val}</v>` : ''}</c>`;
        }
        if (val === null || val === undefined || val === '') {
          return sKey !== 'plain' ? `<c r="${ref}" s="${sIdx}"/>` : '';
        }
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}" s="${sIdx}"><v>${val}</v></c>`;
        }
        return `<c r="${ref}" s="${sIdx}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
      }).join('');
      return `<row r="${rIdx + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cells}</row>`;
    }).join('');

    const mergesXml = merges.length
      ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <sheetViews>${viewXml}</sheetViews>
  <sheetFormatPr defaultRowHeight="17"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${mergesXml}
  <pageMargins left="0.25" right="0.25" top="0.3" bottom="0.3" header="0.15" footer="0.15"/>
  <pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  }

  function writeWorkbook(sheets, filename) {
    const used = new Set();
    const safeSheets = sheets.map((sh) => ({
      ...sh,
      safeName: sanitizeSheetName(sh.name, used)
    }));

    const files = [
      {
        name: '[Content_Types].xml',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${safeSheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`
      },
      {
        name: '_rels/.rels',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
      },
      {
        name: 'xl/workbook.xml',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${safeSheets.map((s, i) => `<sheet name="${xmlEsc(s.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
      },
      {
        name: 'xl/styles.xml',
        content: buildStylesXml()
      }
    ];

    safeSheets.forEach((s, i) => {
      files.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        content: buildSheetXml(s)
      });
    });

    const blob = buildZip(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'TG_CCE_Export.xlsx';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 300);
    return blob;
  }

  global.StyledXLSX = {
    writeWorkbook,
    gradeStyleKey,
    colLetters
  };
})(window);
