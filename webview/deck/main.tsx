/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Entry point of the deck editor's page (`datalayer.deck-editor`, a `.deck`
 * file's custom editor).
 *
 * @module webview/deck/main
 */

import React from "react";
import { createRoot } from "react-dom/client";

import { DeckFileEditor } from "./DeckFileEditor";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root container not found");
}
createRoot(container).render(<DeckFileEditor />);
