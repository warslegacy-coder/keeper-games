(function () {
  "use strict";
  var root = document.documentElement;
  root.classList.add("js");
  var cfg = window.KEEPER_CONFIG || {};
  var CA = String(cfg.CA || "").trim();
  var ASCEND = String(cfg.ASCEND_URL || "").trim();

  // Verified Elysium mainnet params (elysium.kinetiq.xyz/docs/connecting-to-elysium)
  var ELYSIUM = {
    chainId: "0x1863d", // 99901
    chainName: "Elysium",
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: ["https://rpc.elysium.kinetiq.xyz"],
    blockExplorerUrls: ["https://elysium.kinetiq.xyz/explorer"]
  };

  var toastEl = document.getElementById("toast"), toastT = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove("on"); }, 2400);
  }
  function copyFallback(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }
  function copyText(text, btn) {
    var done = function () {
      toast("Copied: " + (text.length > 24 ? text.slice(0, 10) + "…" + text.slice(-6) : text));
      if (btn) { btn.textContent = "Copied ✓"; setTimeout(function () { btn.textContent = "Copy"; }, 1600); }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { copyFallback(text); done(); });
        return;
      }
    } catch (e) {}
    copyFallback(text); done();
  }

  // config-driven CA / Ascend link
  var caEl = document.getElementById("gCa");
  var caBtn = document.getElementById("gCaCopy");
  var explorer = document.getElementById("explorerLink");
  if (CA && /^0x[0-9a-fA-F]{40}$/.test(CA)) {
    if (caEl) caEl.textContent = CA;
    if (explorer) explorer.href = "https://elysium.kinetiq.xyz/explorer/token/" + CA;
  }
  Array.prototype.forEach.call(document.querySelectorAll(".ca-text"), function (el) { if (/^0x[0-9a-fA-F]{40}$/.test(CA)) el.textContent = CA; });
  Array.prototype.forEach.call(document.querySelectorAll("[data-copy-ca]"), function (b) {
    b.addEventListener("click", function () { var t = b.parentNode.querySelector(".ca-text"); copyText((t ? t.textContent : CA).trim(), b); });
  });
  if (caBtn && caEl) caBtn.addEventListener("click", function () { copyText(caEl.textContent.trim(), caBtn); });
  var ascendBtn = document.getElementById("ascendBtn");
  if (ascendBtn && /^https:\/\//.test(ASCEND)) ascendBtn.href = ASCEND;

  // tap-to-copy network rows
  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (b) {
    b.addEventListener("click", function () { copyText(b.getAttribute("data-copy"), b); });
  });
  Array.prototype.forEach.call(document.querySelectorAll(".nrow code"), function (c) {
    c.style.cursor = "pointer";
    c.addEventListener("click", function () {
      var b = c.parentNode.parentNode.querySelector("[data-copy]");
      copyText(c.textContent.trim(), b);
    });
  });

  // path chooser
  var picks = document.querySelectorAll(".pick");
  var paths = document.querySelectorAll(".path");
  var showAll = document.getElementById("showAll");
  function choose(name, scroll) {
    var target = null;
    root.classList.remove("all");
    Array.prototype.forEach.call(paths, function (p) {
      var on = p.getAttribute("data-path") === name;
      p.classList.toggle("show", on);
      if (on) target = p;
    });
    Array.prototype.forEach.call(picks, function (a) {
      var on = a.getAttribute("data-path") === name;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    if (showAll) showAll.hidden = !target;
    if (target && scroll) target.scrollIntoView({ behavior: "smooth", block: "start" });
    return target;
  }
  Array.prototype.forEach.call(picks, function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var name = a.getAttribute("data-path");
      choose(name, true);
      try { history.replaceState(null, "", "#path-" + name); } catch (err) {}
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-jump]"), function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      choose(a.getAttribute("data-jump"), false);
      var t = document.getElementById("path-" + a.getAttribute("data-jump"));
      var li = a.getAttribute("data-jump") === "evm" && t && t.querySelectorAll(".gsteps > li")[2];
      (li || t).scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  if (showAll) showAll.addEventListener("click", function () {
    root.classList.add("all"); showAll.hidden = true;
    Array.prototype.forEach.call(picks, function (a) { a.classList.remove("on"); a.removeAttribute("aria-current"); });
  });
  var m = /^#path-(fomo|solana|evm|new|hype)$/.exec(location.hash);
  if (m) choose(m[1], false);

  // wallet one-tap buttons (only when a browser wallet is injected)
  var eth = window.ethereum;
  var addBtn = document.getElementById("addNetBtn");
  var watchBtn = document.getElementById("watchBtn");
  if (eth && typeof eth.request === "function") {
    root.classList.add("has-wallet");
    if (addBtn) addBtn.addEventListener("click", function () {
      eth.request({ method: "wallet_addEthereumChain", params: [ELYSIUM] })
        .then(function () { return eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: ELYSIUM.chainId }] }).catch(function () {}); })
        .then(function () { toast("Elysium added. You're on the bridge, fren 🐈"); })
        .catch(function (err) {
          if (err && err.code === 4001) toast("No worries, nothing changed.");
          else toast("Couldn't add it automatically. Use the details below.");
        });
    });
    if (watchBtn && CA) {
      watchBtn.hidden = false;
      watchBtn.addEventListener("click", function () {
        eth.request({ method: "wallet_watchAsset", params: { type: "ERC20", options: { address: CA, symbol: "KEEPER", decimals: 18 } } })
          .then(function (ok) { toast(ok ? "$KEEPER added to your wallet" : "No worries, nothing changed."); })
          .catch(function () { toast("Switch to Elysium first, or import it by hand below."); });
      });
    }
  }
})();
