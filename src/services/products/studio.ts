/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio on Datalayer, asked group by group: the person's
 * agents (the Operator's, through Runtimes), their scenes and battles
 * (their Space's items), their stages (their deployments at ai-agents) and
 * the rankings (ai-agents, public). The routes are the ones the Studio's
 * pages on datalayer.ai read; no client package exposes them, so each is
 * one request here, to the addresses of the settings, with the token the
 * sign-in holds. The token is read at each request and is never written
 * anywhere.
 *
 * Everything here reads. Signed out, only the rankings are asked.
 *
 * @module services/products/studio
 */

import { deploymentsUrl } from "../../chat/appChat";
import {
  studioAgentsOf,
  studioAgentsUrl,
  type StudioGroupKey,
  studioItemsOf,
  studioItemsUrl,
  studioRankingsOf,
  studioRankingsUrl,
  type StudioReads,
  studioStagesOf,
} from "../../products/agentStudio";
import { type Hosted, SIGNED_OUT } from "../../products/productNode";
import { getValidatedSettingsGroup } from "../config/settingsValidator";

/** The sign-in, as this module asks it. */
export interface StudioAuth {
  /**
   * Whether a person is signed in.
   *
   * @returns True while signed in.
   */
  isAuthenticated(): boolean;
  /**
   * The token of the person signed in.
   *
   * @returns The token, empty while signed out.
   */
  getToken(): string;
  /**
   * The uid of the person signed in.
   *
   * @returns The uid, empty while signed out.
   */
  userUid(): string;
}

/** A service's answer, as this module reads it (`Response`'s shape). */
export interface StudioAnswer {
  /** Whether the status says the request was answered. */
  ok: boolean;
  status: number;
  /**
   * The answer's body.
   *
   * @returns The body, read as JSON.
   */
  json(): Promise<unknown>;
}

/** The request, as this module sends it (`fetch`'s shape). */
export type StudioFetch = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<StudioAnswer>;

/** What each group is called in a sentence that says it was not read. */
const WHAT: Record<StudioGroupKey, string> = {
  agents: "Your agents",
  scenes: "Your scenes",
  stages: "Your stages",
  battles: "Your battles",
  rankings: "The rankings",
};

/**
 * A JSON answer, or the reason there is none: the service's own sentence
 * when it gave one, else its status. The Spacer answers `200` with
 * `success: false` for most refusals, so the flag is read as well.
 *
 * @param send - The request.
 * @param url - Where it is sent.
 * @param token - The token of the person signed in; none for a public route.
 *
 * @returns The answer's body.
 *
 * @throws Error with the service's sentence when it refused.
 */
async function answer(
  send: StudioFetch,
  url: string,
  token: string | undefined,
): Promise<unknown> {
  const response = await send(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    if (response.ok) {
      // Never read as "nothing there": an answer that is not JSON is a failure.
      throw new Error("the service answered something that is not JSON");
    }
    body = {};
  }
  const said =
    body !== null && typeof body === "object"
      ? (body as { success?: unknown; detail?: unknown; message?: unknown })
      : {};
  if (!response.ok || said.success === false) {
    const detail =
      typeof said.detail === "string"
        ? said.detail
        : typeof said.message === "string"
          ? said.message
          : `the service answered ${response.status}`;
    throw new Error(detail);
  }
  return body;
}

/**
 * One group of the Agent Studio, read now.
 *
 * @param auth - The sign-in.
 * @param key - Which of the five.
 * @param send - The request; `fetch` unless a test gives its own.
 *
 * @returns What Datalayer answered, the sign-in asked for while nobody is
 *   signed in (but for the rankings, which are public), or why it was not read.
 */
export async function readStudioGroup<K extends StudioGroupKey>(
  auth: StudioAuth,
  key: K,
  send: StudioFetch = fetch,
): Promise<Hosted<StudioReads[K]>> {
  if (!auth.isAuthenticated() && key !== "rankings") {
    return SIGNED_OUT;
  }
  const services = getValidatedSettingsGroup("services");
  const token = auth.getToken() || undefined;
  const readers: { [G in StudioGroupKey]: () => Promise<StudioReads[G]> } = {
    agents: async () =>
      studioAgentsOf(
        await answer(send, studioAgentsUrl(services.runtimesUrl), token),
        auth.userUid(),
      ),
    scenes: async () =>
      studioItemsOf(
        await answer(send, studioItemsUrl(services.spacerUrl, "scene"), token),
        "Untitled scene",
      ),
    stages: async () =>
      studioStagesOf(
        await answer(send, deploymentsUrl(services.aiAgentsUrl), token),
      ),
    battles: async () =>
      studioItemsOf(
        await answer(send, studioItemsUrl(services.spacerUrl, "battle"), token),
        "Untitled battle",
      ),
    // Public: asked as the page asks it, with no token.
    rankings: async () =>
      studioRankingsOf(
        await answer(send, studioRankingsUrl(services.aiAgentsUrl), undefined),
      ),
  };
  try {
    const value: StudioReads[K] = await readers[key]();
    return { state: "read", value };
  } catch (error) {
    const said = error instanceof Error ? error.message : String(error);
    return {
      state: "problem",
      problem: `${WHAT[key]} could not be read: ${said}`,
    };
  }
}
