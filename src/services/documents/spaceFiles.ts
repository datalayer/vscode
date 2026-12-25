/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The decks and the spreadsheets of a space, as Spacer keeps them.
 *
 * A deck is an item of type `deck` whose content is its specification, as
 * YAML: it has routes of its own (`/decks`). A spreadsheet is an item of
 * type `spreadsheet` whose content is its workbook, as JSON: it is created,
 * read, renamed and saved through the documents routes (`/lexicals`,
 * `documentType=spreadsheet`). The client's own methods list and read
 * notebooks and documents only, so these routes are called here, with the
 * token and the Spacer address of the signed-in client.
 *
 * A deck or a spreadsheet of a space is opened as a file of the
 * `datalayer:` file system, at `/<space>/<uid>/<name>.deck` (or `.cells`):
 * the path alone says which item it is, so a tab VS Code restores reads it
 * again with nothing kept beside.
 *
 * Pure: no `vscode`, no React.
 *
 * @module services/documents/spaceFiles
 */

import { API_BASE_PATHS } from "@datalayer/core/lib/api/constants";

import {
  CELLS_FILE,
  DECK_FILE,
  type FileKindInfo,
} from "../../ui/files/fileKinds";
import { STARTER_WORKBOOK } from "../../ui/files/fileStarters";

/** What Spacer calls a deck (`type_s`). */
export const DECK_ITEM_TYPE = "deck";

/** What Spacer calls a spreadsheet (`type_s`). */
export const SPREADSHEET_ITEM_TYPE = "spreadsheet";

/** What a deck's specification is sent as: Spacer refuses any other type. */
const DECK_CONTENT_TYPE = "application/yaml";

/** The kinds of files a space holds beside its notebooks and documents. */
export const SPACE_FILE_KINDS: readonly FileKindInfo[] = [
  DECK_FILE,
  CELLS_FILE,
];

/**
 * The item type of a kind of space file.
 *
 * @param info - The kind: a deck or a spreadsheet.
 *
 * @returns What Spacer calls an item of the kind.
 */
export function itemTypeOf(info: FileKindInfo): string {
  return info.kind === "deck" ? DECK_ITEM_TYPE : SPREADSHEET_ITEM_TYPE;
}

/**
 * The kind of space file an item type is.
 *
 * @param itemType - An item's `type_s`.
 *
 * @returns The kind, or undefined for a notebook, a document or any other item.
 */
export function spaceFileKindOf(itemType: unknown): FileKindInfo | undefined {
  return SPACE_FILE_KINDS.find((info) => itemTypeOf(info) === itemType);
}

/**
 * A name as one segment of a `datalayer:` path.
 *
 * @param name - A space's or an item's name.
 *
 * @returns The name without the characters a path or a URI gives a meaning to.
 */
function segmentOf(name: string): string {
  return name
    .replace(/:/g, "-")
    .replace(/[<>"|?*/\\]/g, "_")
    .trim();
}

/**
 * The name a space file is shown and opened under: its name with its kind's
 * extension, which opens it in the kind's editor.
 *
 * @param info - The kind.
 * @param name - The item's name, as Spacer holds it.
 *
 * @returns `Roadmap.deck` for a deck named `Roadmap` or `Roadmap.deck`.
 */
export function spaceFileNameOf(info: FileKindInfo, name: string): string {
  const shown = segmentOf(name) || "Untitled";
  return shown.toLowerCase().endsWith(info.extension)
    ? shown
    : `${shown}${info.extension}`;
}

/**
 * The path a space file is opened at in the `datalayer:` file system.
 *
 * @param file - The item.
 * @param file.info - Its kind.
 * @param file.uid - Its uid.
 * @param file.name - Its name.
 * @param spaceName - The name of its space, shown as the file's folder.
 *
 * @returns `/<space>/<uid>/<name>.deck`: the uid keeps two items of one name apart.
 */
export function spaceFilePathOf(
  file: { info: FileKindInfo; uid: string; name: string },
  spaceName?: string,
): string {
  const space = spaceName ? segmentOf(spaceName) : "";
  return [
    "",
    ...(space ? [space] : []),
    file.uid,
    spaceFileNameOf(file.info, file.name),
  ].join("/");
}

/**
 * The space file a `datalayer:` path names.
 *
 * @param path - The path of a `datalayer:` URI.
 *
 * @returns The item's kind and uid, or undefined when the path is not one
 * `spaceFilePathOf` writes (a notebook's or a document's, for instance).
 */
export function spaceFileOfPath(
  path: string,
): { info: FileKindInfo; uid: string } | undefined {
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length < 2 || parts.length > 3) {
    return undefined;
  }
  const name = parts[parts.length - 1] ?? "";
  const uid = parts[parts.length - 2] ?? "";
  const info = SPACE_FILE_KINDS.find((one) =>
    name.toLowerCase().endsWith(one.extension),
  );
  return info ? { info, uid } : undefined;
}

/**
 * The path an open space file moves to when its item is renamed: the same
 * space and uid, under the new name. The path carries the name (it is the
 * tab's title), so a tab open on the old path is reopened on this one.
 *
 * @param path - The path the item is open at.
 * @param name - The item's new name.
 *
 * @returns The new path, or undefined when the path names no space file.
 */
export function renamedSpaceFilePath(
  path: string,
  name: string,
): string | undefined {
  const file = spaceFileOfPath(path);
  if (!file) {
    return undefined;
  }
  const parts = path.split("/");
  parts[parts.length - 1] = spaceFileNameOf(file.info, name);
  return parts.join("/");
}

/**
 * What a local file is copied to a space as, by its name.
 *
 * @param fileName - The local file's name or path.
 *
 * @returns The kind (a deck or a spreadsheet) and the item's name, the file's
 * name without its extension; undefined for any other file.
 */
export function spaceFileCopyOf(
  fileName: string,
): { info: FileKindInfo; name: string } | undefined {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const info = SPACE_FILE_KINDS.find((one) =>
    base.toLowerCase().endsWith(one.extension),
  );
  if (!info) {
    return undefined;
  }
  return { info, name: base.slice(0, -info.extension.length) || "Untitled" };
}

/** A request to Spacer, as `requestDatalayerAPI` of `@datalayer/core` takes it. */
export interface SpaceFileRequestOptions {
  /** The route's address. */
  url: string;
  /** The HTTP method. */
  method: string;
  /** The caller's token. */
  token: string;
  /** The body: a form, text sent as it is, or a value sent as JSON. */
  body?: unknown;
  /** Headers of the request's own. */
  headers?: Record<string, string>;
}

/** What sends a request to Spacer and answers the body it replied, parsed. */
export type SpaceFileRequest = (
  options: SpaceFileRequestOptions,
) => Promise<unknown>;

/** The signed-in client, for what these routes need of it. */
export interface SpaceFileAccess {
  /** The caller's token, when somebody is signed in. */
  getToken(): string | undefined;
  /** Spacer's address. */
  getSpacerUrl(): string;
}

/** A row of Spacer's answers: an item's fields, as Solr names them. */
type RawItem = Record<string, unknown>;

/**
 * An answer of Spacer, read as an object.
 *
 * @param answer - What a route replied.
 *
 * @returns The answer, empty when the route replied no object.
 */
function answerOf(answer: unknown): RawItem {
  return answer && typeof answer === "object" ? (answer as RawItem) : {};
}

/**
 * A deck or a spreadsheet of a space: what the Spaces tree shows, renames
 * and deletes as it does a notebook or a document.
 */
export class SpaceFile {
  /**
   * @param files - The routes the item is read and changed through.
   * @param info - Its kind.
   * @param uid - Its uid.
   * @param name - Its name, as Spacer holds it.
   * @param description - Its description.
   */
  constructor(
    private readonly files: SpaceFiles,
    readonly info: FileKindInfo,
    readonly uid: string,
    public name: string,
    public description: string,
  ) {}

  /** What Spacer calls the item: `deck` or `spreadsheet`. */
  get type(): string {
    return itemTypeOf(this.info);
  }

  /** The name the item is shown and opened under, with its extension. */
  get fileName(): string {
    return spaceFileNameOf(this.info, this.name);
  }

  /**
   * Reads the item's content.
   *
   * @returns The deck's YAML or the workbook's JSON.
   */
  getContent(): Promise<string> {
    return this.files.read(this.info, this.uid);
  }

  /**
   * Renames the item.
   *
   * @param name - Its new name.
   * @param description - Its description, new or kept.
   *
   * @returns The item, renamed.
   */
  async update(name: string, description: string): Promise<this> {
    await this.files.rename(this.info, this.uid, name, description);
    this.name = name;
    this.description = description;
    return this;
  }

  /**
   * Deletes the item from its space.
   *
   * @returns Nothing, once Spacer has deleted it.
   */
  delete(): Promise<void> {
    return this.files.delete(this.uid);
  }
}

/** The routes of Spacer that list, create, read, save, rename and delete a space's decks and spreadsheets. */
export class SpaceFiles {
  /**
   * @param access - The signed-in client: its token and Spacer's address.
   * @param request - What sends a request to Spacer.
   */
  constructor(
    private readonly access: SpaceFileAccess,
    private readonly request: SpaceFileRequest,
  ) {}

  /**
   * Sends a request to Spacer as the signed-in person.
   *
   * @param route - The route, under Spacer's API.
   * @param method - The HTTP method.
   * @param failure - What did not happen, said when Spacer answers `success: false` with no reason.
   * @param body - The request's body.
   * @param headers - Headers of the request's own.
   *
   * @returns Spacer's answer.
   *
   * @throws When nobody is signed in, or with Spacer's sentence when it refuses.
   */
  private async ask(
    route: string,
    method: string,
    failure: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<RawItem> {
    const token = this.access.getToken();
    if (!token) {
      throw new Error(
        "Sign in to Datalayer to work on a space's decks and spreadsheets.",
      );
    }
    const answer = answerOf(
      await this.request({
        url: `${this.access.getSpacerUrl()}${API_BASE_PATHS.SPACER}${route}`,
        method,
        token,
        ...(body === undefined ? {} : { body }),
        ...(headers ? { headers } : {}),
      }),
    );
    // Some refusals are answered 200 with `success: false` and the reason.
    if (answer.success !== true) {
      throw new Error(
        typeof answer.message === "string" && answer.message
          ? answer.message
          : failure,
      );
    }
    return answer;
  }

  /**
   * An item of an answer, as a space file.
   *
   * @param info - The kind the item is.
   * @param raw - The item's fields.
   *
   * @returns The deck or the spreadsheet the fields describe, bound to these routes.
   *
   * @throws When the answer names no item: there is nothing to open or save.
   */
  private fileOf(info: FileKindInfo, raw: RawItem): SpaceFile {
    if (typeof raw.uid !== "string" || !raw.uid) {
      throw new Error(`Datalayer answered no ${info.noun}.`);
    }
    return new SpaceFile(
      this,
      info,
      raw.uid,
      typeof raw.name_t === "string" ? raw.name_t : "",
      typeof raw.description_t === "string" ? raw.description_t : "",
    );
  }

  /**
   * Lists the decks and the spreadsheets of a space.
   *
   * @param spaceId - The space's uid.
   *
   * @returns Its decks and spreadsheets, in the order Spacer lists its items.
   */
  async list(spaceId: string): Promise<SpaceFile[]> {
    const answer = await this.ask(
      `/spaces/${encodeURIComponent(spaceId)}/items`,
      "GET",
      "The items of the space were not listed.",
    );
    const files: SpaceFile[] = [];
    for (const raw of Array.isArray(answer.items) ? answer.items : []) {
      const item = answerOf(raw);
      const info = spaceFileKindOf(item.type_s);
      if (info && item.uid) {
        files.push(this.fileOf(info, item));
      }
    }
    return files;
  }

  /**
   * Creates a deck or a spreadsheet in a space: a deck from Spacer's
   * starter, a spreadsheet from a workbook of one empty sheet (Spacer
   * creates a spreadsheet from its workbook only).
   *
   * @param info - The kind to create.
   * @param spaceId - The uid of the space that takes it.
   * @param name - Its name.
   * @param description - Its description.
   *
   * @returns The item created.
   */
  async create(
    info: FileKindInfo,
    spaceId: string,
    name: string,
    description: string,
  ): Promise<SpaceFile> {
    const form = new FormData();
    form.append("spaceId", spaceId);
    form.append("name", name);
    form.append("description", description);
    if (info.kind === "deck") {
      form.append("deckType", DECK_ITEM_TYPE);
      const answer = await this.ask(
        "/decks",
        "POST",
        "The deck was not created.",
        form,
      );
      return this.fileOf(info, answerOf(answer.deck));
    }
    form.append("documentType", SPREADSHEET_ITEM_TYPE);
    form.append(
      "file",
      new Blob([JSON.stringify(STARTER_WORKBOOK)], {
        type: "application/json",
      }),
      `${name}.cells.json`,
    );
    const answer = await this.ask(
      "/lexicals",
      "POST",
      "The spreadsheet was not created.",
      form,
    );
    return this.fileOf(info, answerOf(answer.document));
  }

  /**
   * Reads the content of a deck or a spreadsheet.
   *
   * @param info - The item's kind.
   * @param uid - The item's uid.
   *
   * @returns The deck's YAML or the workbook's JSON, as Spacer stores it.
   *
   * @throws When the item is not of the kind, or Spacer answers no content.
   */
  async read(info: FileKindInfo, uid: string): Promise<string> {
    const id = encodeURIComponent(uid);
    const item =
      info.kind === "deck"
        ? answerOf(
            (await this.ask(`/decks/${id}`, "GET", "The deck was not read."))
              .deck,
          )
        : answerOf(
            (
              await this.ask(
                `/lexicals/${id}`,
                "GET",
                "The spreadsheet was not read.",
              )
            ).document,
          );
    // The documents route answers any document: a workbook is read from a
    // spreadsheet only, never from a document the editor would then overwrite.
    if (item.type_s !== itemTypeOf(info)) {
      throw new Error(`This item is not a ${info.noun}.`);
    }
    if (typeof item.model_s !== "string" || !item.model_s.trim()) {
      throw new Error(`Datalayer answered no content for the ${info.noun}.`);
    }
    return item.model_s;
  }

  /**
   * Saves the content of a deck or a spreadsheet, whole.
   *
   * @param info - The item's kind.
   * @param uid - The item's uid.
   * @param text - The deck's YAML or the workbook's JSON.
   *
   * @throws With Spacer's sentence when it refuses the content.
   */
  async save(info: FileKindInfo, uid: string, text: string): Promise<void> {
    const id = encodeURIComponent(uid);
    if (info.kind === "deck") {
      await this.ask(
        `/decks/${id}/model`,
        "PUT",
        "The deck was not saved.",
        text,
        { "Content-Type": DECK_CONTENT_TYPE },
      );
      return;
    }
    await this.ask(
      `/lexicals/${id}/model`,
      "PUT",
      "The spreadsheet was not saved.",
      { model: text },
    );
  }

  /**
   * Copies a deck or a spreadsheet into a space: the item is created (from
   * the kind's starter, the only way Spacer creates one), then saved with
   * the content. An item whose content Spacer refuses is deleted again, so
   * a failed copy leaves no starter behind.
   *
   * @param info - The kind.
   * @param spaceId - The uid of the space that takes it.
   * @param name - Its name.
   * @param text - The deck's YAML or the workbook's JSON.
   *
   * @returns The item created, holding the content.
   *
   * @throws With Spacer's sentence when it refuses the item or its content.
   */
  async copy(
    info: FileKindInfo,
    spaceId: string,
    name: string,
    text: string,
  ): Promise<SpaceFile> {
    if (info.kind === "cells") {
      try {
        JSON.parse(text);
      } catch {
        throw new Error("The spreadsheet is not a workbook (invalid JSON).");
      }
    }
    const file = await this.create(info, spaceId, name, "");
    try {
      await this.save(info, file.uid, text);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      try {
        await this.delete(file.uid);
      } catch (cleanup) {
        throw new Error(
          `${reason} The empty ${info.noun} created for it stays in the space: ${cleanup instanceof Error ? cleanup.message : String(cleanup)}`,
        );
      }
      throw error;
    }
    return file;
  }

  /**
   * Renames a deck or a spreadsheet.
   *
   * @param info - The item's kind.
   * @param uid - The item's uid.
   * @param name - Its new name.
   * @param description - Its description, new or kept.
   */
  async rename(
    info: FileKindInfo,
    uid: string,
    name: string,
    description: string,
  ): Promise<void> {
    const id = encodeURIComponent(uid);
    await this.ask(
      info.kind === "deck" ? `/decks/${id}` : `/lexicals/${id}`,
      "PUT",
      `The ${info.noun} was not renamed.`,
      { name, description },
    );
  }

  /**
   * Deletes an item from its space.
   *
   * @param uid - The item's uid.
   */
  async delete(uid: string): Promise<void> {
    await this.ask(
      `/spaces/items/${encodeURIComponent(uid)}`,
      "DELETE",
      "The item was not deleted.",
    );
  }
}
