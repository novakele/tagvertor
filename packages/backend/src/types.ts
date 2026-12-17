import type { SDK } from "caido:plugin";
import type { BackendEventMap } from "shared";

import type { API } from ".";

export type BackendEvents = BackendEventMap;
export type BackendSDK = SDK<API, BackendEventMap>;
