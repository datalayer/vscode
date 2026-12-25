/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor of a `.cells` file: the spreadsheet's own editor
 * (`SpreadsheetEditor`) over the workbook the file's JSON holds. Each
 * change of the workbook is written back as the file's text and sent to
 * the extension, which makes it an edit of the file; the file changed
 * under the page (an undo, a revert, an agent writing it) replaces the
 * workbook's data in place. There is no Save button and no file menu: the
 * file is saved, saved as and opened as any file of VS Code is, and Ctrl+S
 * in the grid asks for that.
 *
 * @module webview/cells/CellsFileEditor
 */

// React stays in scope: the webviews compile JSX with the classic runtime.
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type SpreadsheetEditorHandle,
  parseCellsFile,
  serializeCellsFile,
  SpreadsheetEditor,
} from "@datalayer/cells/editor";
import { Box, CenteredSpinner } from "@datalayer/primer-addons";

import { stemOf } from "../../src/ui/files/fileKinds";
import { EditOutbox } from "../files/editOutbox";
import { NotThisFile } from "../files/NotThisFile";
import { postToHost, useTextFile } from "../files/useTextFile";
import { PrimerVSCodeTheme } from "../theme/PrimerVSCodeTheme";

type Workbook = ReturnType<typeof parseCellsFile>;

/** A `.cells` file's text, read: the workbook, or why the text is not one. */
type ReadWorkbook = { workbook: Workbook } | { reason: string };

/**
 * Reads a `.cells` file's text.
 *
 * @param text - The file's content.
 *
 * @returns The workbook, or the reason it is refused.
 */
function workbookOfText(text: string): ReadWorkbook {
  try {
    return { workbook: parseCellsFile(text) };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : String(error) };
  }
}

/** The spreadsheet editor's page. */
export function CellsFileEditor(): React.JSX.Element {
  const { file, colorMode } = useTextFile();
  const editor = useRef<SpreadsheetEditorHandle>(null);
  const outbox = useMemo(
    () => new EditOutbox((text) => postToHost({ type: "edit", text })),
    [],
  );
  const read = useMemo(
    () => (file ? workbookOfText(file.text) : undefined),
    [file],
  );

  // The workbook the editor was built from: the first one that read. Later
  // loads replace the model's data in place, so the grid keeps its place.
  const [first, setFirst] = useState<Workbook | undefined>();
  useEffect(() => {
    if (!read || !("workbook" in read)) {
      outbox.cancel();
      return;
    }
    const handle = editor.current;
    if (!first || !handle) {
      setFirst(read.workbook);
      outbox.loaded(serializeCellsFile(read.workbook));
      return;
    }
    handle.model().replaceData(read.workbook);
    // The model told its change: it is the file's, not an edit to send back.
    outbox.loaded(serializeCellsFile(handle.model().toJSON()));
    handle.markSaved();
    // `first` is left out of the dependencies: it is set here, once, and
    // must not replay a load.
  }, [read, outbox]);

  // The text the model writes for the workbook it was built from: the file
  // read and written back unchanged is not an edit.
  const mounted = useCallback(
    (handle: SpreadsheetEditorHandle | null) => {
      editor.current = handle;
      if (handle) {
        outbox.loaded(serializeCellsFile(handle.model().toJSON()));
      }
    },
    [outbox],
  );

  // An edit that waits is sent before the page is hidden or closed.
  useEffect(() => {
    const flush = (): void => outbox.flush();
    window.addEventListener("blur", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("blur", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [outbox]);

  let body: React.JSX.Element;
  if (!file || !read) {
    body = <CenteredSpinner message="Reading the spreadsheet…" />;
  } else if ("reason" in read) {
    body = (
      <NotThisFile
        fileName={file.fileName}
        expected="a workbook"
        reasons={[read.reason]}
      />
    );
  } else if (!first) {
    body = <CenteredSpinner message="Reading the spreadsheet…" />;
  } else {
    body = (
      <Box sx={{ height: "100vh" }}>
        <SpreadsheetEditor
          ref={mounted}
          defaultValue={first}
          onChange={(model) =>
            outbox.changed(() => serializeCellsFile(model.toJSON()))
          }
          onSave={() => {
            outbox.flush();
            postToHost({ type: "save" });
          }}
          hideSave
          files={false}
          fileName={stemOf(file.fileName)}
          height="100%"
          onNotice={(notice) => {
            // A save done is VS Code's to say (the tab's mark); a refusal is said.
            if (notice.variant === "error") {
              postToHost({ type: "notice", ...notice });
            }
          }}
        />
      </Box>
    );
  }
  return (
    <PrimerVSCodeTheme colorMode={colorMode} style={{ height: "100%" }}>
      {body}
    </PrimerVSCodeTheme>
  );
}
