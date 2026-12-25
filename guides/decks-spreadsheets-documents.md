# Decks, spreadsheets and documents

Three kinds of Datalayer files open in an editor of their own. Each is a plain file of your folder: `git` follows it, and the `datalayer` command line and the web application read the same file.

| File     | What it is                                        | Its content                                                  |
| -------- | ------------------------------------------------- | ------------------------------------------------------------ |
| `.deck`  | a slide deck                                      | the deck's specification, YAML                               |
| `.cells` | a spreadsheet: sheets, formulas, formats, charts  | the workbook, JSON                                           |
| `.docs`  | a rich-text document, with executable code blocks | JSON: `{"title": …, "content": …}`, the content the document |

## Create one

**Datalayer: New Deck**, **Datalayer: New Spreadsheet** and **Datalayer: New Document**, in the command palette, on the Home page and in the Explorer's menu. The new file opens unsaved, with a starter content: two slides, an empty sheet, a title. Saving it asks where.

## Edit and save

Each file is saved as any file of VS Code: Save, Save As, Revert File, Auto Save. Close the window with unsaved changes and they are there when you open it again.

- **A deck**: the slides with the toolbar above them (thumbnails, notes, play, present, draw, the appearance, deck, template, layout and edit-slide panels, add and remove a slide). Double-click a text on a slide to change it. The _Components_ tab holds the deck's own components, and the _Specification_ tab the deck's YAML. The Datalayer design SVG components can be named by any slide.
- **A spreadsheet**: the grid, the formula bar, the sheets' tabs, formats and charts. Opening an `.xlsx` or a `.csv` file and downloading one are not in this editor yet: use the web application or `datalayer cells`.
- **A document**: the rich-text editor of [Notebooks and documents](notebooks-and-documents.md), with its toolbar, its code blocks and its runtime.

In a deck and a spreadsheet, undo and redo (Ctrl+Z, Ctrl+Shift+Z) are VS Code's: they undo the edits of the file, in order. A document has its own undo, on its toolbar.

## A deck or a spreadsheet of a space

The **Spaces** group of the **Home** view lists the decks and the spreadsheets of each space, beside its notebooks and documents. **New Deck in a Space…** and **New Spreadsheet in a Space…**, on a space's row, in its menu and in the command palette, create one in the space (a starter deck, a workbook of one empty sheet) and open it.

One opens in the same editor as a file of your folder, on its content on Datalayer: nothing is downloaded to your folder. Save (Ctrl+S) saves it to Datalayer, whole, and the tab is marked unsaved until then, as for a file. When Datalayer refuses a save (a deck that is not a deck, a space you may not change), VS Code says its reason and the tab stays unsaved. What somebody else saved meanwhile is read when you open the tab again or run _Revert File_; your save replaces theirs. Save As writes a copy to your folder.

On its row: **Open**, **Download** (a `.deck` or a `.cells` file), **Rename…** and **Delete**. Renaming one that is open saves what its tab holds, then the tab reopens under the new name; when that save is refused, the item is not renamed.

**Copy to a Datalayer Space**, on a `.deck` or a `.cells` file of your folder in the Explorer, copies it to your default space: the deck or the spreadsheet is created there under the file's name, with the file's content. A file Datalayer refuses (a deck that is not a deck, a spreadsheet that is not a workbook) is not copied, and nothing is left in the space.

## A file changed by another program

An agent, `git` or the `datalayer` command line may rewrite a file while it is open. A deck or a spreadsheet shows the file as rewritten, as a text file does. A document with nothing unsaved is read again; with changes that are not saved, you are asked whether to read the file again or keep yours.

## A file that is not what its extension says

A `.deck` file whose text is not a deck, or a `.cells` file that is not a workbook, opens on a notice that says why, with **Open as text**. A `.docs` file that is not a document is refused when it is opened, with the reason. _Reopen Editor With… → Text Editor_ shows any of the three as text, highlighted.

## A deck's agent

**Datalayer: Open the Deck with its Agent**, in the deck editor's title bar, opens the deck on its folder's decks server, with an agent that writes and changes it (see [Decks](../README.md#decks): it needs `decks`, installed once). The server serves the `.deck` files at the root of the folder or one folder down, named in lower-case letters, digits, `.`, `_` or `-`. What the agent writes is the same file: the deck editor follows it.

## Documents were `.dlex` files

Documents were `.dlex` (and, before, `.lexical`) files. Those extensions no longer open in the document editor: rename the file to `.docs`. Its content is unchanged.
