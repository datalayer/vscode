/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * VS Code Language Model integration for Lexical inline completions.
 * Bridges Lexical webview with VS Code's LLM API (Copilot and other providers).
 *
 * @module webview/services/completion/lexicalLLMProvider
 *
 * @remarks
 * This provider:
 * - Implements IInlineCompletionProvider for use with LexicalInlineCompletionPlugin
 * - Uses message passing to request completions from VS Code extension host
 * - Supports GitHub Copilot and any other registered VS Code language models
 * - Handles prefix overlap detection to extract only new completion text
 * - Times out requests after 15 seconds to prevent hanging
 *
 */

import { vsCodeAPI } from "../messageHandler";

/**
 * Provider interface for LLM completion services.
 * Matches @datalayer/docs interface.
 */
export interface IInlineCompletionProvider {
  /** Human-readable name of the provider. */
  readonly name: string;
  /** Fetches completion suggestions for the given request and context. */
  fetch(
    request: CompletionRequest,
    context: CompletionContext,
  ): Promise<CompletionList>;
}

/**
 * Completion request sent to provider.
 */
export interface CompletionRequest {
  /** Full cell text */
  text: string;
  /** Cursor position in text */
  offset: number;
  /** Programming language (e.g., 'python') */
  language?: string;
}

/**
 * Context information for completion request.
 */
export interface CompletionContext {
  /** Text before cursor */
  before: string;
  /** Text after cursor */
  after: string;
  /** Whether the cursor is in a code cell (jupyter-cell) */
  inCodeCell?: boolean;
  /** Trigger kind (auto or manual) */
  triggerKind?: "auto" | "manual";
}

/**
 * List of completion suggestions from provider.
 */
export interface CompletionList {
  /** Array of completion items */
  items: CompletionItem[];
}

/**
 * Single completion suggestion.
 */
export interface CompletionItem {
  /** Text to insert if accepted */
  insertText: string;
}

/**
 * VS Code LLM completion provider for Lexical cells.
 * Bridges webview with extension host's Language Model API access.
 *
 * @remarks
 * Communication flow:
 * 1. Lexical plugin calls fetch() with code context
 * 2. Provider sends message to extension host via vsCodeAPI
 * 3. Extension host calls VS Code Language Model API (Copilot)
 * 4. Response sent back via message passing
 * 5. Provider extracts new text (removes prefix overlap)
 * 6. Returns completion to Lexical plugin
 */
export class LexicalVSCodeLLMProvider implements IInlineCompletionProvider {
  /** Provider display name */
  readonly name = "VS Code Copilot (Lexical)";
  /** Provider unique identifier */
  readonly identifier = "@vscode/llm-copilot-lexical";

  constructor() {
    // Provider is ready immediately - no initialization needed
    // eslint-disable-next-line no-console
    console.log("[LexicalVSCodeLLMProvider] Provider initialized");
  }

  /**
   * Fetches code completion from VS Code's Language Model API.
   * Handles prefix overlap detection to return only new text.
   *
   * @param request - Code text and cursor position.
   * @param context - Code before and after cursor.
   *
   * @returns Promise with completion suggestions.
   *
   * @remarks
   * The LLM may return full completion including typed prefix.
   * This method extracts only the new text to insert after cursor.
   */
  async fetch(
    request: CompletionRequest,
    context: CompletionContext,
  ): Promise<CompletionList> {
    // eslint-disable-next-line no-console
    console.log("[LexicalVSCodeLLMProvider] fetch() called", {
      requestTextLength: request.text?.length,
      offset: request.offset,
      language: request.language,
      hasContextBefore: !!context.before,
      hasContextAfter: !!context.after,
      inCodeCell: context.inCodeCell,
      triggerKind: context.triggerKind,
    });

    try {
      // Use the context before/after or extract from request
      const prefix =
        context.before || request.text.substring(0, request.offset);
      const suffix = context.after || request.text.substring(request.offset);
      const language = request.language || "python";

      // Detect content type based on context
      // If we're in a code cell (jupyter-cell node), it's code
      // Otherwise, it's prose (markdown, text)
      const contentType: "code" | "prose" = context.inCodeCell
        ? "code"
        : "prose";

      // Get trigger kind (auto or manual)
      const trigger = context.triggerKind || "auto";

      // eslint-disable-next-line no-console
      console.log("[LexicalVSCodeLLMProvider] Context analysis:", {
        prefixLength: prefix.length,
        suffixLength: suffix.length,
        contentType,
        trigger,
        prefixPreview: prefix.substring(Math.max(0, prefix.length - 50)),
        suffixPreview: suffix.substring(0, 50),
      });

      // Call VS Code Language Model API via message passing
      const completion = await this.getLLMCompletion(
        prefix,
        suffix,
        language,
        contentType,
        trigger,
      );

      if (!completion) {
        // eslint-disable-next-line no-console
        console.log("[LexicalVSCodeLLMProvider] No completion received");
        return { items: [] };
      }

      // eslint-disable-next-line no-console
      console.log("[LexicalVSCodeLLMProvider] Completion received:", {
        completionLength: completion.length,
        completionPreview: completion.substring(0, 100),
      });

      // Extract only the NEW text (remove the prefix that's already typed)
      // The LLM returns the full completion, but we only want the part after the cursor
      let insertText = completion;

      // If completion starts with the prefix, remove the prefix
      if (completion.startsWith(prefix)) {
        insertText = completion.slice(prefix.length);
      } else {
        // Try to find where the completion overlaps with the prefix
        // This handles cases where LLM returns partial prefix + new text
        let overlap = 0;
        for (let i = 1; i <= Math.min(prefix.length, completion.length); i++) {
          if (prefix.endsWith(completion.substring(0, i))) {
            overlap = i;
          }
        }
        if (overlap > 0) {
          insertText = completion.slice(overlap);
        }
      }

      // Remove trailing newlines to prevent extra spacing in ghost text
      // This fixes issue when typing above blank lines
      insertText = insertText.replace(/\n+$/, "");

      return {
        items: [
          {
            insertText,
          },
        ],
      };
    } catch (error) {
      console.error("[LexicalVSCodeLLMProvider] Error in fetch():", error);
      return { items: [] };
    }
  }

  /**
   * Requests completion from extension host via message passing.
   * Implements request/response pattern with timeout protection.
   *
   * @param prefix - Code before cursor.
   * @param suffix - Code after cursor.
   * @param language - Programming language identifier.
   * @param contentType - Content type (code or prose) for prompt selection.
   * @param trigger - Trigger type (auto or manual).
   *
   * @returns Completion text or null if timeout/error.
   *
   * @remarks
   * Uses request ID matching to correlate responses.
   * Times out after 15 seconds to prevent hanging webview.
   */
  private async getLLMCompletion(
    prefix: string,
    suffix: string,
    language: string,
    contentType: "code" | "prose",
    trigger: "auto" | "manual",
  ): Promise<string | null> {
    return new Promise((resolve) => {
      // Generate request ID for matching response
      const requestId = Math.random().toString(36).substring(7);

      // eslint-disable-next-line no-console
      console.log(
        "[LexicalVSCodeLLMProvider] Sending llm-completion-request to extension:",
        {
          requestId,
          contentType,
          trigger,
          prefixLength: prefix.length,
          suffixLength: suffix.length,
        },
      );

      // Listen for response
      const handler = (event: MessageEvent): void => {
        const message = event.data;
        if (
          message.type === "llm-completion-response" &&
          message.requestId === requestId
        ) {
          // eslint-disable-next-line no-console
          console.log(
            "[LexicalVSCodeLLMProvider] Received llm-completion-response:",
            {
              requestId,
              hasCompletion: !!message.completion,
              completionLength: message.completion?.length || 0,
            },
          );
          window.removeEventListener("message", handler);
          resolve(message.completion || null);
        }
      };

      window.addEventListener("message", handler);

      // Send request to extension
      vsCodeAPI.postMessage({
        type: "llm-completion-request",
        requestId,
        prefix,
        suffix,
        language,
        contentType, // NEW: Pass content type for prompt selection
        trigger, // NEW: Pass trigger type for context
      });

      // Timeout after 15 seconds
      setTimeout(() => {
        // eslint-disable-next-line no-console
        console.log("[LexicalVSCodeLLMProvider] Request timed out:", {
          requestId,
        });
        window.removeEventListener("message", handler);
        resolve(null);
      }, 15000);
    });
  }
}
