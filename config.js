/* ============================================================
 * $KEEPER site config — the ONE file to edit at launch.
 *
 * After launch, paste the real values below and re-upload
 * this file (or the whole site). Leave a value as "" to keep
 * its pre-launch placeholder.
 *
 *   CA               token contract address, e.g. "0x…"
 *   ASCEND_URL       Ascend token page, e.g. "https://…"
 *   CHART_URL        public chart page (opens in a new tab)
 *   CHART_EMBED_URL  iframe embed URL from GeckoTerminal.
 *                    The homepage chart uses this.
 *                    Leave "" until the pair exists — do not
 *                    invent a CA or embed URL.
 *   PRIZE_WALLET     public prize wallet address, e.g. "0x…"
 *                    Shown only when set. Leave "" until Tim
 *                    has created and posted the wallet.
 * ============================================================ */
window.KEEPER_CONFIG = {
  CA: "0xFD986F139F1CAEF1F16Cc8e8dDD898dAcD929a3e",
  ASCEND_URL: "https://app.ascendlaunch.xyz/tokens/0xFD986F139F1CAEF1F16Cc8e8dDD898dAcD929a3e",
  CHART_URL: "https://www.geckoterminal.com/elysium/pools/0x3066089f1087ec7392b1af3f182cc327b4538ed156743843dc4e765c94ff117f",
  CHART_EMBED_URL: "https://www.geckoterminal.com/elysium/pools/0x3066089f1087ec7392b1af3f182cc327b4538ed156743843dc4e765c94ff117f?embed=1&info=0&swaps=0&light_chart=0",
  PRIZE_WALLET: "0x7d425FCdE123Ad1315c8BbEB4B73F6B155B33395"
};

/* Live data (Nov 27 2026): leaderboards, Hall of Fame check and /stats. All read-only.
   ARCADE_LB_URL is the keeper-arcade Worker base (Tower Maze Defense + Gate Runner). */
window.KEEPER_CONFIG.RPC_URL = "https://rpc.elysium.kinetiq.xyz";
window.KEEPER_CONFIG.EXPLORER_URL = "https://elysium.kinetiq.xyz";
window.KEEPER_CONFIG.LOCK_ADDRESS = "0x0bE08570AB9b1445a18611aC776106De0A366cC5";
window.KEEPER_CONFIG.DEV_WALLET = "0x89a334890006D39608ecE5458607F06AF1f7c405";
window.KEEPER_CONFIG.TOKEN_FROM_BLOCK = 6028399;
window.KEEPER_CONFIG.CONTEST_END = "2026-12-20T17:00:00Z";
window.KEEPER_CONFIG.GTB1_LB_URL = "https://keeper-scores.phantomapex.workers.dev/leaderboard";
window.KEEPER_CONFIG.GTB2_LB_URL = "https://keeper-gtb2.phantomapex.workers.dev/leaderboard";
window.KEEPER_CONFIG.ARCADE_LB_URL = "https://keeper-arcade.phantomapex.workers.dev";

/* Week 5 NFT badges (optional, never needed to play). Leave NFT_BADGE_CONTRACT "" until the
   KeeperGatehouseBadges contract is deployed: the Game Hub then shows a preview card only.
   After deploying, paste the contract address (0x…) here and re-upload this file.
   Window uses the same "CST" as the contest (UTC-5): Mon Dec 14 12:00 AM -> Sun Dec 20 12:00 PM. */
window.KEEPER_CONFIG.NFT_BADGE_CONTRACT = "0x68d0c13d8a2a4c16937da7133facf5110551a193";
window.KEEPER_CONFIG.NFT_CLAIM_API = "https://keeper-scores.phantomapex.workers.dev/api/nft-claim-sig";
window.KEEPER_CONFIG.NFT_CLAIM_START = "2026-12-14T05:00:00Z";
window.KEEPER_CONFIG.NFT_CLAIM_END = "2026-12-20T17:00:00Z";
window.KEEPER_CONFIG.NFT_MIN_KEEPER = 1000000;
window.KEEPER_CONFIG.NFT_BOT_LINK = "https://t.me/KeeperGatehouseBot?start=nft";
