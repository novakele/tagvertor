import type { FrontendSDK } from "./types";

/** navigator.clipboard is missing when Caido is opened over plain HTTP. */
export async function copyText(sdk: FrontendSDK, text: string) {
  try {
    if (navigator.clipboard === undefined) {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      if (!copied) throw new Error("blocked by the browser");
    } else await navigator.clipboard.writeText(text);
    sdk.window.showToast("Copied", { variant: "success", duration: 1500 });
  } catch (err) {
    sdk.window.showToast(`Could not copy: ${err}`, { variant: "error" });
  }
}
