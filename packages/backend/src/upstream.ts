import type { RequestSpecRaw } from "caido:utils";
import { RequestSpec } from "caido:utils";
import {
  binToBytes,
  bytesToBin,
  convertRequest,
  type SentRecord,
  sentTexts,
} from "shared";

import type { BackendSDK } from "./types";
import { liveStore, pendingWrites } from "./variables";

const MAX_RECORDS = 100;
/** Characters kept in all records together. The oldest are dropped first. */
const MAX_TOTAL = 10_000_000;
const records: SentRecord[] = [];
let nextId = 1;

export const listSent = (): SentRecord[] => records;
export const clearSent = () => void records.splice(0);

const sizeOf = (record: SentRecord) =>
  record.before.length + record.after.length;

function remember(record: SentRecord) {
  records.unshift(record);
  records.splice(MAX_RECORDS);
  let total = records.reduce((sum, r) => sum + sizeOf(r), 0);
  while (total > MAX_TOTAL && records.length > 1)
    total -= sizeOf(records.pop() as SentRecord);
}

function hasMarker(bytes: Uint8Array): boolean {
  for (let i = bytes.indexOf(0x3c); i !== -1; i = bytes.indexOf(0x3c, i + 1)) {
    if (bytes[i + 1] === 0x40) return true;
  }
  return false;
}

/** Called by Caido for every request to a host enabled on the Setup tab. */
export async function onUpstream(
  sdk: BackendSDK,
  request: RequestSpecRaw,
): Promise<RequestSpec | undefined> {
  const bytes = request.getRaw();
  if (!hasMarker(bytes)) return undefined;

  const raw = bytesToBin(bytes);
  const result = convertRequest(
    raw,
    { host: request.getHost(), port: request.getPort(), tls: request.getTls() },
    { variables: liveStore(sdk) },
  );
  if (result.converted === 0 && result.issues.length === 0) return undefined;
  await pendingWrites();

  const record: SentRecord = {
    id: nextId++,
    time: Date.now(),
    host: request.getHost(),
    ...sentTexts(result.parts),
    converted: result.converted,
    issues: result.issues,
  };
  remember(record);
  sdk.api.send("tagvertor:sent", record);

  if (result.converted === 0) return undefined;
  request.setRaw(binToBytes(result.output));
  return RequestSpec.parse(request);
}
