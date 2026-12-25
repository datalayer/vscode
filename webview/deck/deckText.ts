/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A `.deck` file's text and the deck it holds: read as YAML and validated
 * as a deck, written as *Export* writes it.
 *
 * @module webview/deck/deckText
 */

import {
  type DeckSpec,
  deckSpecToYaml,
  validateDeckText,
  YAML_SPEC_TEXT,
} from "@datalayer/decks";

/** A `.deck` file's text, read. */
export type ReadDeck =
  | {
      /** The deck: one with errors too, which the editor lists and lets fix. */
      spec: DeckSpec;
    }
  | {
      /** Why the text is not a deck at all, one line each. */
      reasons: string[];
    };

/**
 * Reads a `.deck` file's text.
 *
 * @param text - The file's content.
 *
 * @returns The deck, or why the text is not one.
 */
export function deckOfText(text: string): ReadDeck {
  const result = validateDeckText(text, YAML_SPEC_TEXT);
  if (result.spec) {
    return { spec: result.spec };
  }
  return {
    reasons: result.issues.map((issue) =>
      issue.where && issue.where !== "text"
        ? `${issue.where}: ${issue.message}`
        : issue.message,
    ),
  };
}

/**
 * Writes a deck as its `.deck` file's text.
 *
 * @param spec - What the editor holds: the settings, the slides and the deck's own components.
 *
 * @returns Its YAML.
 */
export function textOfDeck(spec: DeckSpec): string {
  return deckSpecToYaml(spec);
}
