import { ref } from "vue";

export type Tab = "convert" | "setup" | "variables" | "sent";

export const PAGE = "/tagvertor";
/** Shared by the page and by the commands that open it. */
export const activeTab = ref<Tab>("convert");
export const converterInput = ref("<@base64>Hello from Tagvertor</@base64>");
