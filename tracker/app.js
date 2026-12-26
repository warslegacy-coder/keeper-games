/* UI layer: renders results from tracker-core.js. Theme copy/mascot come from themes.js,
 * colours from styles.css [data-theme]. */
(function () {
  "use strict";
  const K = window.BridgeTrackerCore, CFG = window.TRACKER_CONFIG || {}, THEMES = window.TRACKER_THEMES;
  const theme = THEMES[document.documentElement.dataset.theme] || THEMES.neutral;
  const $ = (id) => document.getElementById(id);
  const out = $("out"), q = $("q"), go = $("go"), err = $("q-error");
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- theme wiring ----
  $("tagline").textContent = theme.tagline;
  if (theme.mascot) { const m = $("mascot"); m.src = theme.mascot.src; m.alt = theme.mascot.alt; m.hidden = false; }
  const sw = $("theme-switch");
  if (CFG.showThemeSwitch === false) sw.parentElement.remove();
  else { const other = theme.id === "keeper" ? "neutral" : "keeper"; const sp = new URLSearchParams(location.search); sp.set("theme", other);
    sw.href = "?" + sp + location.hash; sw.textContent = other === "neutral" ? "Switch to the plain theme" : "Switch to the Keeper theme"; }
  const docs = CFG.docs || {};
  [["doc-elysium", docs.elysiumBridge], ["doc-triport", docs.triportBridge], ["doc-arb", docs.arbitrumWithdrawals], ["doc-bold", docs.arbitrumBold]]
    .forEach(([id, u]) => { const a = $(id); if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; a.insertAdjacentHTML("beforeend", '<span class="sr-only"> (opens in a new tab)</span>'); } else a.remove(); });
  if (CFG.sourceUrl) $("src-link").innerHTML = ` · <a href="${CFG.sourceUrl}">Source code</a>`;
  $("nav-how").addEventListener("click", () => { $("how").open = true; });

  // ---- formatting ----
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dt = (ms, opts) => new Date(ms).toLocaleString(undefined, Object.assign({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, opts));
  const dtz = (ms) => dt(ms, { timeZoneName: "short" });
  const nf = (n) => Number(n).toLocaleString();
  const short = (h) => h.slice(0, 8) + "…" + h.slice(-6);
  function hoursText(ms) { const h = ms / 3.6e6; return h < 1 ? `${Math.max(1, Math.round(ms / 6e4))} min` : `${h < 48 ? h.toFixed(1).replace(/\.0$/, "") : Math.round(h)} hours`; }
  function daysText(ms) { return `${(ms / 8.64e7).toFixed(1)} days`; }
  // "23.6 hours" under two days, "5.5 days" above
  function durText(ms) { return ms < 1.728e8 ? hoursText(ms) : daysText(ms); }
  function parts(ms) { const s = Math.max(0, Math.floor(ms / 1000)); return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }; }
  const p2 = (n) => String(n).padStart(2, "0");
  function spoken(ms) { const p = parts(ms); if (ms <= 6e4) return "less than a minute"; return [p.d && `${p.d} day${p.d > 1 ? "s" : ""}`, p.h && `${p.h} hour${p.h > 1 ? "s" : ""}`, `${p.m} minute${p.m !== 1 ? "s" : ""}`].filter(Boolean).join(", "); }
  const L = theme.lines;
  const ICON = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    bigcheck: '<svg class="icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 25l7.5 7.5L35 17"/></svg>',
    double: '<svg class="icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 25l7 7 14-15"/><path d="M22 32l14-15"/></svg>',
    hourglass: '<svg class="icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 8h18M15 40h18M17 8c0 9 14 9 14 16s-14 7-14 16M31 8c0 9-14 9-14 16s14 7 14 16"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  };
  const R = 88, C = 2 * Math.PI * R;
  let timers = [];

  // ---- pieces ----
  function ring(w, i) {
    let center, pct = 1;
    if (w.state === "waiting") {
      pct = w.progress; const p = parts(w.etaMs - Date.now());
      center = `<span class="big" id="rb${i}">${p.d}d ${p2(p.h)}h</span><span class="small" id="rs${i}">${p2(p.m)}m ${p2(p.s)}s</span><span class="cap">until claimable</span>`;
    } else if (w.state === "confirming") center = `${ICON.hourglass}<span class="cap">Confirming</span>`;
    else if (w.state === "ready") center = `${ICON.bigcheck}<span class="cap">Ready</span>`;
    else center = `${ICON.double}<span class="cap">Claimed</span>`;
    const off = (C * (1 - pct)).toFixed(2);
    return `<div class="ring" aria-hidden="true">
      <svg viewBox="0 0 200 200"><circle class="track" cx="100" cy="100" r="${R}"/>
        <circle class="glow" cx="100" cy="100" r="${R}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${reduceMotion ? off : C.toFixed(2)}" data-off="${off}"/>
        <circle class="prog" cx="100" cy="100" r="${R}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${reduceMotion ? off : C.toFixed(2)}" data-off="${off}" id="rp${i}"/></svg>
      <div class="center">${center}</div></div>`;
  }

  function steps(w) {
    const S = (status, t, d) => ({ status, t, d });
    const st = w.state, basisA = w.basis === "assertion";
    const list = [S("done", "Withdrawal started", `${dt(w.startMs)} · Elysium block ${nf(w.l2BlockNumber)}`)];
    if (st === "ready" || st === "claimed") list.push(S("done", "Included in checkpoint", "Covered by a confirmed checkpoint"));
    else if (basisA || st === "confirming") list.push(S("done", "Included in checkpoint", `${dt(w.checkpointMs)} · HyperEVM block ${nf(w.checkpointBlock)}`));
    else list.push(S("current", "Included in checkpoint", `Expected around ${dt(w.checkpointMs)}`));
    if (st === "waiting" && basisA) list.push(S("current", "Challenge period", `Ends around ${dt(w.etaMs)} · ${nf(w.periodBlocks)} blocks${w.heldByEarlier ? " (after earlier checkpoints)" : ""}`));
    else if (st === "waiting") list.push(S("todo", "Challenge period", `${durText(w.periodMs)} after the checkpoint`));
    else list.push(S("done", "Challenge period", st === "confirming" ? `Ended around ${dt(w.etaMs)}` : "Completed"));
    if (st === "waiting") list.push(S("todo", "Ready to claim", `Around ${dt(w.etaMs)}, once Elysium's validator confirms`));
    else if (st === "confirming") list.push(S("current", "Ready to claim", "Waiting on Elysium's validator to confirm the checkpoint"));
    else if (st === "ready") list.push(S("current", "Ready to claim", "Claim on the official bridge"));
    else list.push(S("done", "Ready to claim", "Completed"));
    list.push(st === "claimed" ? S("done", "Claimed", "Executed on HyperEVM") : S("todo", "Claimed", "After you claim"));
    const word = { done: "completed", current: "current step", todo: "upcoming" };
    return `<ol class="timeline" aria-label="Withdrawal progress">${list.map((s) =>
      `<li class="step ${s.status}"${s.status === "current" ? ' aria-current="step"' : ""}><span class="dot" aria-hidden="true">${s.status === "done" ? ICON.check : ""}</span><span class="t">${esc(s.t)}<span class="sr-only">: ${word[s.status]}</span></span><span class="d">${esc(s.d)}</span></li>`).join("")}</ol>`;
  }

  function callout(w) {
    if (!(w.state === "waiting" || w.state === "confirming")) return "";
    const total = w.etaMs - w.startMs, posted = w.basis === "assertion" || w.state === "confirming";
    const hold = w.heldByEarlier && w.holdMs > 6e4
      ? ` Checkpoints are confirmed in order, and an earlier one isn't confirmable until later, which adds about <b>${hoursText(w.holdMs)}</b>.` : "";
    const after = w.state === "confirming"
      ? " That time has passed, so it now depends on when Elysium's validator sends the confirmation."
      : " After that, Elysium's validator still has to confirm the checkpoint, which can add extra time.";
    return `<div class="callout" role="note" aria-label="How the claim time is worked out">
      <h3>${ICON.info}Why it's about ${durText(total)}, not ${durText(w.periodMs)}</h3>
      <p>The challenge period for this checkpoint is <b>${nf(w.periodBlocks)} HyperEVM blocks</b> (about ${durText(w.periodMs)}), but it only starts once a checkpoint covering your withdrawal is posted. ${posted ? "That checkpoint was posted" : "That checkpoint is expected"} about <b>${hoursText(w.checkpointDelayMs)}</b> after you withdrew.${hold} So the earliest it can be claimed is about <b>${durText(total)}</b> after you withdrew.${after}</p>
      <div class="math" aria-hidden="true"><span class="chip">${hoursText(w.checkpointDelayMs)} to checkpoint</span><span class="op">+</span><span class="chip">${durText(w.periodMs)} challenge</span>${hold ? `<span class="op">+</span><span class="chip">${hoursText(w.holdMs)} queue</span>` : ""}<span class="op">=</span><span class="chip"><b>${durText(total)}</b> earliest</span></div>
    </div>`;
  }

  function card(w, i) {
    const label = { waiting: "Waiting", confirming: "Waiting on validator", ready: "Ready to claim", claimed: "Claimed" }[w.state];
    const msg = w.state === "waiting" && w.basis !== "assertion" ? L.waiting_projected || L.waiting : L[w.state];
    const amount = w.amount !== undefined ? `${esc(w.amount)} <small>${esc(w.symbol)}</small>` : "Message";
    const tokenNote = w.kind === "token" && !w.tokenResolved ? `<p class="eta-sub">Couldn't read this token's name or decimals right now; the amount may be shown in raw units. Token on HyperEVM: <span class="mono">${esc(w.l1Token)}</span></p>` : "";
    const msgHtml = theme.mascot ? `<p class="mascot-line"><img src="${esc(theme.mascot.src)}" alt=""><span>${esc(msg)}</span></p>` : `<p class="msg">${esc(msg)}</p>`;
    let info = "";
    if (w.state === "waiting") info = `<p class="eta-label">Estimated claimable</p><p class="eta">${esc(dtz(w.etaMs))}</p>
      <p class="eta-sub">About <span id="sp${i}">${esc(spoken(w.etaMs - Date.now()))}</span> from now · your local time.<br>${w.basis === "assertion" ? "The checkpoint is posted, so this earliest time is fixed on-chain." : "The checkpoint isn't posted yet, so this is a rougher projection."} It becomes claimable when Elysium's validator confirms, which can be later.</p>`;
    else if (w.state === "confirming") info = `<p class="eta-label">Challenge period ended</p><p class="eta">${esc(dtz(w.etaMs))}</p><p class="eta-sub">That was about ${esc(spoken(w.overdueMs))} ago. Now waiting on Elysium's validator to confirm the checkpoint${w.checkpointsAhead ? ` (${nf(w.checkpointsAhead)} earlier checkpoint${w.checkpointsAhead > 1 ? "s are" : " is"} also waiting, and they're confirmed in order)` : ""}. We can't predict exactly when that happens; it becomes claimable as soon as it does.</p>`;
    else if (w.state === "ready") info = `<p class="eta-label">Status</p><p class="eta">Ready to claim on HyperEVM</p><a class="btn cta" href="${esc(K.CFG.claimUrl)}" target="_blank" rel="noopener">Claim on the official bridge<span class="sr-only"> (opens in a new tab)</span></a>`;
    else info = `<p class="eta-label">Status</p><p class="eta">Claimed on HyperEVM</p><p class="eta-sub">The outbox marks this withdrawal as spent.</p>`;
    return `<article class="card result s-${w.state}" aria-labelledby="h${i}">
      <div class="r-head"><h2 id="h${i}" class="sr-only">Withdrawal ${esc(w.position.toString())}: ${esc(label)}${w.state === "waiting" ? ", estimated claimable " + esc(dtz(w.etaMs)) : ""}</h2>
        <span class="badge">${esc(label)}</span><span class="small mono">#${esc(w.position.toString())} · ${esc(short(w.txHash))}</span><span class="r-amount">${amount}</span></div>
      <div class="r-main">${ring(w, i)}<div class="r-info">${msgHtml}${info}${tokenNote}</div></div>
      ${callout(w)}
      ${steps(w)}
      <details class="r-details"><summary>Technical details</summary><dl>
        <dt>Transaction</dt><dd>${esc(w.txHash)}</dd><dt>Recipient</dt><dd>${esc(w.recipient || "")}</dd>
        <dt>Withdrawal #</dt><dd>${esc(w.position.toString())}</dd><dt>Elysium block</dt><dd>${nf(w.l2BlockNumber)}</dd>
        ${w.checkpointBlock && w.basis === "assertion" ? `<dt>Checkpoint posted</dt><dd>HyperEVM block ${nf(w.checkpointBlock)}</dd>` : ""}
        ${w.claimBlock ? `<dt>Confirmable from</dt><dd>HyperEVM block ${nf(w.claimBlock)}${w.basis === "projected" ? " (projected)" : ""}</dd>` : ""}
        ${w.l1Token ? `<dt>Token (HyperEVM)</dt><dd>${esc(w.l1Token)}</dd>` : ""}
      </dl></details></article>`;
  }

  function skeleton() {
    return `<div class="card skel" aria-hidden="true"><div class="grid"><div class="sk circle"></div><div><div class="sk line s"></div><div class="sk line l"></div><div class="sk line"></div><div class="sk line s"></div></div></div>
      <div class="steps"><div class="sk"></div><div class="sk"></div><div class="sk"></div><div class="sk"></div><div class="sk"></div></div></div>`;
  }

  function animateRings() {
    if (reduceMotion) return;
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll(".ring [data-off]").forEach((c) => c.setAttribute("stroke-dashoffset", c.dataset.off))));
  }
  function startTimers(ws) {
    timers.forEach(clearInterval); timers = [];
    ws.forEach((w, i) => {
      if (w.state !== "waiting") return;
      const rb = $("rb" + i), rs = $("rs" + i), sp = $("sp" + i);
      timers.push(setInterval(() => { const left = w.etaMs - Date.now(), p = parts(left);
        if (left > 0) { rb.textContent = `${p.d}d ${p2(p.h)}h`; rs.textContent = `${p2(p.m)}m ${p2(p.s)}s`; }
        else { rb.textContent = "Due"; rs.textContent = "check again"; } }, 1000));
      timers.push(setInterval(() => { const left = w.etaMs - Date.now(); sp.textContent = left > 0 ? spoken(left) : "less than a minute"; }, 60000));
    });
  }
  function showLive(ctx) {
    const set = (k, v) => document.querySelectorAll(`[data-live="${k}"]`).forEach((e) => (e.textContent = v));
    const hrs = ctx.period * ctx.cad.secPerBlock / 3600;
    set("period", nf(ctx.period)); set("spb", "~" + ctx.cad.secPerBlock.toFixed(2)); set("hours", hrs.toFixed(1)); set("days", (hrs / 24).toFixed(1));
    const c = ctx.chain.confirmed, b = ctx.backlog;
    $("live-status").textContent = `Live: HyperEVM block ${nf(ctx.cad.tip)}. Latest confirmed checkpoint covers withdrawals below #${nf(c.sendCount)} (Elysium block ${nf(c.l2Block)}). ${nf(ctx.chain.pending.length)} checkpoint(s) are waiting to be confirmed` +
      (b.count ? `; ${nf(b.count)} of them have finished their challenge period and have been waiting on the validator for about ${spoken(b.sinceMs)}.` : ".");
  }
  const notice = (text, cls = "") => `<div class="card notice ${cls}"><p class="msg">${text}</p></div>`;

  async function run(v) {
    v = v.trim(); err.hidden = true; q.removeAttribute("aria-invalid"); q.setAttribute("aria-describedby", "q-hint");
    if (!v) return;
    if (!K.isTxHash(v) && !K.isAddress(v)) {
      err.textContent = "That doesn't look like a transaction hash (0x + 64 characters) or an address (0x + 40 characters).";
      err.hidden = false; q.setAttribute("aria-invalid", "true"); q.setAttribute("aria-describedby", "q-error q-hint"); q.focus(); return;
    }
    const isAddr = K.isAddress(v);
    go.disabled = true; go.textContent = "Checking…"; timers.forEach(clearInterval); out.setAttribute("aria-busy", "true");
    out.innerHTML = `<p class="sr-only">${esc(L.loading)}</p><p class="hint progress-line" id="progress" style="text-align:center">${esc(L.loading)}</p>` + skeleton();
    const t0 = Date.now();
    const onProgress = (m) => { const p = $("progress"); if (p) p.textContent = m + (Date.now() - t0 > 4000 ? ` (${Math.round((Date.now() - t0) / 1000)}s)` : ""); };
    try {
      const r = isAddr ? await K.lookupWallet(v, { onProgress }) : await K.lookupTx(v, { onProgress });
      if (r.state !== "ok") out.innerHTML = notice(esc(L[r.state] || r.message || r.state));
      else {
        const head = r.withdrawals.length > 1 ? `<p class="hint">${r.withdrawals.length} withdrawals found.</p>` : "";
        out.innerHTML = head + r.withdrawals.map(card).join("");
        animateRings(); startTimers(r.withdrawals); showLive(r.ctx);
      }
      const sp2 = new URLSearchParams(location.search);
      history.replaceState && history.replaceState(null, "", (sp2.toString() ? "?" + sp2 : location.pathname) + "#" + v);
    } catch (e) {
      // Never guess: show the error and let the visitor retry.
      out.innerHTML = `<div class="card notice" role="alert"><p class="msg err">${esc(L.error)}</p><p class="small">No estimate is shown because the live chain data couldn't be read. Details: ${esc(e.message)}</p><p><button class="btn" type="button" id="retry">Try again</button></p></div>`;
      const rb = $("retry"); if (rb) rb.addEventListener("click", () => run(v));
    } finally { go.disabled = false; go.textContent = "Check status"; out.setAttribute("aria-busy", "false"); }
  }

  $("f").addEventListener("submit", (e) => { e.preventDefault(); run(q.value); });
  $("how").addEventListener("toggle", async (e) => {
    if (e.target.open && $("live-status").textContent.startsWith("Live network")) {
      try { $("live-status").textContent = "Loading live values…"; showLive(await K.context()); } catch (x) { $("live-status").textContent = "Couldn't load live values right now."; }
    }
  });
  const h = decodeURIComponent(location.hash.slice(1)); if (/^0x/i.test(h)) { q.value = h; run(h); }
})();
