/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The edits of a file's page on their way to the extension. The page
 * writes the file's whole text at each change; the outbox sends it a
 * moment after the changes stop (typing in a field is one edit of the
 * file, one step of VS Code's undo), at once when asked (a save), and never
 * when the text is the one the file holds already — a workbook read and
 * written back unchanged does not mark its file unsaved.
 *
 * Pure: no React, no `vscode`.
 *
 * @module webview/files/editOutbox
 */

/** How long the changes must pause before the text is sent, in ms. */
export const EDIT_DELAY_MS = 300;

/** Sends a file's text, a moment after it stops changing. */
export class EditOutbox {
  private known: string | undefined;
  private waiting: (() => string) | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * @param send - Sends the file's text to the extension.
   * @param delay - How long the changes must pause, in ms.
   */
  constructor(
    private readonly send: (text: string) => void,
    private readonly delay: number = EDIT_DELAY_MS,
  ) {}

  /**
   * The file was loaded: what the editor shows is what the file holds. An
   * edit that was waiting is dropped — the file changed under it.
   *
   * @param text - The file's content, as the editor would write it.
   */
  loaded(text: string): void {
    this.cancel();
    this.known = text;
  }

  /**
   * The editor's content changed.
   *
   * @param write - Writes the file's text from the editor's content; called
   * once the changes pause, so a burst of changes is written once.
   */
  changed(write: () => string): void {
    this.cancel();
    this.waiting = write;
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  /** Sends the edit that waits, now. */
  flush(): void {
    const write = this.waiting;
    this.cancel();
    if (!write) {
      return;
    }
    const text = write();
    if (text !== this.known) {
      this.known = text;
      this.send(text);
    }
  }

  /** Drops the edit that waits. */
  cancel(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
    }
    this.timer = undefined;
    this.waiting = undefined;
  }
}
