/**
 * Retake Tagvertor's README pictures into docs/images/.
 *
 *   node pictures.mjs               every picture, in order, after prepare.mjs
 *   node pictures.mjs sent convert  only these steps (the earlier ones must have run once)
 *
 * Steps: install demo viewmode menu history setup variables sent convert
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  click,
  mark,
  move,
  openCaido,
  recorder,
  unmark,
} from "caido-pictures";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const out = (name) => path.join(repo, "docs/images", name);
const { context, page: p, go, testid: t } = await openCaido();
const still = async (name) => { await p.waitForTimeout(300); await p.screenshot({ path: out(`${name}.png`) }); };
const rest = async () => { await p.mouse.move(1430, 60); await p.waitForTimeout(200); };
const session = async (name) => { await go("/replay"); await p.getByText(name, { exact: true }).first().click(); await p.waitForTimeout(1500); };
const send = async () => { await p.getByRole("button", { name: "Send", exact: true }).first().click(); await p.waitForTimeout(2500); };
/** The visible element named `text` on the same row as the editor's "Raw" view, to the right of it. */
const besideRaw = async (locator) => {
  const raw = await p.getByText("Raw", { exact: true }).filter({ visible: true }).first().boundingBox();
  for (const item of await locator.filter({ visible: true }).all()) {
    const box = await item.boundingBox();
    if (box && Math.abs(box.y + box.height / 2 - raw.y - raw.height / 2) < 12 && box.x > raw.x) return item;
  }
  throw new Error("Nothing found next to the Raw view");
};
/** Tick the Tagvertor view in the + list of a request pane; `before` runs while it is still unticked. */
const addView = async (plus, before = async () => {}) => {
  await plus.click(); await p.waitForTimeout(600);
  const box = p.getByRole("checkbox").last();
  if (await box.isChecked()) { await box.click({ force: true }); await p.waitForTimeout(200); }
  await before();
  await box.click({ force: true }); await p.waitForTimeout(300); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
};
const tab = async (name) => { await go("/tagvertor"); await t(`tab-${name}`).click(); await p.waitForTimeout(500); };

const steps = {
  /** install.png, installed.png; then the token variable the other pictures use. */
  async install() {
    await go("/plugins");
    const side = p.locator("a,button,div").filter({ hasText: /^Plugins$/ }).first();
    const button = p.getByRole("button", { name: "Install Package" });
    await side.scrollIntoViewIfNeeded();
    await mark(p, side, "1", "right"); await mark(p, button, "2"); await still("install"); await unmark(p);
    const chooser = p.waitForEvent("filechooser");
    await button.click();
    await (await chooser).setFiles(path.join(repo, "dist/plugin_package.zip"));
    await p.waitForTimeout(3000);
    await p.getByText(/^Installed/).first().click(); await p.waitForTimeout(800); await still("installed");
    await tab("variables");
    await t("var-name").fill("token"); await t("var-value").fill("eyJhbGciOi-demo-token");
    await p.getByRole("button", { name: "Save" }).click(); await p.waitForTimeout(700);
  },

  /** demo.gif: select, insert a tag, enable the host, send. */
  async demo() {
    await session("Login");
    const editor = p.locator(".cm-content").first();
    const r = recorder(p, out("demo.gif")); await r.start();
    await r.caption("1. Select the text you want to encode"); await p.waitForTimeout(900);
    const text = editor.locator(".cm-line", { hasText: '"note"' }).getByText('"hello world"');
    const box = await text.boundingBox(); const char = box.width / 13;
    await p.mouse.move(box.x + char, box.y + box.height / 2); await p.waitForTimeout(500);
    await p.mouse.down(); await p.mouse.move(box.x + char * 12, box.y + box.height / 2, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(700);
    await r.caption("2. Click Insert tag"); await click(p, p.getByRole("button", { name: "Insert tag" })); await p.waitForTimeout(700);
    await r.caption("3. First time only: enable this host"); await p.waitForTimeout(900);
    await click(p, p.getByRole("button", { name: "Enable this host" })); await p.waitForTimeout(1200);
    await r.caption("4. Find a tag and press Enter");
    await p.locator('input[placeholder^="Search tags"]').last().click(); await p.keyboard.type("base64", { delay: 110 });
    await p.waitForTimeout(1100); await p.keyboard.press("Enter"); await p.waitForTimeout(900);
    await r.caption("5. Hover the tag to preview its value"); await move(p, editor.locator(".cm-tagvertor").first()); await p.waitForTimeout(1700);
    await r.caption("6. Send: the server gets the converted value");
    await click(p, p.getByRole("button", { name: "Send", exact: true }).first()); await p.waitForTimeout(2200);
    await mark(p, p.locator(".cm-content").last().locator(".cm-line", { hasText: '"body"' })); await p.waitForTimeout(2600);
    // Without Caido's sidebar: fewer pixels per frame keep the GIF sharp in the store.
    await r.stop({ width: 960, crop: { x: 200, y: 52, w: 1240, h: 748 } }); await unmark(p); await r.caption("");
  },

  /** viewmode-1/2/3.png: add the Tagvertor view to Replay. */
  async viewmode() {
    await session("Signed request"); await send();
    const plus = await besideRaw(p.locator("button:has(.fa-plus)"));
    await mark(p, plus, "1", "right"); await still("viewmode-1"); await unmark(p);
    await addView(plus, async () => {
      await mark(p, p.getByText("Tagvertor", { exact: true }).last().locator(".."), "2", "right"); await still("viewmode-2"); await unmark(p);
    });
    const view = await besideRaw(p.getByText("Tagvertor", { exact: true }));
    await view.click(); await p.waitForTimeout(1000); await p.mouse.move(700, 600);
    await mark(p, view.locator(".."), "3", "right"); await still("viewmode-3"); await unmark(p);
    await p.getByText("Pretty", { exact: true }).first().click(); await p.waitForTimeout(400);
  },

  /** menu.png: right-click in a request, Plugins → Tagvertor. */
  async menu() {
    await session("Signed request");
    await p.locator(".cm-content").first().locator(".cm-line", { hasText: "Content-Type" }).click({ button: "right", position: { x: 60, y: 8 } });
    await p.waitForTimeout(400);
    await p.getByText("Plugins", { exact: true }).last().hover(); await p.waitForTimeout(400);
    await p.getByText("Tagvertor", { exact: true }).last().hover(); await p.waitForTimeout(500);
    await still("menu"); await p.keyboard.press("Escape");
  },

  /** history.png: the Tagvertor view of a request in HTTP History. */
  async history() {
    await go("/http-history");
    await p.getByText("/api/profile", { exact: true }).filter({ visible: true }).first().click(); await p.waitForTimeout(1500);
    const find = () => besideRaw(p.getByText("Tagvertor", { exact: true }));
    let view = await find().catch(() => undefined);
    if (!view) { await addView(await besideRaw(p.locator("button:has(.fa-plus)"))); view = await find(); }
    await view.click(); await p.waitForTimeout(1000); await p.mouse.move(700, 250);
    await mark(p, view.locator(".."), "", "right"); await still("history"); await unmark(p);
  },

  /** setup.png, export.png, import.png. */
  async setup() {
    await tab("setup");
    await t("host").fill("*.example.com"); await rest();
    await mark(p, t("tab-setup"), "1"); await mark(p, t("host"), "2"); await mark(p, p.getByRole("button", { name: "Enable host" }), "3", "right");
    await still("setup"); await unmark(p); await t("host").fill("");
    await mark(p, t("export"), "1"); await t("export").click(); await p.waitForTimeout(500);
    await mark(p, t("export-confirm"), "2", "right"); await rest(); await still("export"); await unmark(p);
    await p.getByRole("button", { name: "Cancel" }).first().click(); await p.waitForTimeout(300);
    await t("import-file").setInputFiles(path.join(here, "data/backup.json")); await p.waitForTimeout(800);
    await t("import-confirm").scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    await mark(p, t("import"), "1"); await mark(p, t("import-confirm"), "2", "right"); await rest(); await still("import"); await unmark(p);
    await p.getByRole("button", { name: "Cancel" }).first().click();
  },

  /** setup-scope.png: "Follow a Caido scope" on, hosts read-only from the scope.
   *  Needs the "Shop staging" scope that prepare.mjs seeds. */
  async scope() {
    await tab("setup");
    await t("follow-scope-true").click(); await p.waitForTimeout(1200); await rest();
    await still("setup-scope");
    await t("follow-scope-false").click(); await p.waitForTimeout(400);
  },

  /** variables.png. */
  async variables() {
    await tab("variables"); await rest(); await still("variables");
  },

  /** sent.png, sent-focus.png, screenshot.png. */
  async sent() {
    await session("ASP.NET login"); await send();
    await tab("sent");
    await t("match-true").click(); await t("numbers-true").click();
    await t("columns").fill("120"); await t("columns").press("Enter");
    await t("sent-row").filter({ hasText: "/api/order" }).first().click();
    await t("layout-side").click(); await t("focus-false").click(); await rest(); await still("sent");
    await t("sent-row").filter({ hasText: "login.aspx" }).first().click();
    await t("layout-stacked").click(); await t("focus-true").click(); await rest(); await still("sent-focus");
    await t("screenshot").click(); await p.waitForTimeout(1000);
    await p.evaluate(() => document.activeElement?.blur()); await p.mouse.move(5, 795); await still("screenshot");
    await p.keyboard.press("Escape");
  },

  /** converter.gif. */
  async convert() {
    await tab("convert");
    await t("input").fill("<script>alert(1)</script>"); await p.waitForTimeout(400);
    const r = recorder(p, out("converter.gif")); await r.start();
    await r.caption("Click tags to wrap your text; the output updates live"); await p.waitForTimeout(900);
    const search = p.locator('input[placeholder^="Search tags"]').first();
    await click(p, search); await p.keyboard.type("base64", { delay: 100 }); await p.waitForTimeout(500);
    await click(p, p.locator("[data-tag=base64]").first()); await p.waitForTimeout(1300);
    await t("input").evaluate((e) => e.setSelectionRange(0, 0));
    await click(p, search); await p.keyboard.press("Control+A"); await p.keyboard.type("urlencode", { delay: 100 }); await p.waitForTimeout(400);
    await t("input").evaluate((e) => e.setSelectionRange(0, 0));
    await click(p, p.locator("[data-tag=urlencode_all]").first()); await p.waitForTimeout(1800);
    await r.caption(""); await p.waitForTimeout(300); await r.stop();
  },
};

const wanted = process.argv.slice(2);
for (const name of wanted) if (!(name in steps)) throw new Error(`No step ${name}. Steps: ${Object.keys(steps).join(" ")}`);
try {
  for (const [name, step] of Object.entries(steps)) {
    if (wanted.length && !wanted.includes(name)) continue;
    console.log(`- ${name}`);
    await step();
  }
} finally {
  await context.close();
}
