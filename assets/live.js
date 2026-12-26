/* $KEEPER live data: leaderboards + Hall of Fame (home) and on-chain stats (/stats).
 * Everything is read in the visitor's browser from public, read-only sources:
 *   - Elysium RPC (chain 99901): balances, transfer logs, the dev-token lock contract
 *   - keeper-scores Worker GET /leaderboard (Guard the Bridge) and keeper-gtb2 Worker GET /leaderboard (Guard the Bridge 2)
 *   - keeper-arcade Worker GET /leaderboard?game=tm|gr&view=week (Tower Maze Defense, Gate Runner)
 * No wallet connection, no keys, no writes. */
(function () {
  "use strict";
  var cfg = window.KEEPER_CONFIG || {};
  var RPC = cfg.RPC_URL || "https://rpc.elysium.kinetiq.xyz";
  var EXPLORER = (cfg.EXPLORER_URL || "https://elysium.kinetiq.xyz").replace(/\/$/, "");
  var TOKEN = (cfg.CA || "0xFD986F139F1CAEF1F16Cc8e8dDD898dAcD929a3e").toLowerCase();
  var PRIZE = (cfg.PRIZE_WALLET || "0x7d425FCdE123Ad1315c8BbEB4B73F6B155B33395").toLowerCase();
  var LOCK = (cfg.LOCK_ADDRESS || "0x0be08570ab9b1445a18611ac776106de0a366cc5").toLowerCase();
  var DEV = (cfg.DEV_WALLET || "0x89a334890006D39608ecE5458607F06AF1f7c405").toLowerCase();
  var TOKEN_FROM_BLOCK = cfg.TOKEN_FROM_BLOCK || 6028399;           // block the KEEPER contract was created in
  var GTB1_LB = cfg.GTB1_LB_URL || "https://keeper-scores.phantomapex.workers.dev/leaderboard";
  var GTB2_LB = cfg.GTB2_LB_URL || "https://keeper-gtb2.phantomapex.workers.dev/leaderboard";
  var ARCADE_LB = (cfg.ARCADE_LB_URL || "https://keeper-arcade.phantomapex.workers.dev").replace(/\/$/, "");
  var CONTEST_END = Date.parse(cfg.CONTEST_END || "2026-12-13T17:00:00Z");  // Sun Dec 13 2026, 12 PM CST
  // Liquidity lock check: the Ascend launchpad (AscendLaunchpadV5 0xe0dE…a8eC) owns the pool's only position, added in the
  // launch tx (ticks -31400..168600, salt 0). StateView.getPositionLiquidity(poolId, positionId) must still equal the launch amount.
  var STATE_VIEW = "0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE";
  var LP_POSITION_CALL = "0xf0928f293066089f1087ec7392b1af3f182cc327b4538ed156743843dc4e765c94ff117f7745294e16e9f47f09feed31326ce9997536669c1756a6de8d949e2819d21da0";
  var LP_LAUNCH_LIQUIDITY = 0x2e3b55d48435e990ae21n;
  var TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  var E18 = 1000000000000000000n;

  // Hall of Fame weeks. Paid rows include wallet + tx and are re-checked on-chain on every visit.
  // Week 4 rows marked paid: true are shown as "Paid" without a payout link yet.
  // To add a payout link later, put the tx hash in that row's tx field (and the winner's wallet in wallet, if wanted).
  var HALL_WEEKS = [
    {
      id: "week4",
      intro: "Week 4 winners · all four games · 1M $KEEPER each · paid from the prize wallet",
      winners: [
        { place: "w4-gtb1", medal: "🥇", name: "Jay.tgn", game: "Guard the Bridge", scoreLabel: "35,985 pts", amount: 1000000, featured: true, wallet: "0x51968b0d1dcfc03c21e08cc6cc5ec01e9f2235ef", tx: "0xe8e99490849546bcd3cc2a49e313afdf7ee541dac5c295c3c5b472a5cefcdd35" },
        { place: "w4-gtb2", medal: "🥇", name: "JUST ARI3", game: "Guard the Bridge 2", scoreLabel: "wave 150", amount: 1000000, featured: true, wallet: "0x99310914efa214b5cfcea99ba2d75cfe253af52f", tx: "0x14774f74590cee7c5e83e822ba571049710bb2fdcd2791d0161a9a3596d693e1" },
        { place: "w4-tm", medal: "🥇", name: "WHITE", game: "Tower Maze Defense", scoreLabel: "31 waves", amount: 1000000, featured: true, wallet: "0x781337c6cf7029871aea0719e2bcf5895f031723", tx: "0x44d13ffa7adc14bd76959c6ca65d6bc4311f1f65fbed0e2de42778923debbb8f" },
        { place: "w4-gr", medal: "🥇", name: "Dr High", game: "Gate Runner", scoreLabel: "14,000 pts", amount: 1000000, featured: true, wallet: "0x59f51826f663bf86c2b67077c0e42c9fbcd751c9", tx: "0x192fa4ff2753a1d39025d96827c7e912eae62175c53f18d2af2f9d7d16859984" }
      ]
    },
    {
      id: "week3",
      intro: "Week 3 winners · both games · paid Dec 7, 2026 from the prize wallet",
      winners: [
        { place: "w3-gtb1", medal: "🥇", name: "JFA", game: "Guard the Bridge", scoreLabel: "36,675 pts", amount: 1000000, featured: true, wallet: "0x53d0df731fd7dce2c168f63a371e571e182222dd", tx: "0x485575a4299ccd1413b5997d74803419f504381b281d6b3ec9548978a93f213a" },
        { place: "w3-gtb2", medal: "🥇", name: "Victorvibe", game: "Guard the Bridge 2", scoreLabel: "wave 301", amount: 1000000, featured: true, wallet: "0x1b5e653887c6f063d7f72031c9ab47308df33ee4", tx: "0x44424d06691af733691ab82aeda842346935dd1d1ea97b275fdc4891ef0d813e" }
      ]
    },
    {
      id: "week2",
      intro: "Week 2 winners · both games · paid Nov 30, 2026 from the prize wallet",
      winners: [
        { place: "w2-gtb1", medal: "🥇", name: "JustMe", game: "Guard the Bridge", scoreLabel: "37,035 pts", amount: 1000000, featured: true, wallet: "0x99310914efa214b5cfcea99ba2d75cfe253af52f", tx: "0x8d33c7d706c7e0b46eb1eff759972cb6edc81c64e00975329227feb8535f9036" },
        { place: "w2-gtb2", medal: "🥇", name: "Victor", game: "Guard the Bridge 2", scoreLabel: "wave 140", amount: 1000000, featured: true, wallet: "0x1b5e653887c6f063d7f72031c9ab47308df33ee4", tx: "0xcebccc01030d77a65c6a2cba8649e1d856189985fb89cce46d61e881acb5f533" }
      ]
    },
    {
      id: "week1",
      intro: "Week 1 winners · Guard the Bridge · paid Nov 23, 2026 from the prize wallet",
      winners: [
        { place: 1, medal: "🥇", name: "Savage", score: 16300, amount: 1000000, featured: true, wallet: "0x77f9fb6134de4f0b174f7a6ee0ee8d70e5747210", tx: "0x769d122f7aaa11156abc9bf23fd413e4e49e6b14ce179446aff905cad44f44a1" },
        { place: 2, medal: "🥈", name: "DANI3L", score: 15780, amount: 500000, wallet: "0xc1df1830fd5e1bf0a7ae506e8e3ba6f12f60656a", tx: "0x8178c1071bbd78f5b700b3a2c3c0d7af56ac4083856392bbe129fff4da12a6c0" },
        { place: 3, medal: "🥉", name: "JustMe", score: 15740, amount: 250000, wallet: "0x99310914efa214b5cfcea99ba2d75cfe253af52f", tx: "0x23f1f4cae8feaec64f316d0bd6aa42362f2f7407486b294fdb29af0b832dbdeb" }
      ]
    }
  ];
  function hallWinners() {
    var out = [];
    HALL_WEEKS.forEach(function (wk) { wk.winners.forEach(function (w) { out.push(w); }); });
    return out;
  }

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function short(a) { return a.slice(0, 6) + "…" + a.slice(-4); }
  function fmtInt(n) { return Number(n).toLocaleString("en-US"); }
  function fmtTok(wei) {                     // bigint wei -> "1,234,567" (2 decimals only under 1,000)
    var whole = wei / E18, frac = Number((wei % E18) / 10000000000000000n);
    if (whole >= 1000n) return whole.toLocaleString("en-US");
    return (Number(whole) + frac / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  // The site uses CST = UTC-5 (same as the contest times everywhere else on keepercat.xyz).
  function fmtCst(ms, withDate) {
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

  // JSON-RPC (the public endpoint allows browser CORS from any origin, but rate-limits each call: about 4 per burst).
  // Calls go out in small batches; any call answered "rate limit" is retried on its own after a short wait.
  var rpcId = 0;
  function isLimited(x) { return !!(x && x.error && (x.error.code === -32017 || /rate/i.test(String(x.error.message || "")))); }
  async function rpcBatch(calls) {        // [[method, params], ...] -> results in order (null on a per-call error)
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
          if (isLimited(x)) next.push(i); else results[i] = x.error ? null : x.result;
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
    if (r == null) throw new Error(method + " failed");
    return r;
  }
  function call(to, data) { return ["eth_call", [{ to: to, data: data }, "latest"]]; }
  var SEL = { balanceOf: "0x70a08231", totalSupply: "0x18160ddd", owner: "0x8da5cb5b", start: "0xbe9a6555", end: "0xefbe1c1c", releasable: "0xa3f8eace", released: "0x9852595c" };

  async function transferLogs() {
    var latest = parseInt(await rpc("eth_blockNumber", []), 16);
    try {
      return await rpc("eth_getLogs", [{ address: TOKEN, topics: [TRANSFER], fromBlock: "0x" + TOKEN_FROM_BLOCK.toString(16), toBlock: "0x" + latest.toString(16) }]);
    } catch (e) {                          // range too large one day -> walk it in 500k-block chunks
      var out = [], s = TOKEN_FROM_BLOCK, step = 500000;
      while (s <= latest) {
        var e2 = Math.min(latest, s + step - 1);
        out = out.concat(await rpc("eth_getLogs", [{ address: TOKEN, topics: [TRANSFER], fromBlock: "0x" + s.toString(16), toBlock: "0x" + e2.toString(16) }]));
        s = e2 + 1;
      }
      return out;
    }
  }

  // ---------- leaderboards (home) ----------
  // Same top-10 list as earlier homepage versions: rank (medals for 1–3), name, score; #1 gets .lead.
  // On small screens, ranks 2–10 sit behind a "Show top 10" toggle so four cards stay tidy.
  function scoreText(r, unit) {
    if (unit === "wave") return "wave " + fmtInt(r.wave);
    if (unit === "waves") {
      var n = Number(r.waves);
      return fmtInt(n) + (n === 1 ? " wave" : " waves");
    }
    return fmtInt(r.score);
  }
  function renderBoard(card, rows, unit) {
    var list = card.querySelector(".lb-list"), status = card.querySelector(".lb-status");
    var wasOpen = card.classList.contains("lb-open");
    var oldBtn = card.querySelector(".lb-toggle");
    if (oldBtn) oldBtn.remove();
    list.textContent = "";
    if (!rows.length) {
      card.classList.remove("lb-open");
      status.textContent = "No ranked runs yet. Be the first on the board!";
      status.hidden = false;
      return;
    }
    rows.forEach(function (r, i) {
      var dev = r.dev === true || r.rank == null;
      var li = el("li", "lb-row" + (i === 0 ? " first" : "") + (!dev && r.rank === 1 ? " lead" : "") + (dev ? " devrow" : ""));
      var rk = el("span", "lb-rank");
      if (dev) rk.appendChild(el("span", "lb-dev", "DEV"));
      else { var n = Number(r.rank) || 0; rk.textContent = n >= 1 && n <= 3 ? ["🥇", "🥈", "🥉"][n - 1] : String(r.rank); }
      li.appendChild(rk);
      li.appendChild(el("span", "lb-name", String(r.name || "Player")));
      li.appendChild(el("span", "lb-score", scoreText(r, unit)));
      list.appendChild(li);
    });
    if (rows.length > 1) {
      var btn = el("button", "lb-toggle", wasOpen ? "Show less" : "Show top 10");
      btn.type = "button";
      btn.setAttribute("aria-expanded", wasOpen ? "true" : "false");
      btn.addEventListener("click", function () {
        var open = card.classList.toggle("lb-open");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.textContent = open ? "Show less" : "Show top 10";
      });
      var stamp = card.querySelector(".lb-stamp");
      if (stamp) card.insertBefore(btn, stamp); else card.appendChild(btn);
      if (wasOpen) card.classList.add("lb-open");
    } else {
      card.classList.remove("lb-open");
    }
    status.hidden = true;
  }
  async function getJson(url) {
    var r = await fetch(url, { cache: "no-store", headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    var j = await r.json(); if (!j || !j.ok || !Array.isArray(j.top)) throw new Error("bad data"); return j;
  }
  // Merge prize-eligible rows (j.top) with unranked DEV rows (j.dev), sorted by the game's metric, ties -> earliest run, then ranked first.
  function mergeDev(j, game) {
    var key = game === "gtb2" ? "wave" : game === "tm" ? "waves" : "score";
    function atMs(r) { var t = typeof r.at === "number" ? r.at : Date.parse(r.at); return isNaN(t) ? Infinity : t; }
    var m = (j.top || []).map(function (r, i) { return { r: r, d: 0, i: i }; })
      .concat((Array.isArray(j.dev) ? j.dev : []).map(function (r, i) { var c = Object.assign({}, r); c.dev = true; if (c.rank == null) c.rank = null; return { r: c, d: 1, i: i }; }));
    m.sort(function (a, b) { return (Number(b.r[key]) || 0) - (Number(a.r[key]) || 0) || atMs(a.r) - atMs(b.r) || a.d - b.d || a.i - b.i; });
    var out = m.map(function (x) { return x.r; });
    var n = 0, ranked = 0;
    while (n < out.length && (ranked < 10 || out[n].dev === true)) { if (out[n].dev !== true) ranked++; n++; }
    return out.slice(0, Math.max(n, Math.min(out.length, 10)));
  }
  async function loadBoard(id, url, game, unit, offlineMsg) {
    var card = $(id); if (!card) return;
    var status = card.querySelector(".lb-status"), stamp = card.querySelector(".lb-stamp");
    try {
      var j = await getJson(url);
      renderBoard(card, mergeDev(j, game), unit);
      if (stamp) stamp.textContent = "live · " + fmtCst(Date.now(), false);
      card.classList.remove("offline");
    } catch (e) {
      var oldBtn = card.querySelector(".lb-toggle");
      if (oldBtn) oldBtn.remove();
      card.querySelector(".lb-list").textContent = "";
      card.classList.add("offline");
      card.classList.remove("lb-open");
      status.hidden = false;
      status.textContent = "";
      offlineMsg(status);
      if (stamp) stamp.textContent = "";
    }
  }
  function gtb1Offline(p) {
    p.appendChild(document.createTextNode("The live board is on its way. For now, type /top in "));
    p.appendChild(link("https://t.me/KeeperOnElysium", "t.me/KeeperOnElysium"));
    p.appendChild(document.createTextNode(" to see the standings."));
  }
  function gtb2Offline(p) {
    p.appendChild(document.createTextNode("Couldn't load the board right now. Open "));
    var a = el("a", null, "Guard the Bridge 2"); a.href = "/bridge2/"; p.appendChild(a);
    p.appendChild(document.createTextNode(" to see it in the game."));
  }
  function arcadeOffline(href, label) {
    return function (p) {
      p.appendChild(document.createTextNode("Couldn't load the board right now. Open "));
      var a = el("a", null, label); a.href = href; p.appendChild(a);
      p.appendChild(document.createTextNode(" to see it in the game."));
    };
  }
  function contestLine() {
    var n = $("contestLeft"); if (!n) return;
    var left = CONTEST_END - Date.now();
    n.textContent = left > 0 ? "(" + untilText(left) + " left)" : "(contest closed: top scores are being checked before payout)";
  }
  function loadBoards() {
    contestLine();
    loadBoard("lbGtb1", GTB1_LB, "gtb1", "score", gtb1Offline);
    loadBoard("lbGtb2", GTB2_LB, "gtb2", "wave", gtb2Offline);
    loadBoard("lbTm", ARCADE_LB + "/leaderboard?game=tm&view=week", "tm", "waves", arcadeOffline("/sunken/", "Tower Maze Defense"));
    loadBoard("lbGr", ARCADE_LB + "/leaderboard?game=gr&view=week", "gr", "score", arcadeOffline("/dash/", "Gate Runner"));
  }

  // ---------- Hall of Fame (home) ----------
  function hallScoreText(w) {
    if (w.scoreLabel) return w.scoreLabel;
    return fmtInt(w.score) + " pts";
  }
  function renderHallRow(w) {
    var li = el("li", w.featured ? "hall-row gold" : "hall-row");
    li.appendChild(el("span", "hall-medal", w.medal));
    var main = el("div", "hall-main");
    main.appendChild(el("strong", "hall-name", w.name));
    var sub = el("span", "hall-sub");
    var bits = [hallScoreText(w)];
    if (w.game) bits.push(w.game);
    if (w.wallet) {
      sub.appendChild(document.createTextNode(bits.join(" · ") + " · wallet "));
      sub.appendChild(link(EXPLORER + "/address/" + w.wallet, short(w.wallet)));
    } else {
      sub.appendChild(document.createTextNode(bits.join(" · ")));
    }
    main.appendChild(sub);
    li.appendChild(main);
    var right = el("div", "hall-pay");
    right.appendChild(el("strong", "hall-amt", (w.paid && !w.tx ? "Paid " : "") + fmtInt(w.amount) + " $KEEPER"));
    if (w.tx) {
      right.appendChild(link(EXPLORER + "/tx/" + w.tx, "View payout ↗", "hall-tx"));
      var chk = el("span", "hall-check", ""); chk.id = "hallChk" + w.place; right.appendChild(chk);
    } else if (w.paid) {
      // paid, payout link not added yet
    } else {
      right.appendChild(el("span", "hall-pending", "Prizes being sent"));
    }
    li.appendChild(right);
    return li;
  }
  function renderHall() {
    var host = $("hallWeeks");
    if (host) {
      host.textContent = "";
      HALL_WEEKS.forEach(function (wk) {
        var week = el("div", "hall-week");
        week.appendChild(el("p", "hall-intro", wk.intro));
        var list = el("ol", "hall-list");
        wk.winners.forEach(function (w) { list.appendChild(renderHallRow(w)); });
        week.appendChild(list);
        host.appendChild(week);
      });
      return;
    }
    var list = $("hallList"); if (!list) return;
    list.textContent = "";
    hallWinners().forEach(function (w) { list.appendChild(renderHallRow(w)); });
  }
  async function verifyHall() {
    var note = $("hallVerify"); if (!note) return;
    var paid = hallWinners().filter(function (w) { return w.tx && w.wallet; });
    if (!paid.length) { note.textContent = "Week 3 prizes are being sent."; return; }
    try {
      var rec = await rpcBatch(paid.map(function (w) { return ["eth_getTransactionReceipt", [w.tx]]; }));
      var ok = 0;
      paid.forEach(function (w, i) {
        var r = rec[i], good = !!(r && r.status === "0x1" && (r.logs || []).some(function (l) {
          return l.address.toLowerCase() === TOKEN && l.topics[0] === TRANSFER && topicAddr(l.topics[1]) === PRIZE &&
            topicAddr(l.topics[2]) === w.wallet && BigInt(l.data) === BigInt(w.amount) * E18;
        }));
        var c = $("hallChk" + w.place); if (c) c.textContent = good ? "✓ confirmed on-chain" : "";
        if (good) ok++;
      });
      note.textContent = ok === paid.length ? "All " + paid.length + " Week 1 to Week 4 payouts with a link were just re-checked on the Elysium chain: sent from the prize wallet, amounts match." : "Tap a payout to see it on the Elysium explorer.";
    } catch (e) { note.textContent = "Tap a payout to see it on the Elysium explorer."; }
  }

  // ---------- on-chain stats (/stats) ----------
  function setText(id, t) { var n = $(id); if (n) n.textContent = t; }
  async function loadStats() {
    var stamp = $("statsStamp"), btn = $("statsRefresh");
    if (btn) btn.disabled = true;
    if (stamp) stamp.textContent = "Reading the Elysium chain…";
    var errors = 0;
    try {
      var r = await rpcBatch([
        call(TOKEN, SEL.balanceOf + pad32(PRIZE)), call(TOKEN, SEL.totalSupply),
        call(TOKEN, SEL.balanceOf + pad32(LOCK)), call(LOCK, SEL.owner), call(LOCK, SEL.start), call(LOCK, SEL.end),
        call(LOCK, SEL.releasable + pad32(TOKEN)), call(LOCK, SEL.released + pad32(TOKEN)), ["eth_getCode", [LOCK, "latest"]],
        call(STATE_VIEW, LP_POSITION_CALL)
      ]);
      if (r[9]) {
        var lp = BigInt(r[9]);
        setText("lpCheck", lp === LP_LAUNCH_LIQUIDITY ? "✓ unchanged since launch" : lp > LP_LAUNCH_LIQUIDITY ? "✓ still in place" : "changed: check the pool");
      } else setText("lpCheck", "couldn't check right now");
      if (r[0]) setText("prizeBal", fmtTok(BigInt(r[0])));
      if (r[1]) setText("supply", fmtTok(BigInt(r[1])));
      var hasCode = r[8] && r[8] !== "0x";
      if (hasCode && r[2]) {
        setText("lockBal", fmtTok(BigInt(r[2])));
        var owner = r[3] ? topicAddr(r[3]) : "", start = r[4] ? Number(BigInt(r[4])) * 1000 : 0, end = r[5] ? Number(BigInt(r[5])) * 1000 : start;
        setText("lockUnlock", start ? fmtCst(end, true) : "—");
        var left = end - Date.now();
        setText("lockLeft", left > 0 ? untilText(left) + " to go" : "unlock date reached");
        setText("lockReleasable", r[6] != null ? fmtTok(BigInt(r[6])) + " $KEEPER" : "—");
        setText("lockReleased", r[7] != null ? fmtTok(BigInt(r[7])) + " $KEEPER" : "—");
        var ownerEl = $("lockOwner");
        if (ownerEl && owner) { ownerEl.textContent = ""; ownerEl.appendChild(link(EXPLORER + "/address/" + owner, owner === DEV ? "dev wallet " + short(owner) : short(owner))); }
        setText("lockState", left > 0 ? "🔒 Locked" : "🔓 Unlock date reached");
      } else { setText("lockState", "Couldn't read the lock right now"); errors++; }
    } catch (e) { errors++; }

    try {
      var logs = await transferLogs();
      var bal = {}, paid = 0n, payouts = 0;
      logs.forEach(function (l) {
        var f = topicAddr(l.topics[1]), t = topicAddr(l.topics[2]), v = BigInt(l.data);
        bal[f] = (bal[f] || 0n) - v; bal[t] = (bal[t] || 0n) + v;
        if (f === PRIZE) { paid += v; payouts++; }
      });
      var holders = Object.keys(bal).filter(function (a) { return bal[a] >= E18 && !/^0x0{40}$/.test(a); });
      var codes = await rpcBatch(holders.map(function (a) { return ["eth_getCode", [a, "latest"]]; }));
      var wallets = 0, contracts = 0;
      holders.forEach(function (a, i) {
        var c = codes[i];
        if (c == null) return;
        // plain wallets have no code; EIP-7702 smart-account wallets carry a 23-byte 0xef0100… delegation
        if (c === "0x" || /^0xef0100[0-9a-f]{40}$/i.test(c)) wallets++; else contracts++;
      });
      setText("holders", fmtInt(wallets));
      setText("holdersNote", contracts ? "+ " + contracts + " smart contract" + (contracts > 1 ? "s" : "") + " (like the dev-token lock) not counted" : "");
      setText("transfers", fmtInt(logs.length));
      setText("prizePaid", fmtTok(paid));
      setText("prizePayouts", String(payouts));
    } catch (e) { errors++; setText("holders", "—"); }

    if (stamp) stamp.textContent = errors ? "Some numbers couldn't load (the Elysium RPC is busy). Try Refresh in a minute." : "Live from the Elysium chain · updated " + fmtCst(Date.now(), false);
    if (btn) btn.disabled = false;
  }

  function copyBtn(btnId, text) {
    var b = $(btnId); if (!b) return;
    b.addEventListener("click", function () {
      var done = function () { var p = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = p; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done); else done();
    });
  }

  // ---------- boot ----------
  if ($("boards")) {
    loadBoards();
    setInterval(function () { if (!document.hidden) loadBoards(); }, 60000);
    setInterval(contestLine, 30000);
  }
  if ($("hall")) { renderHall(); verifyHall(); }
  if ($("stats")) {
    copyBtn("caCopy2", cfg.CA || TOKEN); copyBtn("prizeCopy2", cfg.PRIZE_WALLET || PRIZE); copyBtn("lockCopy", LOCK);
    loadStats();
    var rb = $("statsRefresh"); if (rb) rb.addEventListener("click", loadStats);
    setInterval(function () { if (!document.hidden) loadStats(); }, 120000);
  }
})();
