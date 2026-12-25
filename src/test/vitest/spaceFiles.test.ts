/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The decks and the spreadsheets of a space: the `datalayer:` path one is
 * opened at and the editor that path opens, and the routes of Spacer that
 * list, create, read, save, rename and delete one, over a stubbed request.
 */

import { describe, expect, it } from "vitest";

import {
  DECK_ITEM_TYPE,
  itemTypeOf,
  renamedSpaceFilePath,
  SPACE_FILE_KINDS,
  SpaceFile,
  spaceFileCopyOf,
  spaceFileKindOf,
  spaceFileNameOf,
  spaceFileOfPath,
  spaceFilePathOf,
  type SpaceFileRequestOptions,
  SpaceFiles,
  SPREADSHEET_ITEM_TYPE,
} from "../../services/documents/spaceFiles";
import { CELLS_FILE, DECK_FILE, fileKindOf } from "../../ui/files/fileKinds";
import { STARTER_WORKBOOK } from "../../ui/files/fileStarters";

const SPACER = "https://spacer.example";
const API = `${SPACER}/api/spacer/v1`;

/** The routes over a request that records what it is sent and answers in turn. */
function stubbed(
  answers: unknown[],
  token: string | null = "token-1",
): { files: SpaceFiles; sent: SpaceFileRequestOptions[] } {
  const sent: SpaceFileRequestOptions[] = [];
  const files = new SpaceFiles(
    { getToken: () => token ?? undefined, getSpacerUrl: () => SPACER },
    async (options) => {
      sent.push(options);
      const answer = answers.shift();
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    },
  );
  return { files, sent };
}

describe("a space file's kind", () => {
  it("is a deck or a spreadsheet, by the item type Spacer names", () => {
    expect(SPACE_FILE_KINDS).toEqual([DECK_FILE, CELLS_FILE]);
    expect(itemTypeOf(DECK_FILE)).toBe(DECK_ITEM_TYPE);
    expect(itemTypeOf(CELLS_FILE)).toBe(SPREADSHEET_ITEM_TYPE);
    expect(spaceFileKindOf("deck")).toBe(DECK_FILE);
    expect(spaceFileKindOf("spreadsheet")).toBe(CELLS_FILE);
  });

  it("is none for a notebook, a document or anything else", () => {
    for (const type of ["notebook", "document", "cell", "", undefined, 3]) {
      expect(spaceFileKindOf(type), String(type)).toBeUndefined();
    }
  });
});

describe("a space file's name and path", () => {
  it("has its kind's extension, added once", () => {
    expect(spaceFileNameOf(DECK_FILE, "Roadmap")).toBe("Roadmap.deck");
    expect(spaceFileNameOf(DECK_FILE, "Roadmap.deck")).toBe("Roadmap.deck");
    expect(spaceFileNameOf(DECK_FILE, "Roadmap.DECK")).toBe("Roadmap.DECK");
    expect(spaceFileNameOf(CELLS_FILE, "Budget 2027")).toBe(
      "Budget 2027.cells",
    );
    expect(spaceFileNameOf(CELLS_FILE, "  ")).toBe("Untitled.cells");
  });

  it("keeps a name's slashes and colons out of the path", () => {
    expect(spaceFileNameOf(DECK_FILE, "Q3/Q4: plan?")).toBe(
      "Q3_Q4- plan_.deck",
    );
  });

  it("is /<space>/<uid>/<name> with the extension its editor opens on", () => {
    const deck = { info: DECK_FILE, uid: "01DECK", name: "Roadmap" };
    const path = spaceFilePathOf(deck, "Team: Growth");
    expect(path).toBe("/Team- Growth/01DECK/Roadmap.deck");
    expect(fileKindOf(path)?.viewType).toBe("datalayer.deck-editor");

    const sheet = { info: CELLS_FILE, uid: "01CELLS", name: "Budget" };
    expect(spaceFilePathOf(sheet)).toBe("/01CELLS/Budget.cells");
    expect(fileKindOf(spaceFilePathOf(sheet))?.viewType).toBe(
      "datalayer.cells-editor",
    );
  });

  it("names its item: the path alone says the kind and the uid", () => {
    for (const info of SPACE_FILE_KINDS) {
      for (const space of ["My Space", undefined]) {
        const path = spaceFilePathOf(
          { info, uid: "01ITEM", name: "A b" },
          space,
        );
        expect(spaceFileOfPath(path), path).toEqual({ info, uid: "01ITEM" });
      }
    }
  });

  it("is not read from a notebook's or a document's path, nor from a deeper one", () => {
    for (const path of [
      "/My Space/01NB/analysis.ipynb",
      "/My Space/01DOC/notes.docs",
      "/Roadmap.deck",
      "/a/b/c/Roadmap.deck",
      "/",
      "",
    ]) {
      expect(spaceFileOfPath(path), path).toBeUndefined();
    }
  });
});

describe("an open space file whose item is renamed", () => {
  it("moves to the same space and uid under the new name", () => {
    expect(
      renamedSpaceFilePath("/Team- Growth/01DECK/Roadmap.deck", "Plan 2027"),
    ).toBe("/Team- Growth/01DECK/Plan 2027.deck");
    expect(renamedSpaceFilePath("/01CELLS/Budget.cells", "Costs: Q1")).toBe(
      "/01CELLS/Costs- Q1.cells",
    );
  });

  it("still names the same item, so the tab reopened saves to it", () => {
    const path = renamedSpaceFilePath("/My Space/01DECK/Roadmap.deck", "Plan");
    expect(spaceFileOfPath(path ?? "")).toEqual({
      info: DECK_FILE,
      uid: "01DECK",
    });
  });

  it("stays where it is when the new name gives the same file name", () => {
    expect(
      renamedSpaceFilePath("/My Space/01DECK/Roadmap.deck", "Roadmap.deck"),
    ).toBe("/My Space/01DECK/Roadmap.deck");
  });

  it("is none for a path that names no space file", () => {
    expect(
      renamedSpaceFilePath("/My Space/analysis.ipynb", "x"),
    ).toBeUndefined();
  });
});

describe("a local file copied to a space", () => {
  it("is a deck or a spreadsheet named as the file, without its extension", () => {
    expect(spaceFileCopyOf("/home/me/talks/Q3 plan.deck")).toEqual({
      info: DECK_FILE,
      name: "Q3 plan",
    });
    expect(spaceFileCopyOf("C:\\work\\Budget.CELLS")).toEqual({
      info: CELLS_FILE,
      name: "Budget",
    });
    expect(spaceFileCopyOf(".deck")?.name).toBe("Untitled");
  });

  it("is neither for a notebook, a document or any other file", () => {
    for (const name of ["a.ipynb", "a.docs", "a.deck.txt", "deck", "a.yaml"]) {
      expect(spaceFileCopyOf(name), name).toBeUndefined();
    }
  });

  it("is created, then saved with the file's content: a deck's YAML", async () => {
    const { files, sent } = stubbed([
      { success: true, deck: { uid: "01DECK", name_t: "Q3 plan" } },
      { success: true },
    ]);
    const file = await files.copy(
      DECK_FILE,
      "01SPACE",
      "Q3 plan",
      "title: Q3\n",
    );
    expect(file.uid).toBe("01DECK");
    expect(sent.map((one) => `${one.method} ${one.url}`)).toEqual([
      `POST ${API}/decks`,
      `PUT ${API}/decks/01DECK/model`,
    ]);
    expect(sent[1]?.body).toBe("title: Q3\n");
  });

  it("is created, then saved with the file's content: a workbook's JSON", async () => {
    const workbook = JSON.stringify({ sheets: [{ name: "Costs" }] });
    const { files, sent } = stubbed([
      { success: true, document: { uid: "01CELLS", name_t: "Budget" } },
      { success: true },
    ]);
    await files.copy(CELLS_FILE, "01SPACE", "Budget", workbook);
    expect(sent.map((one) => `${one.method} ${one.url}`)).toEqual([
      `POST ${API}/lexicals`,
      `PUT ${API}/lexicals/01CELLS/model`,
    ]);
    expect(sent[1]?.body).toEqual({ model: workbook });
  });

  it("asks nothing of Spacer for a spreadsheet that is not JSON", async () => {
    const { files, sent } = stubbed([]);
    await expect(
      files.copy(CELLS_FILE, "01SPACE", "Budget", "not json"),
    ).rejects.toThrow("invalid JSON");
    expect(sent).toEqual([]);
  });

  it("leaves no starter behind when Spacer refuses the content", async () => {
    const { files, sent } = stubbed([
      { success: true, deck: { uid: "01DECK", name_t: "Bad" } },
      { success: false, message: "The specification is not a deck." },
      { success: true },
    ]);
    await expect(
      files.copy(DECK_FILE, "01SPACE", "Bad", "nonsense"),
    ).rejects.toThrow("The specification is not a deck.");
    expect(sent.map((one) => `${one.method} ${one.url}`)).toEqual([
      `POST ${API}/decks`,
      `PUT ${API}/decks/01DECK/model`,
      `DELETE ${API}/spaces/items/01DECK`,
    ]);
  });

  it("says the starter stays when it could not be deleted either", async () => {
    const { files } = stubbed([
      { success: true, deck: { uid: "01DECK", name_t: "Bad" } },
      { success: false, message: "The specification is not a deck." },
      new Error("Spacer is away."),
    ]);
    await expect(
      files.copy(DECK_FILE, "01SPACE", "Bad", "nonsense"),
    ).rejects.toThrow(
      "The specification is not a deck. The empty deck created for it stays in the space: Spacer is away.",
    );
  });
});

describe("the decks and the spreadsheets of a space, on Spacer", () => {
  it("are listed from the space's items, the notebooks and documents left out", async () => {
    const { files, sent } = stubbed([
      {
        success: true,
        items: [
          { uid: "01NB", type_s: "notebook", name_t: "Analysis" },
          {
            uid: "01DECK",
            type_s: "deck",
            name_t: "Roadmap",
            description_t: "Q3",
          },
          { uid: "01DOC", type_s: "document", name_t: "Notes" },
          { uid: "01CELLS", type_s: "spreadsheet", name_t: "Budget" },
          { type_s: "deck", name_t: "No uid" },
        ],
      },
    ]);
    const listed = await files.list("01SPACE");
    expect(sent).toEqual([
      { url: `${API}/spaces/01SPACE/items`, method: "GET", token: "token-1" },
    ]);
    expect(
      listed.map((file) => [
        file.uid,
        file.type,
        file.fileName,
        file.description,
      ]),
    ).toEqual([
      ["01DECK", "deck", "Roadmap.deck", "Q3"],
      ["01CELLS", "spreadsheet", "Budget.cells", ""],
    ]);
    expect(listed.every((file) => file instanceof SpaceFile)).toBe(true);
  });

  it("create a deck from Spacer's starter: no file is sent", async () => {
    const { files, sent } = stubbed([
      { success: true, deck: { uid: "01DECK", name_t: "Roadmap" } },
    ]);
    const deck = await files.create(DECK_FILE, "01SPACE", "Roadmap", "Q3");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`${API}/decks`);
    expect(sent[0]?.method).toBe("POST");
    const form = sent[0]?.body as FormData;
    expect(
      ["spaceId", "name", "description", "deckType", "file"].map((field) =>
        form.get(field),
      ),
    ).toEqual(["01SPACE", "Roadmap", "Q3", "deck", null]);
    expect([deck.uid, deck.info, deck.name]).toEqual([
      "01DECK",
      DECK_FILE,
      "Roadmap",
    ]);
  });

  it("create a spreadsheet with its workbook as the file: one empty sheet", async () => {
    const { files, sent } = stubbed([
      { success: true, document: { uid: "01CELLS", name_t: "Budget" } },
    ]);
    const sheet = await files.create(CELLS_FILE, "01SPACE", "Budget", "");
    expect(sent[0]?.url).toBe(`${API}/lexicals`);
    expect(sent[0]?.method).toBe("POST");
    const form = sent[0]?.body as FormData;
    expect(form.get("spaceId")).toBe("01SPACE");
    expect(form.get("documentType")).toBe("spreadsheet");
    expect(form.get("name")).toBe("Budget");
    expect(form.get("deckType")).toBeNull();
    const file = form.get("file") as File;
    expect(file.name).toBe("Budget.cells.json");
    expect(JSON.parse(await file.text())).toEqual(STARTER_WORKBOOK);
    expect([sheet.uid, sheet.type]).toEqual(["01CELLS", "spreadsheet"]);
  });

  it("refuse a creation Spacer answers without the item", async () => {
    const { files } = stubbed([{ success: true }]);
    await expect(files.create(DECK_FILE, "01SPACE", "A", "")).rejects.toThrow(
      "Datalayer answered no deck.",
    );
  });

  it("read a deck's YAML and a workbook's JSON as Spacer stores them", async () => {
    const yaml = "deck:\n  title: Roadmap\nslides: []\n";
    const json = '{"version":1,"sheets":[{"id":"s","name":"S","rows":{}}]}';
    const { files, sent } = stubbed([
      { success: true, deck: { uid: "01DECK", type_s: "deck", model_s: yaml } },
      {
        success: true,
        document: { uid: "01CELLS", type_s: "spreadsheet", model_s: json },
      },
    ]);
    expect(await files.read(DECK_FILE, "01DECK")).toBe(yaml);
    expect(await files.read(CELLS_FILE, "01CELLS")).toBe(json);
    expect(sent.map((one) => [one.method, one.url])).toEqual([
      ["GET", `${API}/decks/01DECK`],
      ["GET", `${API}/lexicals/01CELLS`],
    ]);
  });

  it("do not read a workbook from a document, nor an item with no content", async () => {
    const { files } = stubbed([
      {
        success: true,
        document: { uid: "01DOC", type_s: "document", model_s: "{}" },
      },
      { success: true, deck: { uid: "01DECK", type_s: "deck", model_s: " " } },
    ]);
    await expect(files.read(CELLS_FILE, "01DOC")).rejects.toThrow(
      "This item is not a spreadsheet.",
    );
    await expect(files.read(DECK_FILE, "01DECK")).rejects.toThrow(
      "Datalayer answered no content for the deck.",
    );
  });

  it("save a deck as YAML, its text sent as it is", async () => {
    const yaml = "deck:\n  title: Roadmap\nslides: []\n";
    const { files, sent } = stubbed([{ success: true }]);
    await files.save(DECK_FILE, "01DECK", yaml);
    expect(sent).toEqual([
      {
        url: `${API}/decks/01DECK/model`,
        method: "PUT",
        token: "token-1",
        body: yaml,
        headers: { "Content-Type": "application/yaml" },
      },
    ]);
  });

  it("save a workbook as the model of its item, its text sent as it is", async () => {
    const json = '{\n  "version": 1,\n  "sheets": []\n}\n';
    const { files, sent } = stubbed([{ success: true }]);
    await files.save(CELLS_FILE, "01CELLS", json);
    expect(sent).toEqual([
      {
        url: `${API}/lexicals/01CELLS/model`,
        method: "PUT",
        token: "token-1",
        body: { model: json },
      },
    ]);
  });

  it("say Spacer's sentence when it refuses, answered 200 or thrown", async () => {
    const { files } = stubbed([
      { success: false, message: "`sheets[0].rows` is an object." },
      new Error("Not authorized to update this deck model."),
      { success: false },
    ]);
    await expect(files.save(CELLS_FILE, "01CELLS", "{}")).rejects.toThrow(
      "`sheets[0].rows` is an object.",
    );
    await expect(files.save(DECK_FILE, "01DECK", "a: 1")).rejects.toThrow(
      "Not authorized to update this deck model.",
    );
    await expect(files.save(DECK_FILE, "01DECK", "a: 1")).rejects.toThrow(
      "The deck was not saved.",
    );
  });

  it("ask nothing of Spacer while nobody is signed in", async () => {
    for (const token of [null, ""]) {
      const { files, sent } = stubbed([], token);
      await expect(files.list("01SPACE")).rejects.toThrow(
        "Sign in to Datalayer",
      );
      expect(sent).toEqual([]);
    }
  });

  it("rename and delete an item as the Spaces tree does a notebook: update, delete", async () => {
    const { files, sent } = stubbed([
      {
        success: true,
        items: [
          { uid: "01DECK", type_s: "deck", name_t: "Roadmap" },
          { uid: "01CELLS", type_s: "spreadsheet", name_t: "Budget" },
        ],
      },
      { success: true },
      { success: true },
      { success: true },
    ]);
    const [deck, sheet] = await files.list("01SPACE");
    expect(await deck?.update("Plan", "Q4")).toBe(deck);
    expect([deck?.name, deck?.description, deck?.fileName]).toEqual([
      "Plan",
      "Q4",
      "Plan.deck",
    ]);
    await sheet?.update("Costs", "");
    await sheet?.delete();
    expect(sent.slice(1)).toEqual([
      {
        url: `${API}/decks/01DECK`,
        method: "PUT",
        token: "token-1",
        body: { name: "Plan", description: "Q4" },
      },
      {
        url: `${API}/lexicals/01CELLS`,
        method: "PUT",
        token: "token-1",
        body: { name: "Costs", description: "" },
      },
      {
        url: `${API}/spaces/items/01CELLS`,
        method: "DELETE",
        token: "token-1",
      },
    ]);
  });

  it("read an item's content through the item, for a download", async () => {
    const { files } = stubbed([
      {
        success: true,
        items: [{ uid: "01DECK", type_s: "deck", name_t: "A" }],
      },
      {
        success: true,
        deck: { uid: "01DECK", type_s: "deck", model_s: "a: 1" },
      },
    ]);
    const [deck] = await files.list("01SPACE");
    expect(await deck?.getContent()).toBe("a: 1");
  });
});
