# Captain Cipher's Cannon Quest

A browser-based 3D pirate sailing game built with Three.js and TypeScript. Players sail the open sea collecting crew members and treasure chests while optionally battling enemy ships through math and English spelling challenges.

## Gameplay

- **Sail** an upgradeable ship across a procedurally decorated ocean with islands, rocks, and enemy vessels.
- **Recruit crew** — every 3 crew members upgrades your ship's appearance (Skiff → Sloop → Brig → Flagship).
- **Collect treasure chests** scattered near islands.
- **Fight mode** (optional) — enemy ships challenge you to best-of-three duels mixing spelling attacks and math defenses.
- **Age bands** — three difficulty tiers (ages 2-4, 5-6, 7-9) adjust the math and spelling content.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## Controls

| Action | Keyboard | Touch |
|--------|----------|-------|
| Steer left | A / ← | Port button |
| Steer right | D / → | Starboard button |
| Sail forward | W / ↑ | Sail button |
| Reverse | S / ↓ | Reverse button |

## Custom Assets

The game uses procedural fallback geometry by default. You can drop your own `.glb` models into `public/models/` — see [`public/models/README.md`](public/models/README.md) for the expected filenames and workflow.

Captain face images can be placed in `public/captains/` for local use (gitignored by default).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build locally |

## Tech Stack

- [Vite](https://vitejs.dev/) — dev server and bundler
- [TypeScript](https://www.typescriptlang.org/) — type-safe source
- [Three.js](https://threejs.org/) — 3D rendering

## License

[MIT](LICENSE)
