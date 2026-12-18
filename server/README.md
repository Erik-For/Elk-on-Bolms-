# Multiplayer server

A small WebSocket relay that lets players see each other's elks, with their names floating above them, exchange text chat messages, and use experimental opt-in proximity voice chat without exposing player IP addresses. Each browser still runs its own world: police, wolves, apples and smashed things stay local. The server passes elk positions (10 times a second), filtered chat messages, and binary IMA-ADPCM voice frames strictly to opted-in players within 95 m (audio is never stored).

## Run it locally

```sh
cd server
npm install
npm test        # starts the relay on a free port and checks it with two fake players
npm start       # listens on :8080
```

Then open the game with `?mp=ws://localhost:8080` added to the address.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8080` | Port to listen on |
| `ALLOWED_ORIGINS` | `https://ghosthugger.github.io` | Comma-separated pages allowed to connect. localhost and local files are always allowed. |
| `MAX_PLAYERS` | `64` | Connections beyond this are turned away |

`GET /` answers `{"ok":true,"players":N}` and works as a health check.

## Hosting

`.github/workflows/elk-server-image.yml` builds this folder into `ghcr.io/ghosthugger/elk-server` on every push that touches it. On `main` pushes (and manual `workflow_dispatch`) in the upstream repo, when the `FORSUM_AGENT_KEY` repository secret is set, it also imports the immutable `sha-xxxxxxx` image into `images.forsum.se` and deploys `elk-server` on Forsum Cloud automatically. Forsum Cloud runs that image as an HTTP app on port 8080 and gives it a public `https://` address, which the game reaches as `wss://`. The live server is `wss://elk.gosta.cloud.forsum.se` (`MP_URL` in `src/net.js`); everyone who opens the game joins the same shared island.

## Names

Player names float over the elk for everyone to see, so the server trims them to 16 characters, strips control characters, and replaces names with rude words by "Älg" (constitution rule 8).
