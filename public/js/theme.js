// public/js/theme.js
// Executes synchronously in <head> to eliminate any flash of light theme
// and ensures permanent theme persistence when navigating or pressing browser Back.
(function () {
  try {
    var savedTheme = localStorage.getItem("ot_security_theme") || "light";
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark-theme");
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.classList.remove("dark-theme");
      document.documentElement.setAttribute("data-theme", "light");
    }
  } catch (e) {}
})();
