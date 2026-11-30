/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Finding `agent` on this machine and starting a local runtime (VS-02).
 *
 * The pure part is agent-runtimes' `portable/localRuntime.ts`, the one
 * Datalayer Desktop imports too: the candidate paths (`datalayer.local.agentPath`,
 * else `PATH`, then `uv tool`'s and `pipx`'s bins), the version floor
 * ({@link AGENT_MIN_VERSION}, the release whose `agent serve local:` is a
 * server on this machine, bare `serve` being a runtime on Datalayer), the
 * serve arguments (`agent serve local: --host 127.0.0.1 --port 0`), the port
 * line, the trimmed environment and the picker's handle. This module binds
 * them to the extension's words ({@link VSCODE_HOST}) and adds the sentence
 * of the setting that turns the local runtime off.
 *
 * Pure: no `vscode`, no child process, no file system. The service
 * (`localRuntimeService.ts`) does the I/O.
 *
 * @module services/localRuntime/detect
 */

import {
  AGENT_MIN_VERSION,
  type AgentDetection,
  agentDetection as portableAgentDetection,
  type AgentFound,
  VSCODE_HOST,
} from "@datalayer/agent-runtimes/lib/portable/localRuntime";

export {
  AGENT_MIN_VERSION,
  AGENT_SERVE_ARGUMENTS,
  type AgentDetection,
  type AgentFound,
  type AgentRefusalReason,
  candidateAgentPaths,
  compareVersions,
  type CredentialSource,
  type DetectHost,
  INSTALL_LINE,
  type LocalRuntimeHandle,
  localRuntimeHandle,
  portOf,
  type RuntimeEnvironment,
  runtimeEnvironment,
  type RuntimeEnvironmentInput,
  TRIMMED_VARIABLES,
  versionOf,
  VSCODE_HOST,
} from "@datalayer/agent-runtimes/lib/portable/localRuntime";

/**
 * Judges what was found, in the extension's words: present, answering and
 * at least the minimum; an older release is refused, never started with
 * the arguments it knew.
 *
 * @param found - The first candidate that exists, with its version output; null when none does.
 * @param minimum - The oldest version accepted.
 *
 * @returns The path and version, or the refusal naming the install line.
 */
export function agentDetection(
  found: AgentFound | null,
  minimum: string = AGENT_MIN_VERSION,
): AgentDetection {
  return portableAgentDetection(found, VSCODE_HOST, minimum);
}

/** The sentence when the setting turns the local runtime off. */
export const DISABLED_SENTENCE =
  "The local runtime is turned off (datalayer.local.enabled): turn it on to start a coding agent in this folder.";
