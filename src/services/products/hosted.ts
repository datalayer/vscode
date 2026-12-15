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
  type ShieldHold,
} from "@datalayer/agent-server/client";

import type { HostedReady } from "../../products/agentReadyHosted";
import type { HostedServer, Part } from "../../products/agentServerHosted";
import { type Hosted, READING, SIGNED_OUT } from "../../products/productNode";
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
/** How many waiting calls one request asks for. */
const APPROVALS_PAGE = 50;
/** How many requests at most one read follows the waiting calls over: a thousand calls. */
const APPROVALS_PAGES = 20;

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

/** What a reading of Datalayer does when the person signed in changes. */
export interface HostedReading {
  /**
   * Forgets what was read, an answer under way included, and says what
   * is known at once to everything that draws the reading.
   *
   * @param value - What is known at once: nobody signed in, or not answered yet.
   */
  reset(value: Hosted<never>): void;
  /**
   * Reads now.
   *
   * @returns What was read.
   */
  read(): Promise<unknown>;
}

/**
 * The sign-in changed: what Datalayer answered for the person before is
 * forgotten at once, an answer still under way included (it is of the
 * person before, and is never shown or held): every reading says signed
 * out, or not answered yet, so the views, the badge, the status bar and
 * Home's figures clear together. Then Datalayer is asked again for the
 * person now signed in, or no longer, and they fill from that answer only.
 *
 * @param auth - The sign-in.
 * @param readings - The readings of Datalayer.
 * @param forget - Forgets what is held beside the readings (the slow parts).
 * @param redraw - Draws the views again, at once.
 */
export function identityChanged(
  auth: HostedAuth,
  readings: readonly HostedReading[],
  forget: () => void,
  redraw: () => void,
): void {
  forget();
  for (const reading of readings) {
    // Said to everything that draws the reading (the views, the badge, the
    // status bar, Home's figures): they clear together, at once, whatever
    // the change (a sign-out, a sign-in, one person in place of another).
    reading.reset(auth.isAuthenticated() ? READING : SIGNED_OUT);
  }
  redraw();
  for (const reading of readings) {
    reading.read().catch(() => undefined);
  }
}

/**
 * The calls waiting on Datalayer, every page of them: the cursors are
 * followed until the last, or until a thousand calls were read, which is
 * then said.
 *
 * @param client - The address and the token.
 *
 * @returns The calls, and whether more wait than were read.
 */
async function waitingCalls(
  client: ServerClientOptions,
): Promise<{ items: ShieldHold[]; more: boolean }> {
  const items: ShieldHold[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < APPROVALS_PAGES; page += 1) {
    const answered = await listApprovals(client, {
      status: "pending",
      limit: APPROVALS_PAGE,
      cursor,
    });
    items.push(...answered.items);
    if (!answered.next_cursor) {
      return { items, more: false };
    }
    cursor = answered.next_cursor;
  }
  return { items, more: true };
}

/** The parts that change slowly: the actions, the traffic and the websites. */
type SlowParts = Pick<
  HostedServer,
  "tools" | "sourcesProblem" | "traffic" | "sites"
>;

/**
 * Reads Agent Server on Datalayer. The calls held are asked at each read;
 * the actions, the traffic and the websites change slowly and are asked
 * again after five minutes, or at once when the read is forced (a refresh,
 * a sign-in).
 */
export class HostedServerReader {
  private slow: { at: number; parts: SlowParts } | undefined;
  /** Counts the times the slow parts were forgotten: an answer asked before is not held. */
  private epoch = 0;

  /**
   * @param auth - The sign-in.
   */
  constructor(private readonly auth: HostedAuth) {}

  /**
   * Forgets the slow parts: the next read asks them again, and a read
   * under way (asked for the person signed in before, maybe) holds nothing.
   */
  forget(): void {
    this.epoch += 1;
    this.slow = undefined;
  }

  /**
   * Agent Server on Datalayer, read now.
   *
   * @returns Each part read, or why it was not; nothing asked while signed out.
   */
  async read(): Promise<Hosted<HostedServer>> {
    if (!this.auth.isAuthenticated()) {
      this.forget();
      return SIGNED_OUT;
    }
    const epoch = this.epoch;
    const client = clientOf(this.auth);
    const waiting = part(() => waitingCalls(client));
    let slow = this.slow;
    if (!slow || Date.now() - slow.at > SLOW_PARTS_MS) {
      // The connected sources' tools are part of the inventory: what they
      // ask about or refuse is what a person comes to check.
      const [inventory, traffic, sites] = await Promise.all([
        part(() => listTools(client)),
        part(() => readServerTraffic(client, TRAFFIC_DAYS)),
        part(async () => (await readSites(client)).sites),
      ]);
      const parts: SlowParts = {
        tools:
          "value" in inventory ? { value: inventory.value.items } : inventory,
        traffic,
        sites,
      };
      if ("value" in inventory && inventory.value.sourcesError) {
        parts.sourcesProblem = inventory.value.sourcesError;
      }
      slow = { at: Date.now(), parts };
      // Held only when nothing was forgotten since it was asked.
      if (epoch === this.epoch) {
        this.slow = slow;
      }
    }
    const read = await waiting;
    const value: HostedServer = {
      approvals: "value" in read ? { value: read.value.items } : read,
      ...slow.parts,
    };
    if ("value" in read && read.value.more) {
      value.approvalsMore = true;
    }
    return { state: "read", value };
  }
}
