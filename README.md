# Keeper Games

Frontend source for the **Keeper Game Hub** and four free browser games built for the $KEEPER community. Everything here is the static site currently served at [keepercat.xyz](https://keepercat.xyz/).

## Play

| Game | Live link | Source |
| --- | --- | --- |
| Keeper Game Hub | [keepercat.xyz/games/](https://keepercat.xyz/games/) | [`games/`](games/) |
| Guard the Bridge | [keepercat.xyz/play](https://keepercat.xyz/play) | [`play/index.html`](play/index.html) |
| Guard the Bridge 2 | [keepercat.xyz/bridge2/](https://keepercat.xyz/bridge2/) | [`bridge2/index.html`](bridge2/index.html) |
| Tower Maze Defense | [keepercat.xyz/sunken/](https://keepercat.xyz/sunken/) | [`sunken/index.html`](sunken/index.html) |
| Gate Runner | [keepercat.xyz/dash/](https://keepercat.xyz/dash/) | [`dash/index.html`](dash/index.html) |

No wallet is needed to play. The games are built for phones first and also run on desktop.

## Architecture

```
 Browser (static frontend on Cloudflare Pages)
   |  Game Hub + 4 games, plain HTML / CSS / JavaScript
   |
   +--> Cloudflare Workers (leaderboard API)
   |      keeper-scores   Guard the Bridge
   |      keeper-gtb2     Guard the Bridge 2
   |      keeper-arcade   Tower Maze Defense + Gate Runner
   |
   +--> Telegram verification
   |      Keeper Gatehouse Bot links a Telegram account to a player,
   |      so weekly leaderboard scores belong to verified players
   |
   +--> Elysium (EVM chain)
          KEEPER Gatehouse Badges ERC-721 contract, optional badge claims from the Game Hub
```

- **Static frontend.** Each game is one self-contained `index.html` with its styles, game logic, and art inlined (images are embedded as data URIs). There is no build step.
- **Leaderboard API.** The games and the hub read and submit scores to Cloudflare Workers. The public Worker base URLs are set in [`config.js`](config.js). The Worker source is not included in this repository.
- **Telegram verification.** Players verify through [Keeper Gatehouse Bot](https://t.me/KeeperGatehouseBot). Weekly contests use Telegram-verified scores.
- **NFT badges.** [`games/nft-claim.js`](games/nft-claim.js) handles optional badge claims on the Game Hub. The contract source is in [keeper-gatehouse-badges](https://github.com/HGSoulBringer/keeper-gatehouse-badges).

## Repository layout

```
index.html          $KEEPER home page
config.js           public site config (token, explorer, and leaderboard URLs)
games/              Game Hub page, styles, badge claim script, game thumbnails
play/               Guard the Bridge
bridge2/            Guard the Bridge 2
sunken/             Tower Maze Defense
dash/               Gate Runner
nft/                badge images and ERC-721 metadata JSON
assets/             shared styles, scripts, logo, and hero art
tracker/            Elysium Bridge Tracker
receipts/           On-Chain Receipts page
stats/              live stats page
roadmap/            GameFi roadmap page
start/              Elysium starter guide
_redirects          Cloudflare Pages redirect rules
```

The home page links to the other public site pages (tracker, receipts, stats, roadmap, start), so they are included to keep the site complete.

## Run locally

Serve the folder over HTTP so absolute paths like `/games/` resolve:

```bash
python3 -m http.server 8080
# then open http://localhost:8080/games/
```

Leaderboards load from the live Workers, so they need an internet connection.

## Notes

- This snapshot matches the live site. Contest text on the Game Hub refers to the most recent contest week shown on the live page.
- Only public frontend code is included. No admin keys, API tokens, or Worker source are in this repository.
