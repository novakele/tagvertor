import { Classic } from "@caido/primevue";
import PrimeVue from "primevue/config";
import { createApp } from "vue";

import { registerCommands } from "./commands";
import RequestPreview from "./components/RequestPreview.vue";
import { tagExtension } from "./editor/extension";
import { SDKPlugin } from "./plugins/sdk";
import { loadSetup, refreshFollow, syncFromScope } from "./setup";
import { PAGE } from "./state";
import "./styles/index.css";
import type { FrontendSDK } from "./types";
import App from "./views/App.vue";

export const init = (sdk: FrontendSDK) => {
  const app = createApp(App);
  app.use(PrimeVue, { unstyled: true, pt: Classic });
  app.use(SDKPlugin, sdk);

  const root = document.createElement("div");
  Object.assign(root.style, { height: "100%", width: "100%" });
  root.id = "plugin--tagvertor";
  app.mount(root);

  const refreshSetup = () =>
    loadSetup(sdk)
      .then(() => refreshFollow(sdk))
      .catch((err) => sdk.log.error(`Tagvertor setup check failed: ${err}`));
  refreshSetup();

  // Live-follow: when the selected scope changes (or scopes are edited and
  // reselected), re-sync the followed scope into the Upstream rule.
  sdk.scopes.onCurrentScopeChange(() => {
    void syncFromScope(sdk).catch((err) =>
      sdk.log.error(`Tagvertor scope sync failed: ${err}`),
    );
  });

  // Refresh on every visit: the rule can also be edited in Caido's settings.
  sdk.navigation.addPage(PAGE, { body: root, onEnter: refreshSetup });
  sdk.sidebar.registerItem("Tagvertor", PAGE, { icon: "fas fa-tags" });

  registerCommands(sdk);

  sdk.replay.addRequestEditorExtension(tagExtension(sdk));
  sdk.replay.addRequestViewMode({
    label: "Tagvertor",
    view: { component: RequestPreview, props: { place: "replay" } },
  });
  for (const place of ["intercept", "httpHistory"] as const) {
    sdk[place].addRequestViewMode({
      label: "Tagvertor",
      view: { component: RequestPreview, props: { place } },
      when: (request) => request.raw.includes("<@"),
    });
  }

  // An Automate run can repeat one mistake thousands of times: warn once a minute.
  const lastWarned = new Map<string, number>();
  sdk.backend.onEvent("tagvertor:sent", (record) => {
    const problem =
      record.issues.find((issue) => issue.kind === "error") ?? record.issues[0];
    if (!problem) return;
    const now = Date.now();
    if (now - (lastWarned.get(problem.message) ?? 0) < 60_000) return;
    lastWarned.set(problem.message, now);
    sdk.window.showToast(`Tag sent without converting. ${problem.message}`, {
      variant: "warning",
    });
  });
};
