/* $KEEPER /receipts: every prize, lock and burn, with chain links.
 * 1) Draws instantly from ./receipts.json (a verified snapshot made by receipts-src/generate.py).
 * 2) Then re-reads everything from the Elysium RPC in the visitor's browser (read-only, no wallet, no keys) and updates the page.
 *    New prize payouts and burns show up on their own, no redeploy needed. */
(function () {
  "use strict";
  var cfg = window.KEEPER_CONFIG || {};
  var RPC = cfg.RPC_URL || "https://rpc.elysium.kinetiq.xyz";
  var EXPLORER = (cfg.EXPLORER_URL || "https://elysium.kinetiq.xyz").replace(/\/$/, "");
  var TOKEN = "0xfd986f139f1caef1f16cc8e8ddd898dacd929a3e";
  var PRIZE = "0x7d425fcde123ad1315c8bbeb4b73f6b155b33395";
  var LOCK = "0x0be08570ab9b1445a18611ac776106de0a366cc5";
  var DEV = "0x89a334890006d39608ece5458607f06af1f7c405";
  var SEAT = "0xd81b39adcbc9d05be679640664c349f61cbccf8e";
  var POOLMGR = "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1";
  var BURNSINK = "0x9f0b0e3b362937b07cd1e869b50687961e0c7741";
  var POOL = "0x3066089f1087ec7392b1af3f182cc327b4538ed156743843dc4e765c94ff117f";
  var LAUNCH_TX = "0x253ba54eb6f3513bcc999e30e2aa97e225a0fa14f1c9023265225fb53e07fee4";
  var FROM_BLOCK = cfg.TOKEN_FROM_BLOCK || 6028399;
  var ZERO = "0x" + "0".repeat(40), DEAD = "0x000000000000000000000000000000000000dead";
  var TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  var MODLIQ = "0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec";
  var BUYBACK_EXEC = "0xc69c3cb1735c3b80872802d2d5e4e96336258e48155611af42cf381231142549";
  var STATE_VIEW = "0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE";
  var LP_POSITION_CALL = "0xf0928f293066089f1087ec7392b1af3f182cc327b4538ed156743843dc4e765c94ff117f7745294e16e9f47f09feed31326ce9997536669c1756a6de8d949e2819d21da0";
  var LP_LAUNCH_LIQUIDITY = 0x2e3b55d48435e990ae21n;
  var E18 = 1000000000000000000n;
  var SEL = { balanceOf: "0x70a08231", totalSupply: "0x18160ddd", owner: "0x8da5cb5b", end: "0xefbe1c1c", released: "0x9852595c" };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function setText(id, t) { var n = $(id); if (n) n.textContent = t; }
  function short(a) { return a.slice(0, 6) + "…" + a.slice(-4); }
  function fmtInt(n) { return Number(n).toLocaleString("en-US"); }
  function fmtTok(wei) {
    var whole = wei / E18, frac = Number((wei % E18) / 10000000000000000n);
    if (whole >= 1000n) return whole.toLocaleString("en-US");
    return (Number(whole) + frac / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function fmtCst(ms, withDate) {                      // CST = UTC-5, like the rest of keepercat.xyz
    var d = new Date(ms - 5 * 3600e3), mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
    var h = d.getUTCHours(), ap = h < 12 ? "AM" : "PM"; h = h % 12 || 12;
    var t = h + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " " + ap + " CST";
    return withDate === false ? t : mon + " " + d.getUTCDate() + ", " + d.getUTCFullYear() + ", " + t;
  }
  function untilText(ms) {
    var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    return (d ? d + "d " : "") + (d || h ? h + "h " : "") + m + "m";
  }
  function pad32(a) { return a.toLowerCase().replace(/^0x/, "").padStart(64, "0"); }
  function topicAddr(t) { return "0x" + t.slice(26).toLowerCase(); }
  function link(href, text, cls) { var a = el("a", cls, text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; }
  function txLink(tx, text) { return link(EXPLORER + "/tx/" + tx, text || "View tx ↗"); }
  function addrLink(a, text) { return link(EXPLORER + "/address/" + a, text || short(a)); }

  // JSON-RPC in small batches; calls answered "rate limit" are retried (the public endpoint allows ~4 calls per burst).
  var rpcId = 0;
  function isLimited(x) { return !!(x && x.error && (x.error.code === -32017 || /rate/i.test(String(x.error.message || "")))); }
  async function rpcBatch(calls) {
    var results = new Array(calls.length), pending = calls.map(function (c, i) { return i; });
    for (var round = 0; round < 8 && pending.length; round++) {
      if (round) await sleep(700 + 500 * round);
      var next = [];
      for (var k = 0; k < pending.length; k += 4) {
        var chunk = pending.slice(k, k + 4), ids = {};
        var payload = chunk.map(function (i) { var id = ++rpcId; ids[id] = i; return { jsonrpc: "2.0", id: id, method: calls[i][0], params: calls[i][1] }; });
        var j = null;
        try {
          var r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), cache: "no-store" });
          j = r.status === 429 ? null : await r.json();
        } catch (e) { j = null; }
        if (!Array.isArray(j)) { next = next.concat(chunk); continue; }
        var seen = {};
        j.forEach(function (x) {
          var i = ids[x.id]; if (i == null) return; seen[i] = 1;
          if (isLimited(x)) next.push(i); else results[i] = x.error ? { error: x.error } : x.result;
        });
        chunk.forEach(function (i) { if (!seen[i]) next.push(i); });
      }
      pending = next;
    }
    if (pending.length) throw new Error("Elysium RPC is busy");
    return results;
  }
  async function rpc(method, params) {
    var r = (await rpcBatch([[method, params]]))[0];
    if (r == null || (r && r.error)) throw new Error(method + " failed");
    return r;
  }
  function ok(r) { return r != null && !(r && r.error); }
  function call(to, data) { return ["eth_call", [{ to: to, data: data }, "latest"]]; }
  async function getLogsAll(filter, latest) {            // whole range first, then 400k-block chunks if the node refuses
    try { return await rpc("eth_getLogs", [Object.assign({ fromBlock: "0x" + FROM_BLOCK.toString(16), toBlock: "0x" + latest.toString(16) }, filter)]); }
    catch (e) {
      var out = [], s = FROM_BLOCK, step = 400000;
      while (s <= latest) {
        var e2 = Math.min(latest, s + step - 1);
        out = out.concat(await rpc("eth_getLogs", [Object.assign({ fromBlock: "0x" + s.toString(16), toBlock: "0x" + e2.toString(16) }, filter)]));
        s = e2 + 1;
      }
      return out;
    }
  }

  var SNAP = null;              // receipts.json
  var MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };

  // ---------- static render (from the JSON snapshot) ----------
  function payRow(p, confirmed) {
    var li = el("li", "rc-row");
    li.appendChild(el("span", "rc-medal", MEDALS[p.place] || "🎁"));
    var main = el("div", "rc-main");
    main.appendChild(el("strong", null, p.name || "Prize winner"));
    var sub = el("span", "rc-sub");
    sub.appendChild(document.createTextNode((p.contest ? p.contest + " · " : "") + (p.ts ? fmtCst(p.ts * 1000, true) : "") + " · to "));
    sub.appendChild(addrLink(p.to));
    main.appendChild(sub);
    li.appendChild(main);
    var right = el("div", "rc-pay");
    right.appendChild(el("strong", "rc-amt", fmtInt(p.amount) + " $KEEPER"));
    right.appendChild(txLink(p.tx, "View payout ↗"));
    right.appendChild(el("span", "rc-ok", confirmed ? "✓ confirmed on-chain" : ""));
    li.appendChild(right);
    return li;
  }
  function renderPayouts(list, confirmed) {
    var ol = $("payList"); ol.textContent = "";
    if (!list.length) { ol.appendChild(el("li", "rc-empty", "No prizes paid yet.")); return; }
    list.forEach(function (p) { ol.appendChild(payRow(p, confirmed)); });
  }
  function renderStatic(s) {
    renderPayouts(s.payouts, false);
    var paid = s.payouts.reduce(function (a, p) { return a + p.amount; }, 0);
    setText("sumPaid", fmtInt(paid)); setText("sumPaidN", s.payouts.length + " payouts");
    setText("prizePaidTotal", fmtInt(paid) + " $KEEPER");
    setText("prizeFunded", s.prizeFunding.map(function (f) { return fmtInt(f.amount); }).join(" + ") + " $KEEPER");
    var pf = $("prizeFunded"); if (pf && s.prizeFunding[0]) { pf.appendChild(document.createTextNode(" · ")); pf.appendChild(txLink(s.prizeFunding[0].tx, "tx ↗")); }
    setText("prizeLeft", fmtTok(BigInt(s.prizeBalanceWei)) + " $KEEPER");
    setText("lpLaunchDate", fmtCst(s.launch.ts * 1000, true));
    var lt = $("lpLaunchTx"); lt.href = EXPLORER + "/tx/" + s.launch.tx; lt.textContent = short(s.launch.tx) + " ↗";
    setText("lpEvents", s.lp.modifyLiquidityEvents + " (the original add)");
    setText("lockBal", fmtTok(BigInt(s.lock.balanceWei))); setText("sumLock", fmtTok(BigInt(s.lock.balanceWei)));
    setText("lockUnlock", fmtCst(s.lock.unlockTs * 1000, true)); setText("sumLockD", "until " + fmtCst(s.lock.unlockTs * 1000, true).replace(/, \d+:.*$/, ""));
    var dl = $("lockDeposits"); dl.textContent = "";
    s.lockDeposits.forEach(function (d) {
      var li = el("li"); li.appendChild(el("span", null, "Locked " + fmtTok(BigInt(d.amountWei)) + " · " + fmtCst(d.ts * 1000, true)));
      li.appendChild(txLink(d.tx)); dl.appendChild(li);
    });
    setText("devBought", fmtInt(s.launch.devBuyTokens) + " $KEEPER · launch tx");
    setText("devBal", fmtTok(BigInt(s.dev.balanceWei)) + " $KEEPER");
    setText("supply", fmtTok(BigInt(s.burns.totalSupplyWei)));
    setText("burnCount", String(s.burns.transfersToBurnAddresses)); setText("buybackRuns", String(s.burns.buybackRuns));
    burnHeadline(s.burns.transfersToBurnAddresses, 0n);
  }
  function burnHeadline(count, amount) {
    if (count > 0) {
      setText("sumBurn", fmtTok(amount)); setText("sumBurnS", count + " burn" + (count > 1 ? "s" : ""));
      setText("burnBig", fmtTok(amount) + " $KEEPER burned"); setText("burnSub", "Every burn is listed below with its transaction.");
    } else {
      setText("sumBurn", "0"); setText("sumBurnS", "none yet");
      setText("burnBig", "No burns yet"); setText("burnSub", "Nothing has been burned so far, and the total supply is still the full 1,000,000,000. When the first buyback-and-burn happens it will show up here with its transaction.");
    }
  }

  // ---------- live refresh ----------
  var busy = false;
  async function loadLive() {
    if (busy) return; busy = true;
    var stamp = $("rcStamp"), btn = $("rcRefresh"), errors = 0;
    if (btn) btn.disabled = true;
    if (stamp) stamp.textContent = "Reading the Elysium chain…";
    try {
      var latest = parseInt(await rpc("eth_blockNumber", []), 16);
      var r = await rpcBatch([
        call(TOKEN, SEL.balanceOf + pad32(PRIZE)), call(TOKEN, SEL.totalSupply), call(TOKEN, SEL.balanceOf + pad32(LOCK)),
        call(LOCK, SEL.owner), call(LOCK, SEL.end), call(LOCK, SEL.released + pad32(TOKEN)), ["eth_getCode", [LOCK, "latest"]],
        call(TOKEN, SEL.balanceOf + pad32(DEV)), call(STATE_VIEW, LP_POSITION_CALL)
      ]);
      if (ok(r[0])) setText("prizeLeft", fmtTok(BigInt(r[0])) + " $KEEPER");
      if (ok(r[1])) setText("supply", fmtTok(BigInt(r[1])));
      var hasCode = ok(r[6]) && r[6] !== "0x";
      if (hasCode && ok(r[2])) {
        var bal = BigInt(r[2]); setText("lockBal", fmtTok(bal)); setText("sumLock", fmtTok(bal));
        var end = ok(r[4]) ? Number(BigInt(r[4])) * 1000 : 0, left = end - Date.now();
        if (end) { setText("lockUnlock", fmtCst(end, true)); setText("sumLockD", "until " + fmtCst(end, true).replace(/, \d+:.*$/, "")); }
        setText("lockLeft", left > 0 ? untilText(left) + " to go" : "unlock date reached");
        setText("lockState", left > 0 ? "🔒 Locked" : "🔓 Unlock date reached");
        if (ok(r[5])) setText("lockReleased", fmtTok(BigInt(r[5])) + " $KEEPER");
      } else { setText("lockState", "Couldn't read the lock right now"); errors++; }
      if (ok(r[7])) setText("devBal", fmtTok(BigInt(r[7])) + " $KEEPER");
      if (ok(r[8])) {
        var lp = BigInt(r[8]);
        setText("lpCheck", lp === LP_LAUNCH_LIQUIDITY ? "✓ unchanged since launch" : lp > LP_LAUNCH_LIQUIDITY ? "✓ still in place" : "changed: check the pool");
      } else { setText("lpCheck", "couldn't check right now"); errors++; }

      var logs = await getLogsAll({ address: TOKEN, topics: [TRANSFER] }, latest);
      var tr = logs.map(function (l) { return { from: topicAddr(l.topics[1]), to: topicAddr(l.topics[2]), v: BigInt(l.data), tx: l.transactionHash, block: parseInt(l.blockNumber, 16) }; });

      // prize payouts: every transfer out of the prize wallet
      var snapByTx = {}; (SNAP ? SNAP.payouts : []).forEach(function (p) { snapByTx[p.tx] = p; });
      var labelByWallet = {}; (SNAP ? SNAP.payouts : []).forEach(function (p) { if (p.name) labelByWallet[p.to] = p; });
      var pay = tr.filter(function (t) { return t.from === PRIZE; });
      var need = pay.filter(function (t) { return !snapByTx[t.tx]; });
      var blocks = {};
      if (need.length) {
        var uniq = Object.keys(need.reduce(function (o, t) { o[t.block] = 1; return o; }, {}));
        var bl = await rpcBatch(uniq.map(function (b) { return ["eth_getBlockByNumber", ["0x" + Number(b).toString(16), false]]; }));
        uniq.forEach(function (b, i) { if (ok(bl[i])) blocks[b] = parseInt(bl[i].timestamp, 16); });
      }
      var rows = pay.map(function (t) {
        var s = snapByTx[t.tx];
        if (s) return s;
        var lab = labelByWallet[t.to] || {};
        return { tx: t.tx, to: t.to, amount: Number(t.v / E18), ts: blocks[t.block] || 0, name: "Prize payout", contest: "" };
      });
      renderPayouts(rows, true);
      var paidWei = pay.reduce(function (a, t) { return a + t.v; }, 0n);
      var funded = tr.filter(function (t) { return t.to === PRIZE && t.from === DEV; });
      setText("sumPaid", fmtTok(paidWei)); setText("sumPaidN", pay.length + " payout" + (pay.length === 1 ? "" : "s"));
      setText("prizePaidTotal", fmtTok(paidWei) + " $KEEPER");
      var fw = funded.reduce(function (a, t) { return a + t.v; }, 0n);
      if (funded.length) {
        var pf = $("prizeFunded"); pf.textContent = fmtTok(fw) + " $KEEPER · "; pf.appendChild(txLink(funded[0].tx, "tx ↗"));
      }
      setText("payVerify", "Re-checked just now: this list is every $KEEPER transfer ever sent from the prize wallet (" + fmtInt(logs.length) + " token transfers scanned since launch).");

      // dev wallet
      var devOut = tr.filter(function (t) { return t.from === DEV; });
      var toPrize = devOut.filter(function (t) { return t.to === PRIZE; }).reduce(function (a, t) { return a + t.v; }, 0n);
      var toLock = devOut.filter(function (t) { return t.to === LOCK; }).reduce(function (a, t) { return a + t.v; }, 0n);
      var other = devOut.filter(function (t) { return t.to !== PRIZE && t.to !== LOCK; });
      var launchIn = tr.filter(function (t) { return t.to === DEV && t.tx === LAUNCH_TX; }).reduce(function (a, t) { return a + t.v; }, 0n);
      if (launchIn) { var db = $("devBought"); db.textContent = fmtTok(launchIn) + " $KEEPER · "; db.appendChild(txLink(LAUNCH_TX, "launch tx ↗")); }
      setText("devToPrize", fmtTok(toPrize) + " $KEEPER"); setText("devToLock", fmtTok(toLock) + " $KEEPER");
      setText("devElse", other.length ? other.length + " transfer" + (other.length > 1 ? "s" : "") + " (see the dev wallet on the explorer)" : "Nothing ✓");

      // burns: transfers into a burn address, or into the Ascend burn sink
      var burns = tr.filter(function (t) { return t.from !== ZERO && (t.to === ZERO || t.to === DEAD || t.to === BURNSINK); });
      var burned = burns.reduce(function (a, t) { return a + t.v; }, 0n);
      var bo = $("burnList"); bo.textContent = "";
      burns.forEach(function (t) {
        var li = el("li", "rc-row"); li.appendChild(el("span", "rc-medal", "🔥"));
        var main = el("div", "rc-main"); main.appendChild(el("strong", null, fmtTok(t.v) + " $KEEPER burned")); main.appendChild(el("span", "rc-sub", "to " + short(t.to)));
        li.appendChild(main); var right = el("div", "rc-pay"); right.appendChild(txLink(t.tx)); li.appendChild(right); bo.appendChild(li);
      });
      setText("burnCount", String(burns.length));
      burnHeadline(burns.length, burned);

      // buyback runs (seat) and liquidity changes (pool manager)
      var bb = await getLogsAll({ address: SEAT, topics: [BUYBACK_EXEC] }, latest);
      setText("buybackRuns", String(bb.length));
      var ml = await getLogsAll({ address: POOLMGR, topics: [MODLIQ, POOL] }, latest);
      setText("lpEvents", ml.length === 1 ? "1 (the original add)" : String(ml.length));
    } catch (e) { errors++; }
    if (stamp) stamp.textContent = errors ? "Some numbers couldn't refresh (the Elysium RPC is busy). Showing the last verified snapshot. Try Refresh in a minute." : "Live from the Elysium chain · updated " + fmtCst(Date.now(), false);
    if (btn) btn.disabled = false;
    busy = false;
  }

  function copyBtn(btnId, text) {
    var b = $(btnId); if (!b) return;
    b.addEventListener("click", function () {
      var done = function () { var p = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = p; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done); else done();
    });
  }

  copyBtn("devCopy", "0x89a334890006D39608ecE5458607F06AF1f7c405");
  fetch("/receipts/receipts.json", { cache: "no-cache" }).then(function (r) { return r.json(); })
    .then(function (s) { SNAP = s; renderStatic(s); }, function () { /* no snapshot: live read fills the page */ })
    .then(loadLive);
  var rb = $("rcRefresh"); if (rb) rb.addEventListener("click", loadLive);
  setInterval(function () { if (!document.hidden) loadLive(); }, 180000);
})();
