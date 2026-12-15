/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a product was last read as, shared by everything that shows it: the
 * view's tree, the status bar, the Home page, the notifications and the
 * diagnostics all draw one read, and are told when a new one differs.
 *
 * Agent Ready's reading is the engine's reports in the workspace; Agent
 * Server's is the console of this machine.
 *
 * @module services/products/reading
 */

import * as vscode from "vscode";

/** One product's last read, and the event of a new one. */
export class Reading<T> implements vscode.Disposable {
  private readonly wasRead = new vscode.EventEmitter<T>();
  /** Fires with each read, whether or not it differs from the one before. */
  readonly onDidRead: vscode.Event<T> = this.wasRead.event;

  private readonly changed = new vscode.EventEmitter<T>();
  /** Fires with a read that differs from the one before. */
  readonly onDidChange: vscode.Event<T> = this.changed.event;

  private held: { value: T; said: string } | undefined;
  private reading: Promise<T> | undefined;

  /**
   * @param readNow - Reads the product now.
   */
  constructor(private readonly readNow: () => Promise<T>) {}

  /**
   * What was last read.
   *
   * @returns The last read, or nothing before the first.
   */
  get last(): T | undefined {
    return this.held?.value;
  }

  /**
   * Reads now; a read already under way is the one answered.
   *
   * @returns What was read.
   */
  read(): Promise<T> {
    this.reading ??= this.readNow()
      .then((value) => {
        const said = JSON.stringify(value);
        const differs = said !== this.held?.said;
        this.held = { value, said };
        this.wasRead.fire(value);
        if (differs) {
          this.changed.fire(value);
        }
        return value;
      })
      .finally(() => {
        this.reading = undefined;
      });
    return this.reading;
  }

  /**
   * The last read, or a first one when there is none yet.
   *
   * @returns What the product is known as.
   */
  current(): Promise<T> {
    return this.held ? Promise.resolve(this.held.value) : this.read();
  }

  /** Releases the events. */
  dispose(): void {
    this.wasRead.dispose();
    this.changed.dispose();
  }
}
