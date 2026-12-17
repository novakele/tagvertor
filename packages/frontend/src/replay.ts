import type { FrontendSDK } from "./types";

export type OpenRequest = {
  host: string;
  port: number;
  isTls: boolean;
  raw: string;
};

/** The request open in Replay, including edits that were not sent yet. */
export async function openReplayRequest(
  sdk: FrontendSDK,
): Promise<OpenRequest | undefined> {
  const session = sdk.replay.getCurrentSession();
  if (!session) return undefined;
  const { replaySession } = await sdk.graphql.activeReplayEntryBySession({
    sessionId: session.id,
  });
  const entry = replaySession?.activeEntry;
  if (entry?.__typename !== "ReplayEntryHttp") return undefined;
  const { host, port, isTLS } = entry.draft?.connection ?? entry.connection;
  return {
    host,
    port,
    isTls: isTLS,
    raw: entry.draft?.raw ?? entry.raw,
  };
}
