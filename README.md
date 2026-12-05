# Basketbam GM

Original online multiplayer basketball general-manager game (working title).
Fictional players and clubs; AI clubs fill every empty slot and are taken over by new managers.

Packages:

- `packages/engine` – the game engine, pure TypeScript, no UI and no database.
- `packages/game` – one shared world with many managers (`GameWorld`) and the per-club view
  (`ClubSession`) that turns engine state into DTOs. Used by both the browser and the server.
- `packages/server` – the online game server (Node): sign-in check, JSON API, scheduled game days,
  Postgres/Supabase storage.
- `packages/web` – the mobile-first browser client (React + Vite), LT and EN.

## Online server (`packages/server`)

```bash
# terminal 1: server with test sign-in ("dev:<name>" tokens), world in memory
npm run server:dev
# terminal 2: client talking to it (log in with any name)
VITE_API_URL=http://localhost:8787 VITE_AUTH_DEV=1 npm run dev
# play a game day now instead of waiting for the schedule
curl -X POST -H "X-Admin-Token: $ADMIN_TOKEN" http://localhost:8787/api/admin/play-day
```

- One shared world in memory. Every call goes through one queue; every change is written to a
  journal (`world_actions`) before the answer, and the whole world is saved (gzipped JSON,
  ~0.4 MB for 112 clubs) after each game day and every 5 minutes. On start: latest snapshot +
  journal replay.
- Game days run at fixed local times for everyone (`GAME_TIMES=12:00,20:00`,
  `GAME_TZ=Europe/Vilnius`); a day missed while the server was down is played on start.
  People can't play days themselves online.
- Sign-in: Supabase Auth. The server checks the access token (`SUPABASE_URL` → the project's JWKS,
  or the legacy `SUPABASE_JWT_SECRET`). `AUTH_DEV=1` is for local testing only.
- A newcomer picks a free AI club in the lowest tier, names it (names are unique) and inherits it.
  "Leave club" or 14 days without activity (`INACTIVE_DAYS`) gives the club back to the AI.
- Offers between two people are not possible yet (only AI clubs and free agents); when two people
  bid for the same player the earlier offer is answered first.
- Database: `supabase/migrations/*.sql` (RLS on, no policies: only the server's database connection
  can read or write). Set `DATABASE_URL`; all settings are listed at the top of `src/main.ts`.
- API: `POST /api/call {method, args}` with `Authorization: Bearer <token>`; method names are the
  same as the browser's `GameService`, so the screens work unchanged. `GET /api/info` is public.

Free hosting (live at https://basketbam-gm.vercel.app):

- Vercel Hobby, project `basketbam-gm`, linked to this repo. `npm run build:vercel`
  (`scripts/vercel-build.mjs`) writes `.vercel/output`: the web client plus one Node function
  (`packages/server/src/vercel.ts`). Each request runs in a transaction with a Postgres advisory
  lock; a warm instance keeps the world in memory and catches up from the journal.
- Database: Supabase project `qpgqjocxwlnozfjkyfpl` (eu-central-1). The function logs in as the
  `basketbam_server` role through the shared pooler (cluster found automatically).
- Game days: Supabase `pg_cron` job `basketbam-game-day` pings `POST /api/admin/tick` at
  09/10/17/18 UTC; the server plays a day only when one is due (12:00 and 20:00 Vilnius).
- Sign-in: name + password accounts on the game server (`accounts.ts`, `VITE_AUTH=accounts`), no
  email needed. Supabase Auth tokens are still accepted for later.

Client build for online mode: `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`
(publishable key). Without `VITE_API_URL` the client stays the offline single-player game.

## Browser client (`packages/web`)

```bash
npm install
npm run dev        # http://localhost:5173, open it on a phone in the same network with --host
npm run build      # static files in packages/web/dist (any static host, e.g. GitHub Pages)
```

Offline mode (no `VITE_API_URL`): the whole world (3 tiers, 112 clubs) runs in a Web Worker in the
browser and is saved in IndexedDB. The person starts each game day with a button. Online mode:
sign-in screen, then the same screens talk to the server (`src/game/online.ts`).

- `src/game/service.ts` is the local game: a `GameWorld` with one manager. The UI only talks to it
  through `src/game/client.ts` (or `online.ts`), with plain DTOs from `@basketbam/game`.
- Screens: start (pick a club in the lowest division, name and colour), Overview (next game,
  decisions, table, last results, finances), Roster (starting five, bench, academy, reorder,
  tactics), player card, Market (all players or free agents, filters, offer sheet with fee, wage,
  years and wage-budget bar), League tables for every division, More (language, sim, reset).
- Transfers by a person: offers go to the club and player and are answered on the next game day;
  AI clubs make offers for the person's players (far more when listed for sale); contract
  extensions; academy promotions. Engine side: `packages/engine/src/market/human.ts`.
- Strings: `src/i18n.ts` (Lithuanian and English, money as "2,84 mln. €" / "€2.84M").
- Layout: phone first (bottom tab bar, cards, bottom sheets, 44 px touch targets). From 900 px the
  tab bar becomes a dark side rail and cards flow in two columns.

## What the engine does

| Area | Where | Notes |
| --- | --- | --- |
| Player model | `src/types.ts`, `src/ratings.ts` | 18 attributes (physical, shooting, playmaking, defence, rebounding), height + wingspan, 6 hidden traits, position-weighted OVR, hidden potential, info badges |
| Generator | `src/generator.ts`, `src/names.ts` | Fictional names and invented cities, 14-man rosters, academies, free-agent pool, reproducible from a seed |
| Match simulation | `src/match/simulate.ts` | Possession by possession: turnovers, shot choice, assists, blocks, fouls and free throws, rebounds, fatigue and substitutions, overtime, box score and optional play-by-play events |
| Season | `src/season/*` | Round-robin schedule, standings, best-of-3 playoffs (top division), weekly development, injuries, finances per game day |
| Off-season | `src/season/offseason.ts` | Contract extensions and expiry, development and ageing, retirements, academy intake, foreign imports (no draft), transfer window, trades, free agency |
| Market | `src/market/*` | Automatic market value (level, upside, age, form, contract, comparable sales), listings with bids, personal terms, minimum price between human clubs |
| AI clubs | `src/ai/*` | Rule-based (no LLM): strategy (contend / balanced / rebuild), rotation and tactics, selling and bidding, trades, free agency, academy promotions and investment. AI never reads hidden potential; it uses a scouting estimate with error, like people do |
| Finances | `src/finance.ts` | Tickets, food, merchandise, TV, sponsors with bonus goals, fans and mood, wage budget rule (wages at most 70 % of last season's revenue) |
| Division pyramid | `src/world.ts` | Top league, A lyga (2 groups), B divizionas (4 groups)..., 16 clubs per group, bottom 2 drop, group winners go up, new tiers can be added, playoffs only in the top league, one shared transfer market and free-agent pool for all divisions |
| Takeover | `src/league.ts` | A person takes over an AI club (new name, colours) and inherits everything |

All balance numbers live in `src/constants.ts` and the `LeagueConfig` / `WorldConfig` objects, so formats can change without code changes.

## Commands

```bash
npm install
npm test                 # unit tests (vitest)
npm run typecheck
npm run sim -- --seasons 20 --leagues 3 --json reports/balance.json   # balance check over many seasons
npm run sim:world -w @basketbam/engine -- --seasons 5 --tiers 3          # division pyramid
```

## Balance notes

`npm run sim` prints league averages per season and fails if they drift out of range. Current state over 3 leagues x 20 seasons:
about 78 points per team, 48 % FG, 37 % 3P, home teams win 56 %, median OVR stable around 50-52 after the first seasons.
AI parity levers: revenue spread between big and small cities is limited, fan growth is capped at 1.6x the city's natural size,
each team has a random "form of the day", and an AI club that is clearly ahead of its division stops buying upgrades.
A dominant club can still win 8-10 titles in 20 seasons in an AI-only league.

## Live matches

A match is a plain JSON object that is played one possession at a time, so the
server can run games in real time while managers watch:

```ts
const m = createLiveMatch(home, away, seed, { home: 0 });
const { events, elapsed } = stepMatch(m);                  // one possession + play-by-play
queueCommand(m, 0, { type: 'sub', outId, inId });           // waits for a dead ball
queueCommand(m, 0, { type: 'tactics', tactics });           // pace, focus, defence
queueCommand(m, 0, { type: 'timeout' });                    // 5 per game, rests players
queueCommand(m, 0, { type: 'control', control: 'ai' });     // hand the bench back to the AI coach
const result = finishMatch(m);
```

- Orders take effect at the next stoppage (made basket, foul, free throws, ball out of bounds,
  end of a period, or a timeout). A timeout can also be called by the team with the ball.
- A side starts under the AI coach. A manual substitution switches it to manual control; then the
  AI only replaces players who foul out. `control: 'ai'` gives the bench back (e.g. manager went offline).
- A game has about 140-170 possessions. A 25-minute live broadcast is about one step every 9-10 seconds.
- `simulateMatch()` uses the same code for AI-only games, with identical results to the old one-shot sim.

## Staff, training and chemistry (hooks)

`src/staff.ts` holds the data model and formulas; everything is optional, so a club with no staff or
training settings gets neutral values and the same results as before.

- Staff roles: head coach, offence/defence/shooting/big-men assistants, fitness coach, medic, academy head,
  youth coach, scout. Skill 1-100, hidden potential, reputation, salary, contract. Young staff improve
  (`developStaff`); retired players can become staff (`staffFromRetiredPlayer`).
- Training: load (light/normal/hard), focus per team or player (physical, shooting, playmaking, defence,
  rebounding), facility level 1-10.
- `progressionMods`: head coach / academy head + the matching assistant / youth coach + load + facilities
  speed up growth (not the ceiling); fitness coach slows physical decline; a focus shifts points to one group.
- `injuryMods`: hard load raises injury chance, fitness coach lowers it, medics shorten injuries.
- Chemistry 0-100 (`team.chemistry`): moves with roster stability and the head coach; worth about ±2 %
  shooting in a match at the extremes.

## Design rules

- Original design. Ideas from the genre are fine; code, formulas, names, data and art from other games are not copied.
- Everything is deterministic from a seed and the whole league state is plain JSON, so the server can save and resume it.
- AI clubs follow exactly the rules human clubs follow.
