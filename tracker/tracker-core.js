/* Elysium Bridge Tracker core logic (read-only, no wallet). MIT licensed.
 * Works in browsers (window.BridgeTrackerCore) and Node 18+ (module.exports).
 *
 * Timing model (Arbitrum BoLD rollup on HyperEVM):
 *  - A withdrawal is covered by the first checkpoint (assertion) whose Elysium block has sendCount > its position.
 *  - A checkpoint becomes confirmable at its createdAtBlock + the confirmPeriodBlocks recorded in its PARENT
 *    assertion (each AssertionCreated event records the period that applies to its children).
 *  - Checkpoints are confirmed in order, so a checkpoint can't be confirmed before every earlier one:
 *    readyBlock(i) = max(readyBlock(i-1), createdAtBlock(i) + parentPeriod(i)).
 *  - Once that block has passed, the withdrawal is waiting on Elysium's validator to send the confirmation. */
(function (root) {
  "use strict";
  const CFG = {
    elysiumRpcs: ["https://rpc.elysium.kinetiq.xyz", "https://rpc-live.elysp.com", "https://rpc-live.boxa.club"],
    // Official HyperEVM RPC: used for every contract read (latestConfirmed, getAssertion, isSpent). ~100 req/min/IP.
    hyperRpcs: ["https://rpc.hyperliquid.xyz/evm", "https://rpc.hypurrscan.io"],
    // Public HyperEVM RPCs that allow wide eth_getLogs ranges (used only to list checkpoint events; results are
    // cross-checked against the official RPC). Tried in order; the official 1000-block RPC is the last resort.
    hyperLogRpcs: [
      { url: "https://rpc.purroofgroup.com", maxRange: 100000 },
      { url: "https://hyperliquid.drpc.org", maxRange: 10000 },
    ],
    elysiumChainId: 99901,
    hyperChainId: 999,
    arbSys: "0x0000000000000000000000000000000000000064",
    outbox: "0xec6b106dfa14428fe5eec2a4065a7be599f02728",
    rollup: "0x508C173dFe5F737B3493195Bf785d71fA76fD217",
    elysiumExplorerTx: null, // set if a public Elysium explorer exists
    hyperExplorerTx: "https://hyperevmscan.io/tx/",
    claimUrl: "https://elysium.kinetiq.xyz/bridge",
  };
  const TOPIC = {
    L2ToL1Tx: "0x3e7aafa77dbf186b7fd488006beff893744caa3c4f6f299e8a709fa2087374fc",
    WithdrawalInitiated: "0x3073a74ecb728d10be779fe19a74a1428e20468f5b4d167bf9c73d9067847d73",
    Transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
    AssertionCreated: "0x901c3aee23cf4478825462caaab375c606ab83516060388344f0650340753630",
  };
  const SEL = {
    isSpent: "0x5a129efe", confirmPeriodBlocks: "0x2e7acfa6", latestConfirmed: "0x65f7f80d",
    getAssertion: "0x88302884", symbol: "0x95d89b41", decimals: "0x313ce567", name: "0x06fdde03",
  };
  // Last-resort labels for well-known HyperEVM tokens, used only if symbol() can't be read on either chain.
  const KNOWN_TOKENS = {
    "0xb88339cb7199b77e23db6e890353e22632ba630f": { symbol: "USDC", decimals: 6 },
    "0x5555555555555555555555555555555555555555": { symbol: "WHYPE", decimals: 18 },
    "0x000000000000780555bd0bca3791f89f9542c2d6": { symbol: "KNTQ", decimals: 18 },
  };

  // ---------- tiny helpers ----------
  const strip = (h) => (h.startsWith("0x") ? h.slice(2) : h);
  const word = (data, i) => "0x" + strip(data).slice(64 * i, 64 * (i + 1));
  const big = (h) => BigInt(!h || h === "0x" ? 0 : h);
  const num = (h) => Number(BigInt(h));
  const addrFromWord = (w) => "0x" + strip(w).slice(24);
  const pad32 = (v) => BigInt(v).toString(16).padStart(64, "0");
  const padAddr = (a) => "0x" + strip(a).toLowerCase().padStart(64, "0");
  const hex = (n) => "0x" + BigInt(n).toString(16);
  const isTxHash = (s) => /^0x[0-9a-fA-F]{64}$/.test(s);
  const isAddress = (s) => /^0x[0-9a-fA-F]{40}$/.test(s);
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  function decodeString(data) {
    const d = strip(data || "");
    if (!d.length) return "";
    if (d.length === 64) return fromHex(d).replace(/\0+$/, ""); // bytes32-style symbol
    const len = Number(BigInt("0x" + d.slice(64, 128)));
    return fromHex(d.slice(128, 128 + len * 2));
  }
  function fromHex(h) {
    let s = ""; for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
  function formatUnits(v, dec) {
    const neg = v < 0n; if (neg) v = -v;
    const base = 10n ** BigInt(dec); const whole = v / base; let frac = dec ? (v % base).toString().padStart(dec, "0").replace(/0+$/, "") : "";
    if (frac.length > 6) frac = frac.slice(0, 6).replace(/0+$/, "");
    return (neg ? "-" : "") + whole.toLocaleString("en-US") + (frac ? "." + frac : "");
  }
  class TrackerError extends Error { constructor(msg, detail) { super(msg); this.detail = detail; this.name = "TrackerError"; } }

  // ---------- RPC with fallbacks + JSON-RPC batching ----------
  let rpcId = 1;
  const stats = { el: 0, he: 0, heLogs: 0 };
  async function post(url, body, timeoutMs = 20000) {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const t = ctl && setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      if (!r.ok) throw new Error(new URL(url).host + " HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (e && e.name === "AbortError") throw new Error(new URL(url).host + " timed out");
      throw e;
    } finally { if (t) clearTimeout(t); }
  }
  // calls: [[method, params], ...] -> results in the same order. Throws if any call fails.
  async function batch(urls, calls, tries = 3, counter) {
    if (!calls.length) return [];
    let lastErr;
    for (let attempt = 0; attempt < tries; attempt++) {
      for (const url of urls) {
        try {
          if (counter) stats[counter] += calls.length;
          const ids = calls.map(() => rpcId++);
          const body = calls.length === 1 ? { jsonrpc: "2.0", id: ids[0], method: calls[0][0], params: calls[0][1] }
            : calls.map((c, i) => ({ jsonrpc: "2.0", id: ids[i], method: c[0], params: c[1] }));
          let j = await post(url, body);
          if (!Array.isArray(j)) j = [j];
          const byId = new Map(j.map((x) => [x.id, x]));
          return ids.map((id) => {
            const x = byId.get(id);
            if (!x) throw new Error(new URL(url).host + ": missing response");
            if (x.error) throw new Error(new URL(url).host + ": " + (x.error.message || JSON.stringify(x.error)));
            return x.result;
          });
        } catch (e) { lastErr = e; if (typeof process !== "undefined" && process.env && process.env.TRACKER_DEBUG) console.error("[rpc]", url, calls[0][0], calls.length, e.message); }
      }
      if (attempt < tries - 1) await sleep(800 * (attempt + 1));
    }
    throw lastErr;
  }
  const rpc = async (urls, method, params, counter) => (await batch(urls, [[method, params]], 3, counter))[0];
  const el = (m, p) => rpc(CFG.elysiumRpcs, m, p, "el");
  const he = (m, p) => rpc(CFG.hyperRpcs, m, p, "he");
  // Elysium's public RPC rate-limits per call (~20/s, small bursts), so batch in groups of 20, pace them,
  // keep the calls that succeeded and retry only the ones that were rate limited.
  async function elBatch(calls, onProgress) {
    const SIZE = 20, results = new Array(calls.length), todo = calls.map((_, i) => i);
    let lastErr, round = 0;
    while (todo.length && round < 6) {
      const failed = [];
      for (let i = 0; i < todo.length; i += SIZE) {
        const idx = todo.slice(i, i + SIZE);
        const url = CFG.elysiumRpcs[round % CFG.elysiumRpcs.length];
        try {
          stats.el += idx.length;
          const ids = idx.map(() => rpcId++);
          let j = await post(url, idx.map((k, n) => ({ jsonrpc: "2.0", id: ids[n], method: calls[k][0], params: calls[k][1] })));
          if (!Array.isArray(j)) throw new Error(new URL(url).host + ": " + ((j && j.error && j.error.message) || "bad batch response"));
          const byId = new Map(j.map((x) => [x.id, x]));
          idx.forEach((k, n) => { const x = byId.get(ids[n]); if (x && !x.error) results[k] = x.result; else { failed.push(k); if (x && x.error) lastErr = new Error(new URL(url).host + ": " + x.error.message); } });
        } catch (e) { lastErr = e; failed.push(...idx); }
        onProgress && onProgress(calls.length - failed.length - (todo.length - i - idx.length), calls.length);
        if (i + SIZE < todo.length) await sleep(1000);
      }
      todo.splice(0, todo.length, ...failed);
      if (todo.length) await sleep(1500 * ++round);
    }
    if (todo.length) throw lastErr || new Error("Elysium RPC didn't answer");
    return results;
  }
  const heBatch = (calls) => batch(CFG.hyperRpcs, calls, 3, "he");
  const callP = (to, data) => ["eth_call", [{ to, data }, "latest"]];
  const heCall = (to, data) => he("eth_call", [{ to, data }, "latest"]);
  const elCall = (to, data) => el("eth_call", [{ to, data }, "latest"]);

  // ---------- chain reads ----------
  // HyperEVM tip, latest confirmed assertion and block speed in two batched requests.
  async function hyperBasics() {
    const [tipHex, lcHash] = await heBatch([["eth_blockNumber", []], callP(CFG.rollup, SEL.latestConfirmed)]);
    const tip = num(tipHex), span = 50000;
    const [a, b] = await heBatch([["eth_getBlockByNumber", [hex(tip), false]], ["eth_getBlockByNumber", [hex(tip - span), false]]]);
    if (!a || !b) throw new TrackerError("HyperEVM didn't return block data");
    const cad = { tip, tipTime: num(a.timestamp), secPerBlock: (num(a.timestamp) - num(b.timestamp)) / span };
    if (!(cad.secPerBlock > 0.1 && cad.secPerBlock < 10)) throw new TrackerError("HyperEVM block timing looks wrong (" + cad.secPerBlock + " s/block)");
    if (!/^0x[0-9a-f]{64}$/i.test(lcHash) || big(lcHash) === 0n) throw new TrackerError("Couldn't read the latest confirmed checkpoint from the rollup");
    return { cad, lcHash: lcHash.toLowerCase() };
  }
  function decodeAssertion(d) {
    return { firstChildBlock: num(word(d, 0)), secondChildBlock: num(word(d, 1)), createdAtBlock: num(word(d, 2)), status: num(word(d, 4)) };
  }
  // AssertionCreated: topic1 = assertionHash, topic2 = parentHash;
  // data word 13 = afterState Elysium blockHash, word 24 = confirmPeriodBlocks that applies to this assertion's children.
  function nodeFromLog(lg) {
    if (lg.address.toLowerCase() !== CFG.rollup.toLowerCase() || lg.topics[0] !== TOPIC.AssertionCreated) throw new TrackerError("Unexpected checkpoint event");
    const k = num(word(lg.data, 24));
    if (!(k > 0 && k < 10000000)) throw new TrackerError("Couldn't read the challenge period recorded in a checkpoint");
    return { hash: lg.topics[1].toLowerCase(), p: lg.topics[2].toLowerCase(), c: num(lg.blockNumber), k, b: word(lg.data, 13).toLowerCase() };
  }
  async function logsAt(block, topics) {
    return he("eth_getLogs", [{ address: CFG.rollup, fromBlock: hex(block), toBlock: hex(block), topics: [TOPIC.AssertionCreated, ...topics] }]);
  }
  // All AssertionCreated logs in [from, to] from a wide-range RPC, in parallel chunks.
  async function wideLogs(from, to, onProgress) {
    let lastErr;
    for (const src of CFG.hyperLogRpcs) {
      try {
        const ranges = [];
        for (let f = from; f <= to; f += src.maxRange) ranges.push([f, Math.min(to, f + src.maxRange - 1)]);
        if (ranges.length > 80) throw new Error("range too large for " + src.url);
        const out = new Array(ranges.length); let next = 0, done = 0;
        const worker = async () => {
          while (next < ranges.length) {
            const i = next++; const [f, t] = ranges[i];
            out[i] = await batch([src.url], [["eth_getLogs", [{ address: CFG.rollup, fromBlock: hex(f), toBlock: hex(t), topics: [TOPIC.AssertionCreated] }]]], 2, "heLogs").then((r) => r[0]);
            done++; onProgress && onProgress(`Reading checkpoints… ${Math.round((done / ranges.length) * 100)}%`);
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, ranges.length) }, worker));
        return { logs: out.flat(), source: new URL(src.url).host };
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error("no wide-range log RPC configured");
  }

  // Persistent cache of checkpoint nodes (immutable once created): hash -> {p,c,k,b, n,s,t,l1}
  const LS_KEY = "elysium-bridge-tracker:assertions:v2";
  let nodes = {};
  const snap = (typeof root !== "undefined" && root.ELYSIUM_ASSERTION_SNAPSHOT) || null;
  if (snap && snap.nodes) Object.assign(nodes, snap.nodes);
  try { if (typeof localStorage !== "undefined") Object.assign(nodes, JSON.parse(localStorage.getItem(LS_KEY) || "{}")); } catch (e) {}
  function saveNodes(keep) {
    try { if (typeof localStorage !== "undefined") localStorage.setItem(LS_KEY, JSON.stringify(compact(keep))); } catch (e) {}
  }
  // Drop the Elysium blockHash once the block's data is known (keeps cache/snapshot small).
  function compact(keep) { const o = {}; for (const h of keep) { const { b, ...rest } = nodes[h]; o[h] = rest.n !== undefined ? rest : nodes[h]; } return o; }
  function childIndex() { const m = {}; for (const h in nodes) { const p = nodes[h].p; if (p && !(p in m)) m[p] = h; } return m; }
  function walkFrom(lc) { const kids = childIndex(); const list = [lc]; let cur = lc; const seen = new Set([lc]); while (kids[cur] && !seen.has(kids[cur])) { cur = kids[cur]; seen.add(cur); list.push(cur); } return list; }

  let chainCache = null;
  async function assertionChain(basics, onProgress) {
    if (chainCache && chainCache.lc === basics.lcHash && Date.now() - chainCache.at < 60000) return chainCache.v;
    const { cad, lcHash } = basics;
    const progress = (m) => onProgress && onProgress(m);
    progress("Reading the latest confirmed checkpoint…");
    // 1) the latest confirmed node (its log gives its own Elysium block and the period for its child)
    if (!nodes[lcHash]) {
      const a = decodeAssertion(await heCall(CFG.rollup, SEL.getAssertion + strip(lcHash)));
      if (!a.createdAtBlock) throw new TrackerError("Couldn't read the latest confirmed checkpoint");
      const lg = await logsAt(a.createdAtBlock, [lcHash]);
      if (!lg.length) throw new TrackerError("Couldn't find the latest confirmed checkpoint's event");
      nodes[lcHash] = nodeFromLog(lg[0]);
    }
    // 2) everything after the last node we already know about
    let list = walkFrom(lcHash);
    let tailHash = list[list.length - 1];
    let source = "cache";
    if (nodes[tailHash].c < cad.tip) {
      progress("Reading pending checkpoints from HyperEVM…");
      let gotWide = false;
      try {
        const { logs, source: s } = await wideLogs(nodes[tailHash].c + 1, cad.tip, onProgress);
        for (const lg of logs) { const n = nodeFromLog(lg); if (!nodes[n.hash]) nodes[n.hash] = n; }
        source = s; gotWide = true;
      } catch (e) { /* fall back to walking one by one on the official RPC */ }
      if (!gotWide) {
        source = "official RPC (slow path)";
        let cur = tailHash, steps = 0;
        for (;;) {
          const a = decodeAssertion(await heCall(CFG.rollup, SEL.getAssertion + strip(cur)));
          if (!a.firstChildBlock) break;
          const lg = await logsAt(a.firstChildBlock, [null, cur]);
          if (!lg.length) throw new TrackerError("Couldn't follow the checkpoint chain on HyperEVM");
          const n = nodeFromLog(lg[0]); nodes[n.hash] = n; cur = n.hash;
          progress(`Reading pending checkpoints one by one (${++steps})… this is the slow backup path`);
        }
      }
      list = walkFrom(lcHash);
      tailHash = list[list.length - 1];
    }
    // 3) cross-check the newest checkpoint against the official RPC (catches a bad third-party log source)
    const verify = list.length > 1 ? tailHash : null;
    if (verify && source !== "cache" && !source.startsWith("official")) {
      const a = decodeAssertion(await heCall(CFG.rollup, SEL.getAssertion + strip(verify)));
      if (a.createdAtBlock !== nodes[verify].c) throw new TrackerError("Checkpoint data from " + source + " didn't match the official HyperEVM RPC");
    }
    // 4) Elysium block (sendCount) for each node, batched; cached forever
    const missing = list.filter((h) => nodes[h].n === undefined);
    if (missing.length) {
      progress(`Matching ${missing.length} checkpoint(s) to Elysium blocks…`);
      const blocks = await elBatch(missing.map((h) => ["eth_getBlockByHash", [nodes[h].b, false]]),
        (d, t) => progress(`Matching checkpoints to Elysium blocks… ${d}/${t}`));
      blocks.forEach((b, i) => {
        if (!b) throw new TrackerError("Elysium didn't return a checkpoint block");
        Object.assign(nodes[missing[i]], { n: num(b.number), s: num(b.sendCount), t: num(b.timestamp), l1: num(b.l1BlockNumber) });
      });
    }
    saveNodes(list);
    // 5) timing per pending checkpoint
    const info = (h) => ({ hash: h, createdAtBlock: nodes[h].c, periodForChildren: nodes[h].k, l2Block: nodes[h].n, sendCount: nodes[h].s, l2ParentBlock: nodes[h].l1 });
    const confirmed = info(lcHash);
    const pending = [];
    let prevReady = 0;
    for (let i = 1; i < list.length; i++) {
      const x = info(list[i]);
      x.parentPeriod = nodes[list[i - 1]].k;              // period recorded in the parent assertion
      x.eligibleBlock = x.createdAtBlock + x.parentPeriod; // own earliest confirmation block
      x.readyBlock = Math.max(prevReady, x.eligibleBlock); // in-order confirmation
      prevReady = x.readyBlock;
      pending.push(x);
    }
    const all = [confirmed, ...pending];
    const recent = all.slice(-11);
    const gaps = []; for (let i = 1; i < recent.length; i++) gaps.push(recent[i].createdAtBlock - recent[i - 1].createdAtBlock);
    const interval = median(gaps) || 3600;
    const lag = median(all.slice(-5).filter((x) => x.l2ParentBlock).map((x) => x.createdAtBlock - x.l2ParentBlock)) || interval;
    const tail = all[all.length - 1];
    const v = { confirmed, pending, interval, lag, tail, currentPeriod: tail.periodForChildren, source };
    chainCache = { at: Date.now(), lc: lcHash, v };
    return v;
  }

  // ---------- tokens ----------
  const tokenCache = new Map();
  async function readMeta(address, callFn) {
    const [s, d] = await Promise.allSettled([callFn(address, SEL.symbol), callFn(address, SEL.decimals)]);
    const symbol = s.status === "fulfilled" ? decodeString(s.value).trim() : "";
    const decimals = d.status === "fulfilled" && d.value && d.value !== "0x" ? num(d.value) : null;
    return { symbol, decimals: decimals !== null && decimals <= 36 ? decimals : null };
  }
  // Resolve symbol/decimals: Elysium token, then its HyperEVM counterpart, then a small known list.
  async function tokenMeta(l2Token, l1Token) {
    const k = (l2Token || "") + "|" + (l1Token || "");
    if (tokenCache.has(k)) return tokenCache.get(k);
    let symbol = "", decimals = null;
    const tries = [];
    if (l2Token) tries.push([l2Token, elCall]);
    if (l1Token) tries.push([l1Token, heCall]);
    for (const [a, fn] of tries) {
      try { const m = await readMeta(a, fn); if (!symbol && m.symbol) symbol = m.symbol; if (decimals === null && m.decimals !== null) decimals = m.decimals; } catch (e) {}
      if (symbol && decimals !== null) break;
    }
    const known = KNOWN_TOKENS[(l1Token || "").toLowerCase()];
    if (known) { if (!symbol) symbol = known.symbol; if (decimals === null) decimals = known.decimals; }
    const meta = { symbol: symbol || null, decimals, resolved: !!symbol && decimals !== null };
    if (meta.resolved) tokenCache.set(k, meta);
    return meta;
  }

  // Decode every withdrawal (L2ToL1Tx) inside one Elysium receipt
  async function decodeReceipt(receipt) {
    const out = [];
    for (const lg of receipt.logs) {
      if (lg.address.toLowerCase() !== CFG.arbSys || lg.topics[0] !== TOPIC.L2ToL1Tx) continue;
      const w = {
        txHash: receipt.transactionHash,
        l2BlockNumber: num(receipt.blockNumber),
        caller: addrFromWord(word(lg.data, 0)),
        destination: addrFromWord(lg.topics[1]),
        position: big(lg.topics[3]),
        arbBlockNum: num(word(lg.data, 1)),
        ethBlockNum: num(word(lg.data, 2)),
        timestamp: num(word(lg.data, 3)),
        callvalue: big(word(lg.data, 4)),
      };
      // Token withdrawal? look for gateway WithdrawalInitiated with _l2ToL1Id == position
      const wi = receipt.logs.find((x) => x.topics[0] === TOPIC.WithdrawalInitiated && x.topics[3] && big(x.topics[3]) === w.position);
      if (wi) {
        w.kind = "token";
        w.l1Token = addrFromWord(word(wi.data, 0));
        w.from = addrFromWord(wi.topics[1]);
        w.recipient = addrFromWord(wi.topics[2]);
        w.amountRaw = big(word(wi.data, 2));
        const burn = receipt.logs.find((x) => x.topics[0] === TOPIC.Transfer && x.topics.length === 3 && big(x.topics[2]) === 0n && big(x.data) === w.amountRaw);
        if (burn) w.l2Token = burn.address;
        const meta = await tokenMeta(w.l2Token, w.l1Token);
        w.symbol = meta.symbol || "unknown token"; w.decimals = meta.decimals; w.tokenResolved = meta.resolved;
      } else if (w.callvalue > 0n) {
        w.kind = "native"; w.recipient = w.destination; w.from = w.caller; w.amountRaw = w.callvalue; w.symbol = "HYPE"; w.decimals = 18; w.tokenResolved = true;
      } else {
        w.kind = "message"; w.recipient = w.destination; w.from = w.caller;
      }
      if (w.amountRaw !== undefined) w.amount = w.decimals !== null ? formatUnits(w.amountRaw, w.decimals) : w.amountRaw.toString() + " (raw units)";
      out.push(w);
    }
    return out;
  }

  // Status for one decoded withdrawal.
  //   state: claimed | ready | waiting | confirming (challenge period over, waiting on the validator)
  //   basis: "assertion" (covering checkpoint posted) | "projected" (not posted yet)
  //   checkpointBlock/Ms   covering checkpoint (actual or projected)
  //   eligibleBlock        its own earliest confirmation block (created + parent's period)
  //   claimBlock/etaMs     earliest it can be confirmed, also waiting for earlier checkpoints
  //   heldByEarlier        true if an earlier checkpoint pushes the time out
  //   overdueMs            how long the validator has been able to confirm (confirming state)
  function statusFor(w, ctx, spent) {
    const { chain, cad } = ctx;
    const toTime = (blk) => (cad.tipTime + (blk - cad.tip) * cad.secPerBlock) * 1000;
    const base = { startMs: w.timestamp * 1000 };
    if (spent) return Object.assign(base, { state: "claimed" });
    const pos = Number(w.position);
    if (chain.confirmed.sendCount > pos) return Object.assign(base, { state: "ready" });
    const incl = chain.pending.find((p) => p.sendCount > pos);
    let checkpointBlock, eligibleBlock, claimBlock, period, basis, index;
    if (incl) {
      basis = "assertion"; checkpointBlock = incl.createdAtBlock; period = incl.parentPeriod;
      eligibleBlock = incl.eligibleBlock; claimBlock = incl.readyBlock; index = chain.pending.indexOf(incl);
    } else {
      // Covering checkpoint not posted yet. Checkpoints come about every `interval` blocks and usually cover
      // Elysium state about `lag` HyperEVM blocks old, so expect inclusion around ethBlockNum + lag.
      basis = "projected"; period = chain.currentPeriod;
      checkpointBlock = Math.max(chain.tail.createdAtBlock + Math.round(chain.interval), w.ethBlockNum + chain.lag, cad.tip);
      eligibleBlock = checkpointBlock + period;
      claimBlock = Math.max(eligibleBlock, chain.tail.readyBlock || 0); index = chain.pending.length;
    }
    const out = Object.assign(base, {
      basis, checkpointBlock, checkpointMs: toTime(checkpointBlock), eligibleBlock, claimBlock, etaMs: toTime(claimBlock),
      periodBlocks: period, periodMs: period * cad.secPerBlock * 1000,
      checkpointDelayMs: Math.max(0, (checkpointBlock - w.ethBlockNum) * cad.secPerBlock * 1000),
      heldByEarlier: claimBlock > eligibleBlock, holdMs: (claimBlock - eligibleBlock) * cad.secPerBlock * 1000,
      checkpointsAhead: index, // pending checkpoints that must be confirmed before this one
    });
    const blocksLeft = claimBlock - cad.tip;
    if (blocksLeft <= 0) return Object.assign(out, { state: "confirming", overdueMs: -blocksLeft * cad.secPerBlock * 1000 });
    return Object.assign(out, { state: "waiting", blocksLeft, progress: Math.min(1, Math.max(0, (cad.tip - w.ethBlockNum) / (claimBlock - w.ethBlockNum))) });
  }

  async function context(onProgress) {
    onProgress && onProgress("Reading HyperEVM…");
    const basics = await hyperBasics();
    const chain = await assertionChain(basics, onProgress);
    // oldest pending checkpoint that is already confirmable = validator backlog
    const overdue = chain.pending.filter((p) => p.readyBlock <= basics.cad.tip);
    return { cad: basics.cad, period: chain.currentPeriod, chain, backlog: { count: overdue.length, sinceMs: overdue.length ? (basics.cad.tip - overdue[0].readyBlock) * basics.cad.secPerBlock * 1000 : 0 } };
  }
  async function withStatus(ws, onProgress) {
    const ctx = await context(onProgress);
    onProgress && onProgress("Checking whether it was already claimed…");
    const spent = await heBatch(ws.map((w) => callP(CFG.outbox, SEL.isSpent + pad32(w.position))));
    ws.forEach((w, i) => Object.assign(w, statusFor(w, ctx, big(spent[i]) !== 0n)));
    return ctx;
  }

  async function lookupTx(hash, opts = {}) {
    const onProgress = opts.onProgress;
    if (!isTxHash(hash)) return { state: "invalid", message: "That doesn't look like a transaction hash (0x + 64 hex characters)." };
    onProgress && onProgress("Finding the transaction on Elysium…");
    const receipt = await el("eth_getTransactionReceipt", [hash]);
    if (!receipt) return { state: "not_found" };
    if (receipt.status === "0x0") return { state: "failed", txHash: hash };
    const ws = await decodeReceipt(receipt);
    if (!ws.length) return { state: "not_withdrawal", txHash: hash };
    const ctx = await withStatus(ws, onProgress);
    return { state: "ok", withdrawals: ws, ctx };
  }

  // List withdrawals for a wallet (native to self, and token withdrawals to it). Elysium allows wide log ranges.
  async function lookupWallet(addr, opts = {}) {
    const onProgress = opts.onProgress;
    if (!isAddress(addr)) return { state: "invalid", message: "That doesn't look like a wallet address (0x + 40 hex characters)." };
    onProgress && onProgress("Scanning this address's withdrawals on Elysium…");
    const q = (from, to) => [
      ["eth_getLogs", [{ address: CFG.arbSys, fromBlock: from, toBlock: to, topics: [TOPIC.L2ToL1Tx, padAddr(addr)] }]],
      ["eth_getLogs", [{ fromBlock: from, toBlock: to, topics: [TOPIC.WithdrawalInitiated, null, padAddr(addr)] }]],
    ];
    let logs;
    try { logs = (await elBatch(q("0x0", "latest"))).flat(); }
    catch (e) { // fall back to chunked ranges
      const tip = num(await el("eth_blockNumber", [])); logs = [];
      for (let f = 0; f <= tip; f += 1000000) logs.push(...(await elBatch(q(hex(f), hex(Math.min(tip, f + 999999))))).flat());
    }
    const hashes = [...new Set(logs.map((l) => l.transactionHash))];
    if (!hashes.length) return { state: "none", address: addr };
    onProgress && onProgress(`Reading ${hashes.length} transaction(s)…`);
    const receipts = await elBatch(hashes.map((h) => ["eth_getTransactionReceipt", [h]]),
      (d, t) => onProgress && onProgress(`Reading transactions… ${d}/${t}`));
    const ws = [];
    for (const r of receipts) if (r && r.status !== "0x0") ws.push(...(await decodeReceipt(r)));
    if (!ws.length) return { state: "none", address: addr };
    const ctx = await withStatus(ws, onProgress);
    ws.sort((a, b) => b.l2BlockNumber - a.l2BlockNumber);
    return { state: "ok", withdrawals: ws, ctx };
  }

  const api = { CFG, lookupTx, lookupWallet, context, formatUnits, isTxHash, isAddress, TrackerError,
    _internal: { compact, walkFrom, decodeReceipt, statusFor, assertionChain, hyperBasics, tokenMeta, stats, nodes: () => nodes, resetCaches: () => { chainCache = null; tokenCache.clear(); }, clearNodes: () => { nodes = {}; } } };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.BridgeTrackerCore = api;
})(typeof window !== "undefined" ? window : globalThis);
