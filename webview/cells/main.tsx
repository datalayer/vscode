/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Entry point of the spreadsheet editor's page (`datalayer.cells-editor`, a
 * `.cells` file's custom editor).
 *
 * @module webview/cells/main
 */

import React from "react";
import { createRoot } from "react-dom/client";

import { CellsFileEditor } from "./CellsFileEditor";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root container not found");
}
createRoot(container).render(<CellsFileEditor />);
