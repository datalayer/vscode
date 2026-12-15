/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready and Agent Server on Datalayer, asked for the person signed
 * in: the websites they follow and their audits, the calls held for them,
 * the actions, the traffic and their websites. The requests are those of the
 * products' own clients (`@datalayer/agent-ready/client`,
 * `@datalayer/agent-server/client`), sent to the ai-agents address of the
 * settings with the token the sign-in holds. The token is read at each
 * request and is never written anywhere.
 *
 * Everything here reads, but three things a person asks for by name: an
 * audit of a website, and a held call granted or refused.
 *
 * Signed out, nothing is asked. A refusal is the service's own sentence.
 *
 * @module services/products/hosted
 */

import {
  listAudits,
  listSites,
  type ReadyClientOptions,
  startAudit,
} from "@datalayer/agent-ready/client";
import {
  listApprovals,
  listTools,
  readServerTraffic,
  readSites,
  resolveApproval,
  type ServerClientOptions,
} from "@datalayer/agent-server/client";

import type { HostedReady } from "../../products/agentReadyHosted";
import type { HostedServer, Part } from "../../products/agentServerHosted";
import { type Hosted, SIGNED_OUT } from "../../products/productNode";
import { getValidatedSettingsGroup } from "../config/settingsValidator";

/** The sign-in, as this module asks it. */
export interface HostedAuth {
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
}

/** How long the actions, the traffic and the websites are held before they are asked again. */
const SLOW_PARTS_MS = 5 * 60_000;
/** The days of traffic read. */
const TRAFFIC_DAYS = 7;

/**
 * Why a request was not answered, in a sentence.
 *
 * @param error - What the client threw.
 *
 * @returns The service's sentence, else that Datalayer did not answer.
 */
function sentenceOf(error: unknown): string {
  const said = error instanceof Error ? error.message : String(error);
  return error instanceof Error && /Refused$/.test(error.name)
    ? said
    : `Datalayer did not answer: ${said}`;
}

/**
 * The address and the token both clients ask with.
 *
 * @param auth - The sign-in.
 *
 * @returns The clients' options.
 */
function clientOf(auth: HostedAuth): ReadyClientOptions & ServerClientOptions {
  return {
    baseUrl: getValidatedSettingsGroup("services").aiAgentsUrl,
    getToken: () => auth.getToken() || undefined,
  };
}

/**
 * Agent Ready on Datalayer, read now.
 *
 * @param auth - The sign-in.
 *
 * @returns The person's websites and audits, or why there are none.
 */
export async function readHostedReady(
  auth: HostedAuth,
): Promise<Hosted<HostedReady>> {
  if (!auth.isAuthenticated()) {
    return SIGNED_OUT;
  }
  const client = clientOf(auth);
  try {
    const [sites, audits] = await Promise.all([
      listSites(client),
      listAudits(client),
    ]);
    return { state: "read", value: { sites, audits } };
  } catch (error) {
    return { state: "problem", problem: sentenceOf(error) };
  }
}

/**
 * Starts an audit of a website on Datalayer: asked by a person, by name.
 *
 * @param auth - The sign-in.
 * @param siteUid - The website, as Datalayer lists it.
 *
 * @throws Error with the service's sentence when the audit is refused.
 */
export async function startHostedAudit(
  auth: HostedAuth,
  siteUid: string,
): Promise<void> {
  await startAudit(clientOf(auth), siteUid);
}

/**
 * Settles a call held on Datalayer: asked by a person, by name.
 *
 * @param auth - The sign-in.
 * @param holdId - The held call.
 * @param verb - Whether it is granted or refused.
 *
 * @throws Error with the service's sentence when the person may not settle it.
 */
export async function answerHostedApproval(
  auth: HostedAuth,
  holdId: string,
  verb: "grant" | "refuse",
): Promise<void> {
  await resolveApproval(
    clientOf(auth),
    holdId,
    verb === "grant" ? "allow" : "deny",
    "Settled from VS Code.",
  );
}

/**
 * One part, asked: its value, or the sentence why not.
 *
 * @param ask - The request.
 *
 * @returns What was answered, or the sentence why not.
 */
async function part<T>(ask: () => Promise<T>): Promise<Part<T>> {
  try {
    return { value: await ask() };
  } catch (error) {
    return { problem: sentenceOf(error) };
  }
}

/**
 * Reads Agent Server on Datalayer. The calls held are asked at each read;
 * the actions, the traffic and the websites change slowly and are asked
 * again after five minutes, or at once when the read is forced (a refresh,
 * a sign-in).
 */
export class HostedServerReader {
  private slow:
    { at: number; parts: Omit<HostedServer, "approvals"> } | undefined;

  /**
   * @param auth - The sign-in.
   */
  constructor(private readonly auth: HostedAuth) {}

  /** Forgets the slow parts: the next read asks them again. */
  forget(): void {
    this.slow = undefined;
  }

  /**
   * Agent Server on Datalayer, read now.
   *
   * @returns Each part read, or why it was not; nothing asked while signed out.
   */
  async read(): Promise<Hosted<HostedServer>> {
    if (!this.auth.isAuthenticated()) {
      this.slow = undefined;
      return SIGNED_OUT;
    }
    const client = clientOf(this.auth);
    const approvals = part(async () => {
      const { items } = await listApprovals(client, {
        status: "pending",
        limit: 50,
      });
      return items;
    });
    if (!this.slow || Date.now() - this.slow.at > SLOW_PARTS_MS) {
      const [tools, traffic, sites] = await Promise.all([
        part(async () => (await listTools(client, { sources: false })).items),
        part(() => readServerTraffic(client, TRAFFIC_DAYS)),
        part(async () => (await readSites(client)).sites),
      ]);
      this.slow = { at: Date.now(), parts: { tools, traffic, sites } };
    }
    return {
      state: "read",
      value: { approvals: await approvals, ...this.slow.parts },
    };
  }
}
