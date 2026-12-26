(function () {
  "use strict";
  var toastEl = document.getElementById("toast"), toastT = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, 2400);
  }
  function copyFallback(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }
  function copyText(text, btn) {
    var done = function () {
      toast("Copied: " + (text.length > 24 ? text.slice(0, 10) + "…" + text.slice(-6) : text));
      if (btn) {
        btn.textContent = "Copied ✓";
        setTimeout(function () { btn.textContent = "Copy"; }, 1600);
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { copyFallback(text); done(); });
        return;
      }
    } catch (e) {}
    copyFallback(text);
    done();
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (b) {
    b.addEventListener("click", function () { copyText(b.getAttribute("data-copy"), b); });
  });

  var topBtn = document.querySelector(".rm-top");
  function syncTop() {
    if (!topBtn) return;
    if (window.scrollY > 500) topBtn.classList.add("on");
    else topBtn.classList.remove("on");
  }
  window.addEventListener("scroll", syncTop, { passive: true });
  syncTop();
})();
