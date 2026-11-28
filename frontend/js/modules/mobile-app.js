/**
 * @file mobile-app.js
 * @description Mobile dashboard ergonomics controller for modern iOS & Android viewports.
 * Fixed bottom softkey bars are reserved exclusively for feature-phone viewports via feature-phone.js.
 */

(function () {
  'use strict';

  function cleanupLegacyBottomChrome() {
    const staleBottomNav = document.getElementById('mobileBottomNav');
    if (staleBottomNav && staleBottomNav.parentNode) {
      staleBottomNav.parentNode.removeChild(staleBottomNav);
    }
    const staleActionSheet = document.getElementById('mobileActionSheetOverlay');
    if (staleActionSheet && staleActionSheet.parentNode) {
      staleActionSheet.parentNode.removeChild(staleActionSheet);
    }
    const staleModeBadge = document.getElementById('mobileModeBadge');
    if (staleModeBadge && staleModeBadge.parentNode) {
      staleModeBadge.parentNode.removeChild(staleModeBadge);
    }
  }

  function initMobileApp() {
    if (!document.querySelector('.dashboard-container')) {
      return;
    }
    cleanupLegacyBottomChrome();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileApp);
  } else {
    initMobileApp();
  }
})();
