---
name: CamaleomGame architecture
description: How the CamaleomGame Hide & Seek is structured in the Replit monorepo — server, static files, WebSocket, open-server flow.
---

# CamaleomGame — Architecture notes

## Stack
- Express server (`artifacts/api-server`) serves at path `/` (artifact.toml changed from `/api` to `/`)
- Static game files in `artifacts/api-server/public/` (Three.js game, HTML, JS, CSS, audio, images)
- WebSocket attached to the Express HTTP server via `ws` package (`src/game-ws.ts`)
- Build: esbuild bundles TypeScript → `dist/index.mjs`; public/ files are NOT bundled (served as-is)

## WebSocket URL convention
`lobby.js` connects to `wss://${location.host}` (proxy-aware, no hardcoded port 3001)

## Open Server (slot matchmaking)
- 4 global slots: slot-1 (1p bots), slot-2 (2p), slot-3 (3p), slot-4 (4p)
- Solo/bots: server fires `startGame` with `sp` config; no room created; sessionStorage `pendingGameStart`
- Multiplayer: server creates a real `Room`, generates a per-player `rejoinToken`; sends `matchRoomId + rejoinToken` in `startGame`; client stores in sessionStorage `pendingMatchRejoin`; after redirect to `/`, `lobby.js` sends `rejoinMatch { roomId, token }` to bind new socket to the room

## Third-person camera (engine.js)
Orbit around head using spherical math:
- headY = controls.pos.y - 0.18 (slightly below eye level)
- orbitRadius = 3.2
- hDist = cos(pitch) * radius; vDist = -sin(pitch) * radius (positive pitch → camera lowers)
- camera.lookAt(headX, headY, headZ)

**Why:** Previous code was fixed offset behind player; orbit gives proper 3rd-person feel when looking up/down.

## mapa-lobby.html (Open Server map)
- Three.js r128 via CDN (not r160 which is used by the game)
- 4 portal rings at positions -22, -8, +8, +22 on X axis
- Raycasting click → select slot → join/leave panel
- WS message `startGame` with `matchRoomId` → multiplayer rejoin flow; without → solo sessionStorage flow
- Fade to black (0.8s) before redirect to `/`

## Role assignment
Server always sends explicit `myRole` per client in `startGame`/`gameStarted`. Never rely on `msg.roles[myId]` alone in mapa-lobby (myId may not yet be set at message receive time).
