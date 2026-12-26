/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The editor of a `.deck` file: the decks engine's own editor (`DeckEditor`)
 * over the deck the file's YAML holds, in a reactor of two plugins — the
 * decks toolbar (`DecksToolbarPlugin`, every button above the deck) and the
 * Datalayer design SVG components (`DecksDesignSvgPlugin`, fetched when the
 * deck's components are read). The decks plugin itself is not mounted: it
 * is the list of a store's decks, and here the file is the store. A plugin
 * listed beside these two contributes buttons and components the same way.
 * The deck is held here: each change is written
 * back as YAML and sent to the extension, which makes it an edit of the
 * file; the file changed under the page (an undo, a revert, an agent
 * writing it) is read again and shown. There is no Save button: the file
 * is saved as any file of VS Code is, and Ctrl+S in the editor asks for
 * that.
 *
 * @module webview/deck/DeckFileEditor
 */

// React stays in scope: the webviews compile JSX with the classic runtime.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DeckEditor,
  DecksHostProvider,
  type DecksTheme,
  type DeckSpec,
  useDeckThemeOverride,
  YAML_SPEC_TEXT,
} from "@datalayer/decks";
import {
  DecksToolbarPlugin,
  useContributedDeckComponents,
  useDeckToolbarItems,
} from "@datalayer/decks/plugin";
import { DecksDesignSvgPlugin } from "@datalayer/decks/plugin/design-svg";
import { buildReactorFromPlugins } from "@datalayer/reactor";
import { useReactor } from "@datalayer/reactor/react";
import { Box, CenteredSpinner } from "@datalayer/primer-addons";

import { EditOutbox } from "../files/editOutbox";
import { NotThisFile } from "../files/NotThisFile";
import { postToHost, useTextFile } from "../files/useTextFile";
import { PrimerVSCodeTheme } from "../theme/PrimerVSCodeTheme";
import { deckOfText, textOfDeck } from "./deckText";

/** The editor's color mode, for the decks' theme hook below. */
const EditorColorMode = createContext<"light" | "dark">("dark");

/**
 * The theme a deck wears here when it asks for none: the editor's own
 * (`vscode`), in the editor's color mode, with what a deck asked for laid
 * over it. Without it the engine reads its theme store, whose default is
 * not the editor's.
 */
export function useEditorDeckTheme(): DecksTheme {
  const colorMode = useContext(EditorColorMode);
  const asked = useDeckThemeOverride();
  return {
    theme: asked.variant ?? "vscode",
    colorMode: asked.colorMode ?? colorMode,
  };
}

const DECKS_HOST = { useTheme: useEditorDeckTheme };

/** The plugins of the deck editor's page. */
export const DECK_EDITOR_PLUGINS = [DecksToolbarPlugin, DecksDesignSvgPlugin];

/** The deck editor's page: its reactor, then the deck. */
export function DeckFileEditor(): React.JSX.Element {
  const reactor = useMemo(
    () => buildReactorFromPlugins(DECK_EDITOR_PLUGINS),
    [],
  );
  useReactor(reactor);
  return <DeckFile />;
}

/** The deck, under the page's reactor. */
function DeckFile(): React.JSX.Element {
  // What the plugins contribute: the toolbar's buttons, and the components a
  // slide may name, folded into the engine's registry while this is mounted.
  const toolbar = useDeckToolbarItems();
  useContributedDeckComponents();
  const { file, colorMode } = useTextFile();
  const outbox = useMemo(
    () => new EditOutbox((text) => postToHost({ type: "edit", text })),
    [],
  );

  // The file as it was last loaded, read; the deck on screen once edited.
  const read = useMemo(
    () => (file ? deckOfText(file.text) : undefined),
    [file],
  );
  const [spec, setSpec] = useState<DeckSpec | undefined>();
  const loaded = useRef<DeckSpec | undefined>(undefined);
  useEffect(() => {
    if (read && "spec" in read) {
      loaded.current = read.spec;
      outbox.loaded(textOfDeck(read.spec));
      setSpec(read.spec);
    } else {
      loaded.current = undefined;
      outbox.cancel();
      setSpec(undefined);
    }
  }, [read, outbox]);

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

  const onChange = useCallback(
    (next: DeckSpec) => {
      setSpec(next);
      outbox.changed(() => textOfDeck(next));
    },
    [outbox],
  );
  const onSave = useCallback(() => {
    outbox.flush();
    postToHost({ type: "save" });
  }, [outbox]);

  let body: React.JSX.Element;
  if (!file || !read) {
    body = <CenteredSpinner message="Reading the deck…" />;
  } else if ("reasons" in read) {
    body = (
      <NotThisFile
        fileName={file.fileName}
        expected="a deck"
        reasons={read.reasons}
      />
    );
  } else if (!spec) {
    body = <CenteredSpinner message="Reading the deck…" />;
  } else {
    body = (
      <Box sx={{ p: 3, minHeight: "100%" }}>
        <EditorColorMode.Provider value={colorMode}>
          <DecksHostProvider host={DECKS_HOST}>
            <DeckEditor
              value={spec}
              savedValue={loaded.current}
              onChange={onChange}
              onSave={onSave}
              hideSave
              // A file's tab is narrow: the slide takes the width (no thumbnails
              // until asked for) and the buttons show their mark alone.
              thumbnailsOpen={false}
              markControls
              editText
              specText={YAML_SPEC_TEXT}
              toolbar={toolbar}
              deckKey={file.fileName}
              onNotice={(notice) => {
                // A save done is VS Code's to say (the tab's mark); a refusal is said.
                if (notice.variant === "error") {
                  postToHost({ type: "notice", ...notice });
                }
              }}
            />
          </DecksHostProvider>
        </EditorColorMode.Provider>
      </Box>
    );
  }
  return (
    <PrimerVSCodeTheme colorMode={colorMode} style={{ minHeight: "100%" }}>
      {body}
    </PrimerVSCodeTheme>
  );
}
