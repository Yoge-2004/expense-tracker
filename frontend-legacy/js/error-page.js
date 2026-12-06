/* Shared bootstrap & interaction handler for static HTTP error pages */
(function () {
  "use strict";

  function applyTheme(theme) {
    var normalized = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", normalized);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", normalized === "light" ? "#F8F9FA" : "#10120E");
    }
  }

  try {
    applyTheme(localStorage.getItem("theme") || "dark");
  } catch (e) {
    applyTheme("dark");
  }

  document.addEventListener("DOMContentLoaded", function () {
    var toggleBtn = document.getElementById("themeToggle");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(next);
        try {
          localStorage.setItem("theme", next);
        } catch (e) {}
      });
    }

    var retryButtons = document.querySelectorAll("[data-error-retry]");
    for (var i = 0; i < retryButtons.length; i++) {
      retryButtons[i].addEventListener("click", function () {
        window.location.reload();
      });
    }
  });
})();
