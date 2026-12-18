# README pictures

Retakes every picture and GIF in Tagvertor's README from a real Caido, with made-up data on `shop.test`. Retake them whenever visible text or layout changes.

`lib/` is copied from the `tools/readme-media` folder of the `caido-plugin-design` repo, which explains the tools and the rules for pictures. Improve them there, then copy them here again.

## Once

```bash
cd scripts/pictures
pnpm install --ignore-workspace
pnpm exec playwright install chromium
```

Start a fresh Caido on an empty folder, with guests allowed, never one with client data: `caido-cli --listen 127.0.0.1:8080 --allow-guests --no-open --data-path "$(mktemp -d)"`. A guest can only have one project, so start a fresh one for each full run.

## Every time

From `scripts/pictures`, after `pnpm build` at the root of the repo:

```bash
node server.mjs &          # answers with what it received, on 127.0.0.1:9080
node prepare.mjs           # new project, Replay sessions, History rows; uninstalls Tagvertor
node pictures.mjs          # installs Tagvertor through the UI, then takes every picture
node lib/check.mjs ../../README.md
```

`node pictures.mjs sent convert` retakes only those steps; the earlier steps must have run once in that project. The steps, in order: `install demo viewmode menu history setup variables sent convert`.

Settings: `CAIDO` (default `http://127.0.0.1:8080`), `CAIDO_TOKEN` if guests are not allowed, `SHOP_IP` (where Caido sends `shop.test`, default `127.0.0.1`), `SHOP_PORT` (default 9080), and `HOST` / `PORT` for `server.mjs`. If Caido runs on another machine, start the server with `HOST=0.0.0.0` and set `SHOP_IP` to this machine's address.

Uninstalling Tagvertor removes its hosts and variables in that Caido: another reason to use a test one.

A Caido that is not linked to a Caido account shows a red **Offline** icon at the bottom left of every picture. Use a linked test Caido for pictures you commit; there a guest cannot create projects, so sign in and set `CAIDO_TOKEN`.
