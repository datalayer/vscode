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
  /** Counts the resets: a read asked before one is not held. */
  private generation = 0;
  /** Whether a read asked since the last reset was answered. */
  private answered = false;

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
    if (this.reading) {
      return this.reading;
    }
    const generation = this.generation;
    const reading: Promise<T> = this.readNow()
      .then((value) => {
        if (generation !== this.generation) {
          // Asked before a reset: an answer of what was, never held or
          // shown. Who asked is answered by a read made since: the one
          // already answered, else the one under way, else a new one;
          // never by what the reset said meanwhile.
          return this.answered && this.held ? this.held.value : this.read();
        }
        this.hold(value);
        this.answered = true;
        return value;
      })
      .finally(() => {
        if (this.reading === reading) {
          this.reading = undefined;
        }
      });
    this.reading = reading;
    return reading;
  }

  /**
   * Forgets what was read, at once. A read under way is let go: its answer
   * is of what was (the person signed in before), and is never held.
   *
   * @param value - What is known at once, when something is; else the next read says.
   */
  reset(value?: T): void {
    this.generation += 1;
    this.answered = false;
    this.reading = undefined;
    if (value === undefined) {
      this.held = undefined;
      return;
    }
    this.hold(value);
  }

  /**
   * Holds a value as the last read, and says so.
   *
   * @param value - What was read.
   */
  private hold(value: T): void {
    const said = JSON.stringify(value);
    const differs = said !== this.held?.said;
    this.held = { value, said };
    this.wasRead.fire(value);
    if (differs) {
      this.changed.fire(value);
    }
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
