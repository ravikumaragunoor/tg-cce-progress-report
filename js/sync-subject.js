/* ==========================================================================
   Safe 1-Click Common Subject Sync
   Copies marks for ONE shared subject between:
     Class Teacher Mode (tg_cce_progress_state_v2)
     <--> Subject Teacher Mode (tg_cce_subject_teacher_v1)
   Never touches any other subject, never deletes students, never auto-runs.
   ========================================================================== */
(function (global) {
  'use strict';

  const FA_KEYS = ['fa1', 'fa2', 'fa3', 'fa4'];
  let direction = 'ct_to_st'; // 'ct_to_st' | 'st_to_ct'
  let selectedStClassId = '';
  let addMissing = false;
  let addMissingTouched = false;

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mapStToCtSubjectId(stSubjectId, ctClassName) {
    const isSix = global.CCE.isSixSubjectClass(ctClassName);
    if (stSubjectId === 'sci') return 'ps'; // In VI–VII CT mode, 'ps' holds General Science (20/80)
    if (stSubjectId === 'bs' && isSix) return null; // Biology excluded in VI–VII CT mode
    return stSubjectId;
  }

  function getCtSubjectLabel(ctSubjId, ctClassName) {
    const list = global.CCE.getSubjectsForClass(ctClassName);
    const found = list.find((s) => s.id === ctSubjId);
    return found ? `${found.name} (${found.faMax}M/${found.saMax}M)` : ctSubjId;
  }

  function normName(n) {
    return String(n || '').trim().replace(/\s+/g, ' ').toUpperCase();
  }

  function computeMatchPlan(ctState, stCls, ctSubjId) {
    const srcStudents = direction === 'ct_to_st' ? ctState.students : stCls.students;
    const dstStudents = direction === 'ct_to_st' ? stCls.students : ctState.students;

    const dstByRoll = new Map();
    const dstByName = new Map();
    dstStudents.forEach((s) => {
      if (s.rollNo !== null && s.rollNo !== undefined && s.rollNo !== '') {
        dstByRoll.set(Number(s.rollNo), s);
      }
      const nn = normName(s.name);
      if (nn) dstByName.set(nn, s);
    });

    const pairs = [];
    const missing = [];
    srcStudents.forEach((src) => {
      let dst = null;
      if (src.rollNo !== null && src.rollNo !== undefined && src.rollNo !== '') {
        dst = dstByRoll.get(Number(src.rollNo)) || null;
      }
      if (!dst) {
        const nn = normName(src.name);
        if (nn) dst = dstByName.get(nn) || null;
      }
      if (dst) pairs.push({ src, dst });
      else missing.push(src);
    });

    const srcHasClass = global.CCE.normalizeClassName(ctState.school.className);
    const stNormClass = global.CCE.normalizeClassName(stCls.className);
    const classMismatch = srcHasClass !== stNormClass;
    const secMismatch = String(ctState.school.section || '').trim().toUpperCase() !== String(stCls.section || '').trim().toUpperCase();

    return { pairs, missing, classMismatch, secMismatch, ctSubjId, validMapping: !!ctSubjId };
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

  function renderModal() {
    const body = document.getElementById('syncSubjModalBody');
    const confirmBtn = document.getElementById('btnConfirmSyncSubj');
    if (!body || !global.CT_API || !global.ST_API) return;

    const ctState = global.CT_API.getState();
    const stClasses = global.ST_API.getClasses() || [];

    if (!stClasses.length) {
      body.innerHTML = `
        <div class="sync-empty-box">
          <strong>No Subject Teacher classes found yet.</strong>
          <p>Switch to <strong>Subject Teacher</strong> mode and add your class first (up to 6 classes), then return here to sync the common subject.</p>
        </div>`;
      if (confirmBtn) confirmBtn.disabled = true;
      return;
    }

    if (!selectedStClassId || !stClasses.some((c) => c.id === selectedStClassId)) {
      const activeId = global.ST_API.getActiveClassId();
      selectedStClassId = stClasses.some((c) => c.id === activeId) ? activeId : stClasses[0].id;
    }
    const stCls = stClasses.find((c) => c.id === selectedStClassId);
    const ctSubjId = mapStToCtSubjectId(stCls.subjectId, ctState.school.className);
    const plan = computeMatchPlan(ctState, stCls, ctSubjId);
    const dstLen = direction === 'ct_to_st' ? stCls.students.length : ctState.students.length;
    if (!addMissingTouched) {
      addMissing = dstLen === 0 && plan.missing.length > 0;
    }
    const stScheme = global.ST_API.getScheme(stCls.className, stCls.subjectId);
    const ctNormCls = global.CCE.normalizeClassName(ctState.school.className);

    const clsOptions = stClasses.map((c) => {
      const sc = global.ST_API.getScheme(c.className, c.subjectId);
      return `<option value="${esc(c.id)}" ${c.id === selectedStClassId ? 'selected' : ''}>Class ${esc(c.className)} - ${esc(c.section)} · ${esc(sc.subjectName)} (${sc.faMax}M/${sc.saMax}M)</option>`;
    }).join('');

    const warnHtml = !plan.validMapping
      ? `<div class="sync-warn is-err"><strong>Incompatible Subject:</strong> Biology is excluded for Class ${esc(ctNormCls)} (6 core subjects). Switch Class Teacher class to VIII–X or pick another subject class.</div>`
      : (plan.classMismatch || plan.secMismatch)
        ? `<div class="sync-warn"><strong>Heads up:</strong> Class Teacher is <strong>Class ${esc(ctNormCls)}-${esc(ctState.school.section)}</strong>, while selected Subject Teacher class is <strong>Class ${esc(stCls.className)}-${esc(stCls.section)}</strong>. Please double-check before syncing.</div>`
        : '';

    body.innerHTML = `
      <div class="sync-step-group">
        <label class="sync-lbl" for="syncStClassSelect">1. Choose Subject Teacher Class</label>
        <select id="syncStClassSelect" class="drawer-select">${clsOptions}</select>
      </div>

      <div class="sync-step-group">
        <div class="sync-lbl">2. Choose Sync Direction</div>
        <div class="sync-dir-grid">
          <button type="button" class="sync-dir-btn ${direction === 'ct_to_st' ? 'active' : ''}" data-sync-dir="ct_to_st">
            <strong>Class Teacher → Subject Teacher</strong>
            <small>Copy ${esc(ctSubjId ? getCtSubjectLabel(ctSubjId, ctState.school.className) : 'subject')} marks into Subject Teacher sheet</small>
          </button>
          <button type="button" class="sync-dir-btn ${direction === 'st_to_ct' ? 'active' : ''}" data-sync-dir="st_to_ct">
            <strong>Subject Teacher → Class Teacher</strong>
            <small>Copy ${esc(stScheme.subjectName)} marks into Class Teacher register</small>
          </button>
        </div>
      </div>

      ${warnHtml}

      <div class="sync-preview-card">
        <div class="sync-preview-title">Preview (Only FA I–IV, SA I &amp; SA II for this ONE subject will update)</div>
        <div class="info-preview-stats">
          <span class="verify-chip ok" style="gap:6px;">Matched Students <strong>${plan.pairs.length}</strong></span>
          ${plan.missing.length ? `<span class="verify-chip missing" style="gap:6px;">Only in Source <strong>${plan.missing.length}</strong></span>` : '<span class="verify-chip ok" style="gap:6px;">All Students Matched <strong>✓</strong></span>'}
        </div>
        ${plan.missing.length > 0 ? `
          <label class="sync-check-row">
            <input type="checkbox" id="syncAddMissingChk" ${addMissing ? 'checked' : ''} />
            <span>Also add the ${plan.missing.length} missing student${plan.missing.length === 1 ? '' : 's'} into the target class</span>
          </label>
        ` : ''}
        <div class="sync-safe-note">All other subjects, co-curricular grades, attendance, and school details remain <strong>untouched</strong>. Blank Name / Father&apos;s Name / Gender fields on matched students are auto-filled.</div>
      </div>
    `;

    if (confirmBtn) {
      confirmBtn.disabled = !plan.validMapping || (plan.pairs.length === 0 && !(addMissing && plan.missing.length > 0));
      confirmBtn.textContent = direction === 'ct_to_st'
        ? `Copy ${stScheme.subjectName} → Subject Teacher`
        : `Copy ${stScheme.subjectName} → Class Teacher`;
    }

    body.querySelector('#syncStClassSelect').addEventListener('change', (e) => {
      selectedStClassId = e.target.value;
      addMissingTouched = false;
      renderModal();
    });
    body.querySelectorAll('[data-sync-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        direction = btn.dataset.syncDir;
        addMissingTouched = false;
        renderModal();
      });
    });
    const chk = body.querySelector('#syncAddMissingChk');
    if (chk) {
      chk.addEventListener('change', (e) => {
        addMissing = e.target.checked;
        addMissingTouched = true;
        renderModal();
      });
    }
  }

  function executeSync() {
    if (!global.CT_API || !global.ST_API) return;
    const ctState = global.CT_API.getState();
    const stClasses = global.ST_API.getClasses() || [];
    const stCls = stClasses.find((c) => c.id === selectedStClassId);
    if (!stCls) return;

    const ctSubjId = mapStToCtSubjectId(stCls.subjectId, ctState.school.className);
    if (!ctSubjId) return;

    const plan = computeMatchPlan(ctState, stCls, ctSubjId);
    const toNum = (v) => {
      const p = global.CCE.parseMarkOrAbsent(v);
      return p !== null ? p : 0;
    };

    let syncedCount = 0;
    let addedCount = 0;

    if (direction === 'ct_to_st') {
      plan.pairs.forEach(({ src, dst }) => {
        if (!dst.name && src.name) dst.name = src.name;
        if (!dst.fatherName && src.fatherName) dst.fatherName = src.fatherName;
        if (!dst.sex && src.sex) dst.sex = src.sex;
        FA_KEYS.forEach((fk) => {
          const arr = src[fk] && Array.isArray(src[fk][ctSubjId]) ? src[fk][ctSubjId] : [0, 0, 0, 0];
          dst[fk] = [0, 1, 2, 3].map((i) => toNum(arr[i]));
        });
        dst.sa1 = toNum(src.sa1 && src.sa1[ctSubjId]);
        dst.sa2 = toNum(src.sa2 && src.sa2[ctSubjId]);
        syncedCount++;
      });

      if (addMissing && plan.missing.length) {
        plan.missing.forEach((src) => {
          const newStu = createEmptyStStudent(src.rollNo, src.name, src.sex, src.fatherName || '');
          FA_KEYS.forEach((fk) => {
            const arr = src[fk] && Array.isArray(src[fk][ctSubjId]) ? src[fk][ctSubjId] : [0, 0, 0, 0];
            newStu[fk] = [0, 1, 2, 3].map((i) => toNum(arr[i]));
          });
          newStu.sa1 = toNum(src.sa1 && src.sa1[ctSubjId]);
          newStu.sa2 = toNum(src.sa2 && src.sa2[ctSubjId]);
          stCls.students.push(newStu);
          addedCount++;
        });
      }
      global.ST_API.saveAndRefresh();
    } else {
      plan.pairs.forEach(({ src, dst }) => {
        if (!dst.name && src.name) dst.name = src.name;
        if (!dst.fatherName && src.fatherName) dst.fatherName = src.fatherName;
        if (!dst.sex && src.sex) dst.sex = src.sex;
        FA_KEYS.forEach((fk) => {
          if (!dst[fk]) dst[fk] = {};
          const arr = Array.isArray(src[fk]) ? src[fk] : [0, 0, 0, 0];
          dst[fk][ctSubjId] = [0, 1, 2, 3].map((i) => toNum(arr[i]));
        });
        if (!dst.sa1) dst.sa1 = {};
        if (!dst.sa2) dst.sa2 = {};
        dst.sa1[ctSubjId] = toNum(src.sa1);
        dst.sa2[ctSubjId] = toNum(src.sa2);
        syncedCount++;
      });

      if (addMissing && plan.missing.length) {
        plan.missing.forEach((src) => {
          const newStu = global.CCE.createEmptyStudent(src.rollNo, src.name, src.sex, src.fatherName || '');
          global.CCE.fillMissingMarksWithZero({ students: [newStu], school: ctState.school });
          FA_KEYS.forEach((fk) => {
            const arr = Array.isArray(src[fk]) ? src[fk] : [0, 0, 0, 0];
            newStu[fk][ctSubjId] = [0, 1, 2, 3].map((i) => toNum(arr[i]));
          });
          newStu.sa1[ctSubjId] = toNum(src.sa1);
          newStu.sa2[ctSubjId] = toNum(src.sa2);
          ctState.students.push(newStu);
          addedCount++;
        });
      }
      global.CT_API.saveAndRefresh();
    }

    closeModal();
    const msg = `Synced ${syncedCount} student${syncedCount === 1 ? '' : 's'}${addedCount ? ` (+${addedCount} added)` : ''} successfully!`;
    if (global.CT_API.showToast) global.CT_API.showToast(msg, 'success');
  }

  function openModal(defaultDir) {
    if (defaultDir === 'ct_to_st' || defaultDir === 'st_to_ct') direction = defaultDir;
    addMissing = false;
    addMissingTouched = false;
    const modal = document.getElementById('syncSubjectModal');
    if (!modal) return;
    renderModal();
    modal.classList.add('open');
  }

  function closeModal() {
    const modal = document.getElementById('syncSubjectModal');
    if (modal) modal.classList.remove('open');
  }

  function bindEvents() {
    const closeBtn = document.getElementById('btnCloseSyncSubj');
    const cancelBtn = document.getElementById('btnCancelSyncSubj');
    const confirmBtn = document.getElementById('btnConfirmSyncSubj');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (confirmBtn) confirmBtn.addEventListener('click', executeSync);

    ['btnOpenSyncFromFa', 'btnOpenSyncFromSa', 'btnOpenSyncFromDrawer'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => {
        const drClose = document.getElementById('btnCloseMobileMenu');
        if (id === 'btnOpenSyncFromDrawer' && drClose) drClose.click();
        openModal('ct_to_st');
      });
    });

    const stBtn = document.getElementById('btnOpenSyncFromSt');
    if (stBtn) stBtn.addEventListener('click', () => openModal('st_to_ct'));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  bindEvents();

  global.SyncSubject = { open: openModal, close: closeModal };
})(window);
