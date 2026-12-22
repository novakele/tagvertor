# Tagvertor: guide for AI agents

Caido plugin. Users write `<@base64>hello</@base64>` in a request, and the server receives `aGVsbG8=`. Read `README.md` for what users see. The layout follows the shared design guide in the `caido-plugin-design` repo (`DESIGN.md`); read it before changing the UI and `docs/TAGS.md` for every tag. `ROADMAP.md` lists what is planned: when something ships, move it from there to `CHANGELOG.md`.

## Rules

- **Never copy Hackvertor's Java code.** No licence was found for it. Work from its documented behaviour only.
- **Users are not experts.** Keep the README a step-by-step guide with current screenshots. If you change visible text or layout, retake the images that show it.
- **This repo is public.** No real hosts, tokens, client data or private addresses in code, tests or images. Use `shop.test` and made-up values.
- **Do not push a version tag without the maintainer's approval.** It publishes a release that cannot be changed.

## Commands

Node 22 or later and pnpm 10.20.0 (`mise install` provides both).

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build   # same checks as CI
pnpm build:shared && pnpm docs:tags                      # after changing any tag
```

The build writes `dist/plugin_package.zip`.

## Layout

| Path | Role |
|---|---|
| `packages/shared/src/parser.ts`, `engine.ts` | Find tags, convert them, fix `Content-Length` |
| `packages/shared/src/tags/` | Tag definitions. `index.ts` collects them into `TAGS` |
| `packages/shared/src/api.ts` | Types and events shared by backend and frontend |
| `packages/backend/src/upstream.ts` | Rewrites requests as they leave Caido, keeps the Sent log |
| `packages/backend/src/variables.ts` | Saved variables, in SQLite |
| `packages/frontend/src/setup.ts` | Manages the enabled hosts, and the optional "follow a Caido scope" mode that mirrors a scope into the rule. `scopeToRuleHosts` maps scope patterns to rule hosts (unit-tested) |
| `packages/frontend/src/backup.ts` | Back up and restore: the export file format (`format: "tagvertor"`, `version: 1`), strict reading, and the import preview. The Setup tab warns before **every** export because the file holds variable values in plain text: keep that |
| `packages/frontend/src/commands.ts` | Menus, shortcut, toolbar button |
| `packages/frontend/src/replay.ts` | Reads the request open in Replay, including unsent edits |
| `packages/shared/src/sent.ts`, `packages/frontend/src/focus.ts` | Sent tab: where the tags are in a sent request, and what Focus hides. A marker piece carries the line breaks it hides (`lines`), so `toRows()` numbers lines as in the request. A piece's `kind` (`tag` or `output`) colours it, from the engine's spans |
| `packages/frontend/src/screenshot.ts` | Draws the Sent tab as an image, from the position of the text on screen. `capture(…, { match })`: the widest width when stacked, the tallest height side by side |
| `packages/frontend/src/components/Switch.vue` | The one switch style for every choice, copied from BetterScreenshot |
| `packages/frontend/src/editor/` | Tag highlighting, hover preview, insertion |
| `caido.config.ts` | Plugin ID, version, author, bundling |

The backend and frontend import the **built** `packages/shared/dist`. Run `pnpm build:shared` after changing shared code, or they use the old version.

## How conversion works

- Data is a `Bin`: a string where each character is one byte. Convert text with `utf8Encode` and `utf8Decode`. Never mix the two kinds.
- Inner tags run first. Unknown, malformed or failing tags stay as typed and are reported as issues.
- `Content-Length` is corrected only if it was right before conversion. A deliberately wrong one is kept, because request smuggling tests need it.
- If the headers use `context_body`, `context_request` or `context_param`, the body is converted first, so signatures cover what is really sent.
- `parts` pairs each piece of the input with its output. Use it to relate the two texts: searching the output can match what a tag produced.
- Output is limited to 10 MiB (`MAX_OUTPUT`), and tags that take a count have limits too. Keep both: a request can contain any tag.

### Match Hackvertor

Hackvertor's documentation is wrong in several places (`if_regex`, `substring`, `set_name`, `aes_encrypt`...), so do not trust it for results. `packages/shared/test/hackvertor.json` holds input and output pairs recorded by **running** version 2.2.70, and the tests compare ours with them. To add some, run its jar with Java 21, calling `burp.hv.Hackvertor.convert` from a small class outside this repo. That is fine under the rule above: run it, do not read or copy how it works.

`python.json` does the same with results from Python's standard library, for random text and binary input. Unit tests run in Node, but the plugin runs in QuickJS: before a release, send the cases from both files through a real Caido and compare the bytes received.

We differ on purpose where Hackvertor prints an error or nothing: we keep the tag and report an issue. The README lists the other differences.

### Add a tag

1. Call `add(name, description, run, { args, example, selfClosing })` in the right file under `tags/`. Use Hackvertor's name, argument order and output when it has the same tag.
   - `aliases` gives it more names. They are searchable and listed in `docs/TAGS.md`.
   - `adapt` reorders arguments typed in a second supported form.
2. Use `onText(...)` if the function needs characters instead of bytes.
3. Give a real example: a test runs every example and fails on any issue. Add a test with an independently known result.
4. Regenerate `docs/TAGS.md`.

## Caido behaviour to know

Seen on Caido 0.60.1 with SDK 0.57. Check again after upgrades.

- `sdk.events.onUpstream` only fires for hosts in an Upstream Plugins rule (Settings → Network). `setup.ts` manages that rule. Uninstalling the plugin removes it.
- At startup, Caido loads that rule **before** it starts plugins, so it is not connected after a restart. `reconnect.ts` saves the same rule again to fix it.
- A backend event handler stops running once it returns. Await anything it started, such as `pendingWrites()`.
- Caido can reload an editor at any time, which clears its selection. Read the selection once, as `selectionTarget` does, and check it before changing the text.
- `*.example.com` does not match `example.com`. Caido rejects uppercase hosts, `host:port` and IPv6 in the rule. `scopeToRuleHosts` runs scope patterns through `cleanHost` and drops the ones that can't become a plain host.
- `sdk.scopes` (frontend) has `getScopes()`, `getCurrentScope()` and `onCurrentScopeChange()`. There is **no** event for a scope's contents changing, only for the selection changing — so follow re-syncs on `onCurrentScopeChange` and on each page visit, not on every edit.
- `sdk.storage` is one shared blob for the whole frontend. Every writer must merge (`{ ...sdk.storage.get(), … }`), or it wipes other tabs' keys (Sent tab layout, the followed scope).
- HTTP History and Replay store the request as typed. Only the Sent tab shows the converted one.
- Replay view modes receive the last **sent** request, or nothing before the first send. Use `openReplayRequest` instead.
- In HTTP History and Intercept, view modes receive the selected request, and `when` hides the view for requests without tags. Intercept passes the original request, **without** the user's edits, but the edits are converted when forwarded.
- Caido calls function props passed to dialogs. Pass callbacks through `events` in `showDialog`, with `defineEmits` in the component.
- `sdk.automate.addRequestEditorExtension` had no effect, so tags are not highlighted in Automate.
- Backend code runs in QuickJS, not Node. `crypto.subtle` is missing in the frontend over plain HTTP, so hashing and AES use the bundled noble libraries.
- The page only offers the colours of the scheme in use. `definitionOf` in `screenshot.ts` finds the others in Caido's style sheet. After a Caido upgrade, check both colours of the Screenshot window.
- Copying an image needs a secure page: `localhost`, HTTPS or the desktop app, not plain HTTP.
- Downloads use a `data:` link, not `URL.createObjectURL`: lint (compat) rejects `URL`.
- The Sent log must be cleared on project change. Variables are shared by all projects on purpose, and the interface says so.

## Frontend style

Vue 3, PrimeVue with `@caido/primevue`, Tailwind 4. Lint rejects inline styles, arbitrary Tailwind values and raw colours: use the semantic classes already in the code, such as `bg-surface-raised` and `text-fg-muted`.

## Test in a real Caido

Unit tests cannot catch SDK behaviour, so check interface and request changes in a running Caido:

1. Plugins → **Install Package** → `dist/plugin_package.zip`. If the button is greyed out, uninstall the old version first.
2. Run a small local server that returns what it receives.
3. Send from Replay and compare the server's copy with the Sent tab. Test edited but unsent requests, a host that is not enabled, a project switch, and a **Caido restart**: tags must still be converted and saved variables must still be there.

Tested on Linux and Windows 11, including the Windows desktop app. Not tested so far: macOS, and the desktop app on Linux. Caido 0.60.1 sent HTTP/1.1 even to a server that supports HTTP/2.

## README images

Retake them with `scripts/pictures/` (see its README): `prepare.mjs` fills a fresh test Caido with made-up data, `pictures.mjs` takes every picture or the steps you name, `pnpm check` checks the limits. Only those two files are Tagvertor-specific; the engine comes from the shared `caido-pictures` package (`git.breakme.ca/reparationlanglois/Caido-pictures`), imported by name — fix the engine there, then bump its version in `scripts/pictures/package.json`.

`caido-dev build` embeds README images in the package. It lowers each image's WebP quality until it fits in 100 KiB (a big GIF turns blurry first), and **fails** if a GIF is over 40 million pixels across all its frames or if the final README is over 2 MiB. The recorder drops duplicate frames; keep GIFs about 1000 pixels wide. `demo.gif` is cropped to the right of Caido's sidebar, which keeps it sharp and leaves out the account status icon. External links are removed from the embedded copy, which is expected.

## Versioning

Version is `MAJOR.MINOR.PATCH` (currently `0.X.Y`). A **new feature or capability** bumps the **minor** and resets the patch (`0.1.7 → 0.2.0`); a **fix** for an existing feature bumps the **patch** (`0.2.0 → 0.2.1`).

## Release

Forgejo (`git.breakme.ca/reparationlanglois/tagvertor`) is the source. It mirrors to GitHub (`novakele/tagvertor`), where the Caido store reads releases. **Never commit, merge or tag on GitHub:** the mirror overwrites it.

1. Set the same version in `caido.config.ts` and `package.json`.
2. Add a `## [x.y.z]` section to `CHANGELOG.md`. It becomes the release notes, and the release fails without it.
3. Push `main` to Forgejo and wait for **Validate** to pass on GitHub.
4. With approval, push the tag `x.y.z` to Forgejo, with no `v`: the store needs the tag to equal the version.

GitHub's `release.yml` then builds, signs with the `PRIVATE_KEY` secret, and publishes `plugin_package.zip` and `plugin_package.zip.sig`. Releases are immutable, so fix mistakes with a new version.

The plugin ID `tagvertor` and the signing key must not change. The store checks both.
