# Stone Age Racer

Stone Age Racer is a top-down browser racer with stone-and-timber buggies, solo play, AI drivers, and multiplayer rooms for up to 12 racers. It uses JavaScript ES modules, Three.js 0.183.2 with WebGL 2, HTML/CSS, and Vite 7.3.1. Use Node.js 24 and pnpm. Multiplayer uses Node's built-in HTTP server and `ws` 8.23.4.

Use the browser and Node.js workflow for this repo. Skip Godot discovery, engine checks, editor launches, and Godot-specific skills for project work. `package.json` and `pnpm-lock.yaml` are the source of truth for dependencies and scripts. Recheck the stack only if those files change or a task requires it.

## Code map

- `index.html`, `src/main.js`, `src/style.css` — browser entry point, game loop and orchestration, and UI styles.
- `src/driving.js`, `src/buggy.js`, `src/vehicle-types.js` — player and AI driving, collisions, and vehicle models and tuning.
- `src/track-selection.js`, `src/track.js`, `src/stoneback-layout.js`, `src/checkpoints.js` — track selection, geometry, Stoneback Run layout, and lap tracking.
- `src/race-network.js`, `src/race-protocol.js`, `server/rooms.js` — browser networking, shared protocol, and multiplayer rooms. Vite dev and preview attach the same room server at `/race`. The room host simulates AI drivers and the walking dinosaur.
- `server/index.js` serves the production build from `dist/`. `public/` holds static assets, including the Android install manifest and icons.

## Run and verify

- `pnpm install` installs dependencies when needed.
- `pnpm dev` serves the game at `http://127.0.0.1:5173` by default, with multiplayer available.
- `pnpm build` checks the production bundle. `pnpm preview` serves that bundle locally.
- `node --test` runs the Node test suite, including `test/ai-driving.test.js`.
- `pnpm start` serves an existing build on `127.0.0.1:8080` by default. `pnpm host` builds and serves it on the LAN. `HOST` and `PORT` override the production listener. Reverse proxies must forward WebSocket upgrades for `/race`.

Use an actual WebGL 2 browser for visual and gameplay checks when the change calls for them. Exercise two browser clients for multiplayer behavior changes. See `README.md` for controls and player setup.
