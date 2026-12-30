# Stone Age Racer

A miniature top-down driving sandbox with one stone-and-timber buggy on a fenced dirt loop.

## Run locally

Use Node.js 24 and pnpm.

```sh
pnpm install
pnpm dev
```

Open [the local game](http://127.0.0.1:5173). To check a production build, run `pnpm build` and `pnpm preview`.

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
