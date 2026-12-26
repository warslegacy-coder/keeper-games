/* $KEEPER Game Hub — optional Week 5 NFT badges: 4 game badges (one per game) + Founding Holder, 50 of each.
   Never needed to play. No libraries: EIP-1193 wallet (MetaMask, Rabby, any injected / EIP-6963 wallet). */
(function () {
  "use strict";
  var root = document.getElementById("nft-badges");
  if (!root) return;
  var cfg = window.KEEPER_CONFIG || {};
  var CONTRACT = String(cfg.NFT_BADGE_CONTRACT || "").trim();
  var LIVE = /^0x[0-9a-fA-F]{40}$/.test(CONTRACT);
  var TOKEN = String(cfg.CA || "").trim();
  var RPC = cfg.RPC_URL || "https://rpc.elysium.kinetiq.xyz";
  var EXPLORER = (cfg.EXPLORER_URL || "https://elysium.kinetiq.xyz").replace(/\/$/, "");
  var API = cfg.NFT_CLAIM_API || "";
  var START = Date.parse(cfg.NFT_CLAIM_START || "2026-12-14T05:00:00Z");
  var END = Date.parse(cfg.NFT_CLAIM_END || "2026-12-20T17:00:00Z");
  var MIN = Number(cfg.NFT_MIN_KEEPER || 1000000);
  var BOT = cfg.NFT_BOT_LINK || "https://t.me/KeeperGatehouseBot?start=nft";
  var CHAIN = { chainId: "0x1863d", chainName: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: [RPC], blockExplorerUrls: [EXPLORER + "/explorer"] };
  var SEL = { claim: "ad86ec00", claimedByWallet: "405806ae", balanceOf: "70a08231", minted: "58345563" };
  var MAXN = 50;   // hard cap per tier, same constant as MAX_PER_TIER in the contract (all 5 tiers)
  // tier id (as in the contract) -> badge. game = the score that earns it (null = any game + 1M $KEEPER)
  var TIERS = [
    { id: 1, name: "Guard the Bridge", game: "gtb", href: "/play" },
    { id: 3, name: "Guard the Bridge 2", game: "gtb2", href: "/bridge2/" },
    { id: 4, name: "Tower Maze Defense", game: "tm", href: "/sunken/" },
    { id: 5, name: "Gate Runner", game: "gr", href: "/dash/" },
    { id: 2, name: "Founding Holder", game: null, href: "/play" }
  ];
  var IDS = TIERS.map(function (t) { return t.id; });
  var TIER = {}; TIERS.forEach(function (t) { TIER[t.id] = t; });
  var GAME_NAME = { gtb: "Guard the Bridge", gtb2: "Guard the Bridge 2", tm: "Tower Maze Defense", gr: "Gate Runner" };
  function perTier(v) { var o = {}; IDS.forEach(function (i) { o[i] = v; }); return o; }
  var LOGIN_KEY = "keeperNftLogin";

  var $ = function (id) { return document.getElementById(id); };
  var st = { noCode: undefined, provider: null, wallet: "", login: "", initData: "", elig: null, bal: null, claimed: perTier(false), left: perTier(null), busy: false, tx: perTier("") };

  // ---------- Telegram login: ?nftlogin= from the bot, or Telegram Mini App initData
  try {
    var u = new URL(location.href), l = u.searchParams.get("nftlogin");
    if (l && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(l)) {
      localStorage.setItem(LOGIN_KEY, JSON.stringify({ t: Date.now(), v: l }));
      u.searchParams.delete("nftlogin"); history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    var saved = JSON.parse(localStorage.getItem(LOGIN_KEY) || "null");
    if (saved && saved.v && Date.now() - saved.t < 23 * 3600e3) st.login = saved.v; else if (saved) localStorage.removeItem(LOGIN_KEY);
  } catch (e) {}
  try { var tw = window.Telegram && window.Telegram.WebApp; if (tw && tw.initData) st.initData = tw.initData; } catch (e) {}

  // ---------- helpers
  function fmtLeft(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (d ? d + "d " : "") + (d || h ? h + "h " : "") + m + "m " + (d ? "" : x + "s");
  }
  function phase() { var n = Date.now(); return n < START ? "soon" : n <= END ? "open" : "closed"; }
  function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
  function pad(h) { return h.replace(/^0x/, "").padStart(64, "0"); }
  function rpc(method, params) {
    return fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) throw new Error(j.error.message || "rpc"); return j.result; });
  }
  function ethCall(to, data) { return rpc("eth_call", [{ to: to, data: data }, "latest"]); }
  function fmtKeeper(wei) { var whole = wei / 1000000000000000000n; return Number(whole).toLocaleString("en-US"); }
  function setMsg(t, kind) { var m = $("nftMsg"); m.textContent = t || ""; m.className = "nft-msg" + (kind ? " " + kind : ""); }

  // ---------- wallet discovery (EIP-6963 + window.ethereum fallback)
  var announced = [];
  window.addEventListener("eip6963:announceProvider", function (ev) { if (ev.detail && ev.detail.provider) announced.push(ev.detail); });
  try { window.dispatchEvent(new Event("eip6963:requestProvider")); } catch (e) {}
  function pickProvider() {
    var pref = ["io.rabby", "io.metamask"];
    for (var i = 0; i < pref.length; i++) for (var j = 0; j < announced.length; j++) if ((announced[j].info && announced[j].info.rdns || "").indexOf(pref[i]) === 0) return announced[j].provider;
    if (announced.length) return announced[0].provider;
    if (window.ethereum) return (Array.isArray(window.ethereum.providers) && window.ethereum.providers[0]) || window.ethereum;
    return (window.phantom && window.phantom.ethereum) || null;
  }
  function ensureChain(p) {
    return p.request({ method: "eth_chainId" }).then(function (id) {
      if (String(id).toLowerCase() === CHAIN.chainId) return;
      return p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN.chainId }] }).catch(function (e) {
        if (e && (e.code === 4902 || (e.data && e.data.originalError && e.data.originalError.code === 4902) || /unrecognized|not added|unknown chain/i.test(e.message || "")))
          return p.request({ method: "wallet_addEthereumChain", params: [CHAIN] });
        throw e;
      });
    });
  }
  // phone without a wallet extension (e.g. Chrome/Telegram browser): offer to reopen this page inside a wallet app, keeping the Telegram login
  function showDeepLinks() {
    try {
      var u = new URL(location.href); u.hash = "#nft-badges"; if (st.login) u.searchParams.set("nftlogin", st.login);
      $("nftDeepMm").href = "https://metamask.app.link/dapp/" + u.host + u.pathname + u.search + u.hash;
      $("nftDeepPh").href = "https://phantom.app/ul/browse/" + encodeURIComponent(u.href) + "?ref=" + encodeURIComponent(location.origin);
      $("nftDeep").hidden = false;
    } catch (e) {}
  }
  function connect() {
    var p = pickProvider();
    if (!p) { setMsg("No wallet found. Open this page in MetaMask, Phantom or Rabby (or a browser with the extension). Playing never needs a wallet.", "warn"); showDeepLinks(); return; }
    st.busy = true; render();
    p.request({ method: "eth_requestAccounts" }).then(function (acc) {
      st.provider = p; st.wallet = (acc && acc[0]) || "";
      if (p.on && !p._keeperNft) { p._keeperNft = 1; p.on("accountsChanged", function (a) { st.wallet = (a && a[0]) || ""; st.elig = null; refresh(); }); }
      return ensureChain(p).then(function () { setMsg(""); }, function (e) {
        // wallet is connected but still on another network (or the switch was refused): keep the account, say what to do; the claim step asks again
        setMsg(e && e.code === 4001 ? "Wallet request cancelled. Switch your wallet to Elysium (chain ID 99901) to claim; tapping Claim will ask again." : "Couldn't switch to Elysium: " + ((e && e.message) || "wallet error") + ". Switch networks in your wallet to claim.", "warn");
      });
    }).then(function () { return refresh(); })
      .catch(function (e) { setMsg(e && e.code === 4001 ? "Wallet request cancelled." : "Couldn't connect: " + ((e && e.message) || "wallet error"), "warn"); })
      .then(function () { st.busy = false; render(); });
  }
  function refresh() {
    var jobs = [];
    if (st.wallet && /^0x[0-9a-fA-F]{40}$/.test(TOKEN))
      jobs.push(ethCall(TOKEN, "0x" + SEL.balanceOf + pad(st.wallet)).then(function (r) { st.bal = BigInt(r); }).catch(function () { st.bal = null; }));
    if (st.wallet && LIVE) IDS.forEach(function (t) {
      jobs.push(ethCall(CONTRACT, "0x" + SEL.claimedByWallet + pad("0x" + t.toString(16)) + pad(st.wallet)).then(function (r) { st.claimed[t] = BigInt(r) !== 0n; }).catch(function () {}));
    });
    jobs.push(refreshSupply());
    if (LIVE && API && (st.login || st.initData)) jobs.push(checkElig());
    return Promise.all(jobs).then(render);
  }
  // remaining badges per tier, read straight from the contract (works without a wallet or Telegram login)
  function refreshSupply() {
    if (!LIVE) return Promise.resolve();
    if (st.noCode === undefined) rpc("eth_getCode", [CONTRACT, "latest"]).then(function (c) { st.noCode = !c || c === "0x"; render(); }).catch(function () {});
    return Promise.all(IDS.map(function (t) {
      return ethCall(CONTRACT, "0x" + SEL.minted + pad("0x" + t.toString(16))).then(function (r) { st.left[t] = Math.max(0, MAXN - Number(BigInt(r))); }).catch(function () {});
    }));
  }
  function checkElig() {
    var body = { wallet: st.wallet || undefined };
    if (st.login) body.nftLogin = st.login; else body.initData = st.initData;
    return fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok && j.error === "telegram_login_required") { st.login = ""; try { localStorage.removeItem(LOGIN_KEY); } catch (e) {} }
        j._w = body.wallet || "";   // which wallet this answer was for
        st.elig = j;
        if (j && j.supply) IDS.forEach(function (t) { if (j.supply[t] && typeof j.supply[t].left === "number") st.left[t] = j.supply[t].left; });
      }).catch(function () { st.elig = { ok: false, error: "network" }; });
  }
  // wallets show contract errors by name or only as a 4-byte selector; map both to plain words
  var REASONS = [
    ["SoldOut", "52df9fe5", "Sold out: all " + MAXN + " of this badge are claimed. Your other badges are not affected."],
    ["NotEnoughKeeper", "48c86399", "Founding Holder needs 1,000,000 $KEEPER in this wallet."],
    ["BadTier", "21a9b143", "That badge is not available."],
    ["WalletAlreadyClaimed", "2fad2c3c", "This wallet already claimed this badge."],
    ["TelegramAlreadyClaimed", "1e8fd6d9", "This Telegram account already claimed this badge (1 per Telegram account)."],
    ["PassExpired", "cf3fb700", "That claim pass expired. Tap Claim again for a fresh one."],
    ["ClaimClosed", "f6e85041", "The claim window is closed."],
    ["ClaimNotOpen", "6b687806", "The claim window has not opened yet."],
    ["BadSignature", "5cd5d233", "The claim pass did not match this wallet. Reload the page and try again."]
  ];
  function claimReason(m) {
    for (var i = 0; i < REASONS.length; i++) if (m.indexOf(REASONS[i][0]) >= 0 || m.indexOf(REASONS[i][1]) >= 0) return REASONS[i][2];
    return /AlreadyClaimed/i.test(m) ? "Already claimed for this wallet or Telegram account." : "Claim failed: " + (m || "wallet error");
  }
  function claim(tier) {
    var pass = st.elig && st.elig.passes && st.elig.passes[tier];
    if (!pass || !st.provider) return;
    var sig = pass.signature.replace(/^0x/, "");
    var data = "0x" + SEL.claim + pad("0x" + tier.toString(16)) + pad(st.elig.tgHash) + pad("0x" + Number(pass.deadline).toString(16)) +
      pad("0x80") + pad("0x41") + sig.padEnd(192, "0");
    st.busy = true; setMsg("Confirm the claim in your wallet (gas is a tiny bit of HYPE)…"); render();
    ensureChain(st.provider).then(function () {
      return st.provider.request({ method: "eth_sendTransaction", params: [{ from: st.wallet, to: CONTRACT, data: data }] });
    }).then(function (hash) {
      st.tx[tier] = hash; setMsg("Claim sent. Waiting for Elysium to confirm…"); render();
      return waitReceipt(hash);
    }).then(function (rc) {
      if (rc && rc.status === "0x1") { st.claimed[tier] = true; refreshSupply().then(render); setMsg(TIER[tier].name + " badge claimed! 🐈🔑", "ok"); }
      else setMsg("The claim transaction failed. Check it on the explorer.", "warn");
    }).catch(function (e) {
      var m = (e && (e.data && e.data.message || e.message)) || "";
      setMsg(e && e.code === 4001 ? "Claim cancelled." : claimReason(m), "warn");
      st.elig = null; refresh();
    }).then(function () { st.busy = false; render(); });
  }
  function waitReceipt(hash) {
    return new Promise(function (res) {
      var n = 0; (function poll() {
        rpc("eth_getTransactionReceipt", [hash]).then(function (r) { if (r) res(r); else if (++n < 90) setTimeout(poll, 2000); else res(null); }).catch(function () { if (++n < 90) setTimeout(poll, 2000); else res(null); });
      })();
    });
  }

  // ---------- render
  function tierElig(t) {   // does the Worker say this player really scored in the game that earns tier t?
    var e = st.elig; if (!e || !e.ok) return null;
    if (e.tiers && e.tiers[t]) return !!e.tiers[t].eligible;
    return TIER[t].game ? (e.games || []).indexOf(TIER[t].game) >= 0 : !!e.eligible;
  }
  function tierState(t) {
    var ph = phase();
    if (st.claimed[t]) return { label: "Claimed ✓", dis: true, cls: "done" };
    if (LIVE && st.noCode === true) return { label: "Contract not found", dis: true };
    if (LIVE && st.left[t] === 0) return { label: "Sold out", dis: true, cls: "sold" };
    if (!LIVE || ph === "soon") return { label: "Opens Mon Dec 14", dis: true };
    if (ph === "closed") return { label: "Claim window closed", dis: true };
    if (!st.login && !st.initData) return { label: "Verify Telegram first", dis: true };
    if (!st.elig) return { label: "Checking…", dis: true };
    if (!st.elig.ok) return st.elig.error === "telegram_login_required" ? { label: "Verify Telegram first", dis: true } : { label: "Couldn't check. Reload", dis: true };
    if (tierElig(t) === false) return { label: "Play to earn", dis: true, cls: "earn" };
    if (!st.wallet) return { label: "Connect wallet to claim", dis: true };
    if (t === 2 && st.bal != null && st.bal < BigInt(MIN) * 1000000000000000000n) return { label: "Needs 1M $KEEPER", dis: true };
    if ((st.elig._w || "") !== st.wallet) return { label: "Checking…", dis: true };
    if (!st.elig.passes || !st.elig.passes[t]) return { label: "Not available yet", dis: true };
    return { label: st.busy ? "Working…" : "Claim", dis: st.busy, go: true };
  }
  // "earn it by playing <game>" hint: only when we know the player is not eligible and the badge is still available
  function hintFor(t, s) {
    if (s.cls === "done" || s.cls === "sold" || !LIVE || st.noCode === true) return null;
    if (!st.elig || !st.elig.ok || phase() !== "open") return null;
    if (tierElig(t) === false) return t === 2 ? { text: "Earn it: get a score in any game, then hold 1,000,000 $KEEPER.", href: "/play", link: "Play a game →" } : { text: "Earn it by playing " + TIER[t].name + ".", href: TIER[t].href, link: "Play now →" };
    if (t === 2 && st.wallet && st.bal != null && st.bal < BigInt(MIN) * 1000000000000000000n) return { text: "Hold 1,000,000 $KEEPER in this wallet to claim it.", href: "", link: "" };
    return null;
  }
  function render() {
    var ph = phase(), now = Date.now();
    $("nftTimer").textContent = ph === "soon" ? "Opens in " + fmtLeft(START - now) : ph === "open" ? "Closes in " + fmtLeft(END - now) : "Claim window closed";
    $("nftWindow").textContent = ph === "closed" ? "Minting is closed for good. Badges stay tradable." : "Mon Dec 14, 12:00 AM CST → Sun Dec 20, 12:00 PM CST";
    var tgBtn = $("nftTg"), tgOk = !!(st.login || st.initData);
    tgBtn.textContent = tgOk ? "Telegram verified ✓" : "Verify with Telegram";
    tgBtn.classList.toggle("ok", tgOk);
    if (tgOk) tgBtn.removeAttribute("href"); else tgBtn.href = BOT;
    var wb = $("nftConnect");
    wb.textContent = st.wallet ? "Wallet " + short(st.wallet) : st.busy ? "Connecting…" : "Connect Wallet";
    wb.disabled = st.busy || !!st.wallet; wb.classList.toggle("ok", !!st.wallet);
    var info = [];
    if (st.wallet) info.push(st.bal == null ? "$KEEPER balance: …" : "$KEEPER balance: " + fmtKeeper(st.bal));
    if (st.elig && st.elig.ok) info.push(st.elig.eligible ? "Scores found ✓ (" + (st.elig.games || []).map(function (g) { return GAME_NAME[g] || g; }).join(", ") + ")" : "No game score yet: play any game once, then come back.");
    if (!LIVE) info.push("Preview: claiming turns on when the badge contract goes live.");
    if (LIVE && st.noCode === true) info.push("Badge contract not found on Elysium yet. Nothing can be claimed.");
    $("nftInfo").textContent = info.join(" · ");
    IDS.forEach(function (t) {
      var s = tierState(t), b = $("nftClaim" + t), card = $("nftCard" + t);
      b.textContent = s.label; b.disabled = !!s.dis; b.classList.toggle("go", !!s.go); b.classList.toggle("done", s.cls === "done"); b.classList.toggle("sold", s.cls === "sold"); b.classList.toggle("earn", s.cls === "earn");
      if (card) { card.classList.toggle("is-sold", s.cls === "sold"); card.classList.toggle("is-claimed", s.cls === "done"); }
      var lf = $("nftLeft" + t), left = st.left[t];
      if (lf) {
        lf.textContent = !LIVE || left == null ? "Limited: 50 total" : left === 0 ? "Sold out · all 50 claimed" : left + " of " + MAXN + " left";
        lf.classList.toggle("sold", LIVE && left === 0);
      }
      var h = $("nftHint" + t), hint = hintFor(t, s);
      if (h) {
        if (!hint) { h.hidden = true; h.textContent = ""; }
        else { h.hidden = false; h.textContent = hint.text + " "; if (hint.href) { var a = document.createElement("a"); a.href = hint.href; a.textContent = hint.link; h.appendChild(a); } }
      }
      var tx = $("nftTx" + t);
      if (st.tx[t]) { tx.hidden = false; tx.href = EXPLORER + "/tx/" + st.tx[t]; tx.textContent = "View transaction ↗"; } else tx.hidden = true;
    });
  }
  $("nftConnect").addEventListener("click", connect);
  IDS.forEach(function (t) { $("nftClaim" + t).addEventListener("click", function () { claim(t); }); });
  render(); setInterval(render, 1000);
  if (LIVE) { refreshSupply().then(render); setInterval(function () { if (!st.busy) refreshSupply().then(render); }, 30000); }
  if (st.login || st.initData) refresh();
})();
