/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Factory registration for VS Code tools: the tools GitHub Copilot calls
 * through VS Code's Language Model Tools API to work on notebooks and
 * Lexical documents.
 *
 * The operations come from three registries: the notebook operations of
 * `@datalayer/jupyter-react/tools` and the Lexical operations of
 * `@datalayer/docs` (both lazy-loaded, as they import browser
 * code), and the VS Code-specific operations of `tools/operations`.
 * `registerVSCodeTools` loads the definitions and the operations, checks
 * that every definition has its operation, then registers each definition
 * with `vscode.lm.registerTool` through its own `VSCodeToolAdapter`.
 *
 * The VS Code-specific operations run in the extension host; the document
 * operations (cells, blocks) run in the webview, reached through
 * `BridgeExecutor`.
 *
 * The same registered tools are what the agents of the Datalayer Chat
 * sidebar call as frontend tools (`runRegisteredTool`, `chat/documentTools`).
 *
 * @module tools/vscode/registration
 */

import type { ToolDefinition, ToolOperation } from "@datalayer/jupyter-react";
import * as vscode from "vscode";

import { getAllToolDefinitionsAsync } from "../definitions";
import { createLexicalOperation } from "../operations/createLexical";
import { createNotebookOperation } from "../operations/createNotebook";
import { executeCodeOperation } from "../operations/executeCode";
import { getActiveDocumentOperation } from "../operations/getActiveDocument";
import { listKernelsOperation } from "../operations/listKernels";
import { selectKernelOperation } from "../operations/selectKernel";
import { type ToolTargetDocument, VSCodeToolAdapter } from "./toolAdapter";

/**
 * Combined operations registry type.
 *
 * Maps operation names to their corresponding ToolOperation implementations.
 */
export interface CombinedOperations {
  /** Lists available Jupyter kernels for notebook execution. */
  listKernels: ToolOperation<unknown, unknown>;
  /** Selects a Jupyter kernel for the active document. */
  selectKernel: ToolOperation<unknown, unknown>;
  /** Gets the currently active document in VS Code. */
  getActiveDocument: ToolOperation<unknown, unknown>;
  /** Creates a new notebook (local or remote). */
  createNotebook: ToolOperation<unknown, unknown>;
  /** Creates a new Lexical document. */
  createLexical: ToolOperation<unknown, unknown>;
  /** Executes code in a notebook or runtime. */
  executeCode: ToolOperation<unknown, unknown>;
  /** Additional operations from notebook and lexical packages. */
  [key: string]: ToolOperation<unknown, unknown>;
}

/**
 * Builds and returns the combined operations registry by lazily loading package operations.
 *
 * @returns Combined operations registry mapping operation names to implementations.
 *
 * @internal
 */
export async function getCombinedOperations(): Promise<CombinedOperations> {
  // IMPORTANT: Lazy-load these packages to avoid triggering browser imports at module load time
  // These packages have browser dependencies (@primer/react, etc.) that can't load in Node.js/extension host
  // Imported inside the async function to defer loading until needed — both
  // are ES modules, read by Node's ESM loader (webpack keeps them external).
  const { notebookToolOperations } =
    await import("@datalayer/jupyter-react/tools");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lexical: Record<string, any> =
    await import("@datalayer/docs/lib/tools/index.js");
  const { lexicalToolOperations } = lexical;

  return {
    // Notebook operations (from datalayer-react)
    ...notebookToolOperations,

    // Lexical operations (from datalayer-lexical)
    ...lexicalToolOperations,

    // Kernel management operations
    listKernels: listKernelsOperation,
    selectKernel: selectKernelOperation,

    // VS Code-specific operations (all use standard ToolOperation pattern)
    getActiveDocument: getActiveDocumentOperation,
    createNotebook: createNotebookOperation,
    createLexical: createLexicalOperation,

    // Unified code execution (overrides package executeCode operations)
    executeCode: executeCodeOperation,
  };
}

/** A tool registered, with the adapter that runs it. */
interface RegisteredTool {
  /** Its definition. */
  definition: ToolDefinition;
  /** What runs it (the one Copilot's calls go through). */
  adapter: VSCodeToolAdapter<unknown>;
}

/** The tools registered, by name: what the Datalayer Chat's agents call too. */
const registered = new Map<string, RegisteredTool>();

/**
 * The definitions of the tools registered, in their order.
 *
 * @returns The definitions; empty before `registerVSCodeTools` ran.
 */
export function registeredToolDefinitions(): ToolDefinition[] {
  return [...registered.values()].map(({ definition }) => definition);
}

/**
 * Runs a registered tool as Copilot's calls run it (`VSCodeToolAdapter.run`):
 * the Datalayer Chat's agents call the same tools, on the same editors.
 *
 * @param name - The tool's name (`datalayer_insertCell`).
 * @param input - Its arguments.
 * @param target - The editor it runs on, as the chat located it: its
 *   operation's messages go to that editor's webview.
 *
 * @returns Its result, formatted as the `datalayer.tools.responseFormat` setting says.
 *
 * @throws Error when no tool of that name is registered.
 */
export async function runRegisteredTool(
  name: string,
  input: unknown,
  target?: ToolTargetDocument,
): Promise<unknown> {
  const tool = registered.get(name);
  if (!tool) {
    throw new Error(`No tool ${name} is registered.`);
  }
  return tool.adapter.run(input, target);
}

/**
 * Validation result indicating whether all tool definitions have matching operations.
 */
export interface ToolValidationResult {
  /** Whether all tool definitions have corresponding operations. */
  valid: boolean;
  /** Array of error messages for missing operations. */
  errors: string[];
}

/**
 * Validates that all tool definitions have corresponding operations.
 *
 * @param definitions - Array of tool definitions to validate.
 * @param operations - Registry of available operations.
 *
 * @returns Validation result with errors if any.
 *
 */
export function validateToolDefinitions(
  definitions: readonly ToolDefinition[],
  operations: Record<string, ToolOperation<unknown, unknown>>,
): ToolValidationResult {
  const errors: string[] = [];

  for (const definition of definitions) {
    if (!operations[definition.operation]) {
      errors.push(
        `Tool '${definition.name}' references operation '${definition.operation}' which does not exist`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Registers all tools in VS Code using the unified architecture
 *
 * This function replaces manual tool registration with automatic
 * registration based on tool definitions and core operations.
 *
 * @param context - VS Code extension context.
 * @param definitions - Optional array of tool definitions (if not provided, will be loaded dynamically).
 * @param operations - Optional registry of core operations (if not provided, will be loaded dynamically).
 *
 * @throws Error if tool validation fails in non-production environments.
 *
 */
export async function registerVSCodeTools(
  context: vscode.ExtensionContext,
  definitions?: readonly ToolDefinition[],
  operations?: Record<string, ToolOperation<unknown, unknown>>,
): Promise<void> {
  // Load definitions and operations if not provided
  const resolvedDefinitions =
    definitions ?? (await getAllToolDefinitionsAsync());
  const resolvedOperations = operations ?? (await getCombinedOperations());

  // Validate all definitions before registration
  const validation = validateToolDefinitions(
    resolvedDefinitions,
    resolvedOperations,
  );
  if (!validation.valid) {
    const errorMessage = [
      "[Datalayer Tools] ❌ Tool validation failed:",
      ...validation.errors.map((err) => `  - ${err}`),
      "",
      "Available operations:",
      ...Object.keys(resolvedOperations).map((op) => `  - ${op}`),
    ].join("\n");

    console.error(errorMessage);

    // In development, fail fast. In production, just warn.
    if (process.env.NODE_ENV !== "production") {
      throw new Error(
        `Tool validation failed: ${validation.errors.length} definition(s) missing operations`,
      );
    }
  }

  for (const definition of resolvedDefinitions) {
    try {
      // Find the operation for this tool
      const operation = resolvedOperations[definition.operation];

      if (!operation) {
        console.warn(
          `[Datalayer Tools] No operation found for tool ${definition.name} (operation: ${definition.operation})`,
        );
        continue;
      }

      // Create adapter and register with VS Code
      const adapter = new VSCodeToolAdapter(definition, operation);

      context.subscriptions.push(
        vscode.lm.registerTool(definition.name, adapter),
      );
      registered.set(definition.name, { definition, adapter });
    } catch (error) {
      console.error(
        `[Datalayer Tools] Failed to register tool ${definition.name}:`,
        error,
      );
    }
  }
}

/**
 * Registers a single tool (for testing or selective registration).
 *
 * @param context - VS Code extension context.
 * @param definition - Tool definition to register.
 * @param operation - Core operation implementation.
 *
 * @returns Disposable for cleanup.
 *
 */
export function registerSingleTool(
  context: vscode.ExtensionContext,
  definition: ToolDefinition,
  operation: ToolOperation<unknown, unknown>,
): vscode.Disposable {
  const adapter = new VSCodeToolAdapter(definition, operation);
  const disposable = vscode.lm.registerTool(definition.name, adapter);
  context.subscriptions.push(disposable);
  registered.set(definition.name, { definition, adapter });
  return disposable;
}
