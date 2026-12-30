/* ==========================================================================
   PWA Installer & Service Worker Registration
   Shows "Install App" button on Android/Chrome/Edge and iOS Safari guide
   ========================================================================== */
(function (global) {
  'use strict';

  let deferredPrompt = null;

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const isIOS = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !window.MSStream;

  function setInstallButtonsVisible(visible) {
    ['btnInstallApp', 'btnDrawerInstallApp'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = visible ? 'inline-flex' : 'none';
    });
    const drawerRow = document.getElementById('drawerInstallRow');
    if (drawerRow) drawerRow.style.display = visible ? 'block' : 'none';
  }

  function showIosModal() {
    const modal = document.getElementById('iosInstallModal');
    if (modal) modal.classList.add('open');
  }

  function closeIosModal() {
    const modal = document.getElementById('iosInstallModal');
    if (modal) modal.classList.remove('open');
  }

  async function triggerInstall() {
    if (isStandalone()) return;
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          setInstallButtonsVisible(false);
          if (global.CT_API && global.CT_API.showToast) {
            global.CT_API.showToast('TG CCE Report installed on your device!', 'success');
          }
        }
      } catch (e) { /* ignore */ }
      deferredPrompt = null;
      return;
    }
    // Fallback guide for iPhone/iPad Safari or browsers without beforeinstallprompt
    showIosModal();
  }

  // Register Service Worker for offline support
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* ignore registration error */ });
    });
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone()) setInstallButtonsVisible(true);
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    setInstallButtonsVisible(false);
    if (global.CT_API && global.CT_API.showToast) {
      global.CT_API.showToast('App installed! Open it anytime from your Home screen.', 'success');
    }
  });

  function initUI() {
    if (isStandalone()) {
      setInstallButtonsVisible(false);
    } else if (isIOS()) {
      // Show helpful Install App button on iPhone/iPad Safari too
      setInstallButtonsVisible(true);
    } else {
      // Show subtle Install App button so users can also see manual install instructions if prompt isn't ready
      setInstallButtonsVisible(true);
    }

    ['btnInstallApp', 'btnDrawerInstallApp'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', () => {
        const closeMenu = document.getElementById('btnCloseMobileMenu');
        if (id === 'btnDrawerInstallApp' && closeMenu) closeMenu.click();
        triggerInstall();
      });
    });

    const closeBtn = document.getElementById('btnCloseIosInstall');
    const okBtn = document.getElementById('btnOkIosInstall');
    if (closeBtn) closeBtn.addEventListener('click', closeIosModal);
    if (okBtn) okBtn.addEventListener('click', closeIosModal);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }

  global.TG_PWA = { triggerInstall, isStandalone };
})(window);
