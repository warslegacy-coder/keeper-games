(function () {
  "use strict";
  var cfg = window.KEEPER_CONFIG || {};
  var ca = String(cfg.CA || "").trim();
  var ascend = String(cfg.ASCEND_URL || "").trim();
  var chart = String(cfg.CHART_URL || "").trim();
  var chartEmbed = String(cfg.CHART_EMBED_URL || "").trim();
  var prizeWallet = String(cfg.PRIZE_WALLET || "").trim();

  var buyBtn = document.getElementById("buyBtn");
  var caValue = document.getElementById("caValue");
  var caCopy = document.getElementById("caCopy");
  var swapCopy = document.getElementById("swapCopy");
  var chartSec = document.getElementById("chart");
  var chartLink = document.getElementById("chartLink");
  var chartPlaceholder = document.getElementById("chartPlaceholder");
  var chartEmbedWrap = document.getElementById("chartEmbedWrap");
  var chartFrame = document.getElementById("chartFrame");
  var ascendFact = document.getElementById("ascendFact");
  var prizeRow = document.getElementById("prizeRow");
  var prizeWalletEl = document.getElementById("prizeWallet");
  var prizeCopy = document.getElementById("prizeCopy");
  var toastEl = document.getElementById("toast");
  var toastT = 0;

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("on"); }, 2200);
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
      toast("Copied");
      if (btn) {
        var prev = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(function () { btn.textContent = prev; }, 1600);
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () {
          copyFallback(text);
          done();
        });
        return;
      }
    } catch (e) {}
    copyFallback(text);
    done();
  }

  function isHttpsUrl(value) {
    if (!value) return false;
    try {
      var u = new URL(value);
      return u.protocol === "https:";
    } catch (e) {
      return false;
    }
  }

  if (buyBtn) {
    if (ascend) {
      buyBtn.href = ascend;
      buyBtn.textContent = "Buy on Ascend";
      buyBtn.classList.add("gold");
      buyBtn.classList.remove("disabled");
      buyBtn.removeAttribute("aria-disabled");
      buyBtn.target = "_blank";
      buyBtn.rel = "noopener";
    } else {
      buyBtn.href = "#";
      buyBtn.textContent = "Launching soon";
      buyBtn.classList.add("disabled");
      buyBtn.setAttribute("aria-disabled", "true");
      buyBtn.addEventListener("click", function (e) { e.preventDefault(); });
    }
  }

  if (ca) {
    caValue.textContent = ca;
    caValue.classList.add("mono");
    if (caCopy) {
      caCopy.hidden = false;
      caCopy.addEventListener("click", function () { copyText(ca, caCopy); });
    }
  } else {
    caValue.textContent = "CA: coming at launch";
    if (caCopy) caCopy.hidden = true;
  }

  if (swapCopy) {
    if (ascend) {
      swapCopy.innerHTML = 'Swap HYPE for $KEEPER on <a href="' +
        ascend.replace(/"/g, "&quot;") +
        '" target="_blank" rel="noopener">Ascend</a>.';
    } else {
      swapCopy.textContent = "Swap HYPE for $KEEPER on Ascend once it launches. The buy link will appear here.";
    }
  }

  if (ascendFact) {
    ascendFact.textContent = ascend ? "Launched on Ascend" : "Launching on Ascend";
  }

  if (chartSec) {
    var embedOk = isHttpsUrl(chartEmbed);
    var chartOk = isHttpsUrl(chart);
    if (embedOk && chartFrame && chartEmbedWrap) {
      chartFrame.src = chartEmbed;
      chartEmbedWrap.hidden = false;
      if (chartPlaceholder) chartPlaceholder.hidden = true;
    } else {
      if (chartEmbedWrap) chartEmbedWrap.hidden = true;
      if (chartFrame) chartFrame.removeAttribute("src");
      if (chartPlaceholder) chartPlaceholder.hidden = false;
    }
    if (chartOk && chartLink) {
      chartLink.href = chart;
      chartLink.hidden = false;
    } else if (chartLink) {
      chartLink.hidden = true;
      chartLink.href = "#";
    }
  }

  if (prizeWallet && prizeRow && prizeWalletEl) {
    prizeWalletEl.textContent = prizeWallet;
    prizeRow.hidden = false;
    if (prizeCopy) {
      prizeCopy.addEventListener("click", function () { copyText(prizeWallet, prizeCopy); });
    }
  } else if (prizeRow) {
    prizeRow.hidden = true;
  }

  var devBtn = document.getElementById("devCopy");
  var devEl = document.getElementById("devWallet");
  if (devBtn && devEl) {
    devBtn.addEventListener("click", function () {
      copyText(devEl.textContent.trim(), devBtn);
    });
  }
})();
