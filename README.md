# Stone Age Racer

A top-down racer with stone-and-timber buggies, solo races, and multiplayer rooms for up to 12 racers, including AI drivers.

## Run locally

Use Node.js 24 and pnpm.

```sh
pnpm install
pnpm dev
```

Open [the local game](http://127.0.0.1:5173). To check a production build, run `pnpm build` and `pnpm preview`.

## Install on Android

Open the HTTPS site in Chrome and choose **Add to Home screen → Install** from the Chrome menu.

## Multiplayer

1. Run `pnpm host` and open the URL printed in the terminal. Players on the same network open that same URL.
2. Choose your track, vehicle, and number of opponents, enter a racer name, and select **Host room**. The room has one seat for you plus one per opponent. Select **Copy link** and send the invite to friends so they can open the room directly.
3. Select **Start race** when everyone is ready. The host runs the AI for all empty seats and controls the track's dinosaurs. Your checkpoint bird follows your own race progress.

Players who join during a race wait in the lobby for the next start. A seat vacated during a race becomes an AI driver. If the host leaves mid-race, the remaining players return to the lobby and the next player becomes host.

To serve an existing production build, use `pnpm start`. Set `HOST` and `PORT` to change the listener. A reverse proxy must forward WebSocket upgrades for `/race`.

## Controls

| Input | Action |
| --- | --- |
| W or ↑ | Accelerate |
| S or ↓ | Brake and reverse |
| A / D or ← / → | Steer |
| Space | Drift |
| R | Reset the buggy and clear the dirt tracks |
| F | Toggle tilt-shift depth of field |

Touch controls appear on devices with a coarse pointer. The game uses WebGL 2.

See [documentary.md](documentary.md) for the build log and original prompts.
