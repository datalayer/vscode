/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A file's page, talking to the extension
 * (`src/ui/files/fileEditorProtocol`): the file's text as it is loaded and
 * loaded again, VS Code's color mode, and what the page may ask.
 *
 * @module webview/files/useTextFile
 */

import { useEffect, useMemo, useState } from "react";

import type {
  FileEditorHostMessage,
  FileEditorPageMessage,
} from "../../src/ui/files/fileEditorProtocol";

declare function acquireVsCodeApi(): {
  postMessage: (message: unknown) => void;
};

let api: ReturnType<typeof acquireVsCodeApi> | undefined;

/**
 * Posts a message to the extension.
 *
 * @param message - What the page asks or tells: ready, an edit, a save, open as text, a notice.
 */
export function postToHost(message: FileEditorPageMessage): void {
  api ??= acquireVsCodeApi();
  api.postMessage(message);
}

/** The file, as the extension last sent it. */
export type LoadedFile = Extract<FileEditorHostMessage, { type: "load" }>;

/**
 * VS Code's color mode, read from the body's classes.
 *
 * @returns `dark` for a dark or a high-contrast theme.
 */
function initialColorMode(): "light" | "dark" {
  const classes = document.body.classList;
  return classes.contains("vscode-dark") ||
    classes.contains("vscode-high-contrast")
    ? "dark"
    : "light";
}

/** What a file's page holds of its file. */
export interface TextFile {
  /** The file, once the extension sent it. */
  readonly file: LoadedFile | undefined;
  /** VS Code's color mode. */
  readonly colorMode: "light" | "dark";
}

/**
 * The page's file: asked for at mount, then followed.
 *
 * @returns The file and the color mode.
 */
export function useTextFile(): TextFile {
  const [file, setFile] = useState<LoadedFile | undefined>();
  const [colorMode, setColorMode] = useState(initialColorMode);
  useEffect(() => {
    const onMessage = (event: MessageEvent<FileEditorHostMessage>): void => {
      const message = event.data;
      if (message?.type === "load") {
        setFile(message);
      } else if (message?.type === "theme-changed") {
        setColorMode(message.theme);
      }
    };
    window.addEventListener("message", onMessage);
    postToHost({ type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return useMemo(() => ({ file, colorMode }), [file, colorMode]);
}
