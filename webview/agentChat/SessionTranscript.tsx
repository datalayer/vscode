/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A session's conversation, read-only (a team run's seat, a session on
 * Datalayer on no runtime of the picker): what the person asked, what the
 * agent answered, each tool call in one line, in the editor's colours; the
 * question the agent waits on, when one does; and, under it, why it is
 * read-only and where to act on it.
 *
 * @module agentChat/SessionTranscript
 */

import React, { useEffect, useState } from "react";

import type { RecordRead } from "../../src/chat/openSession";
import type {
  ReadSessionConversation,
  TranscriptRead,
} from "../../src/chat/sessionRecord";

/** Props of {@link SessionTranscript}. */
export interface SessionTranscriptProps {
  /** The session read: its ULID. */
  uid: string;
  /** Its address, `<AGENT_ULID>:<SESSION_ULID>`; `""` when not known. */
  address: string;
  /** Why it is read-only, and where to act on it. */
  read: RecordRead;
  /** Asks the extension host for the session's conversation. */
  readSessionConversation: ReadSessionConversation;
}

type Read =
  | { kind: "reading" }
  | ({ kind: "read" } & TranscriptRead)
  | { kind: "failed"; error: string };

/**
 * The read-only transcript of a session.
 *
 * @param props - Component props.
 *
 * @returns React element.
 */
export function SessionTranscript(
  props: SessionTranscriptProps,
): React.JSX.Element {
  const { uid, address, read, readSessionConversation } = props;
  const [state, setState] = useState<Read>({ kind: "reading" });

  useEffect(() => {
    let live = true;
    setState({ kind: "reading" });
    readSessionConversation(uid, address).then(
      (answer) => {
        if (live) {
          setState({ kind: "read", ...answer });
        }
      },
      (error: unknown) => {
        if (live) {
          setState({
            kind: "failed",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      live = false;
    };
  }, [uid, address, readSessionConversation]);

  return (
    <div style={columnStyle}>
      <div style={scrollStyle} role="log" aria-label="Session transcript">
        {state.kind === "reading" ? (
          <p style={quietStyle}>Reading the session's conversation…</p>
        ) : state.kind === "failed" ? (
          <p style={{ ...quietStyle, color: "var(--vscode-errorForeground)" }}>
            {state.error}
          </p>
        ) : state.lines.length === 0 ? (
          <p style={quietStyle}>Nothing was said in this session yet.</p>
        ) : (
          state.lines.map((line, index) =>
            line.who === "tool" ? (
              <div key={index} style={toolStyle} title={line.text}>
                {line.text}
              </div>
            ) : (
              <div
                key={index}
                style={line.who === "person" ? personStyle : agentStyle}
              >
                <div style={whoStyle}>
                  {line.who === "person" ? "You" : "Agent"}
                </div>
                <div style={textStyle}>{line.text}</div>
              </div>
            ),
          )
        )}
        {state.kind === "read" && state.question ? (
          <p style={questionStyle}>Waits for your answer: {state.question}</p>
        ) : null}
      </div>
      <p style={whyStyle}>
        {read.why}
        {read.link ? (
          <>
            {" "}
            <a href={read.link.url} style={linkStyle}>
              {read.link.label}
            </a>
          </>
        ) : null}
      </p>
    </div>
  );
}

const questionStyle: React.CSSProperties = {
  margin: 0,
  padding: "6px 8px",
  borderLeft: "2px solid var(--vscode-focusBorder)",
  fontWeight: 600,
};

const columnStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  color: "var(--vscode-foreground)",
  fontFamily: "var(--vscode-font-family)",
  fontSize: "var(--vscode-font-size)",
};

const scrollStyle: React.CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: "8px",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

const bubbleStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: "4px",
  maxWidth: "100%",
};

const personStyle: React.CSSProperties = {
  ...bubbleStyle,
  alignSelf: "flex-end",
  background: "var(--vscode-input-background)",
  border: "1px solid var(--vscode-input-border, transparent)",
};

const agentStyle: React.CSSProperties = {
  ...bubbleStyle,
  alignSelf: "stretch",
  background: "var(--vscode-editor-background)",
  border: "1px solid var(--vscode-panel-border, transparent)",
};

const whoStyle: React.CSSProperties = {
  fontSize: "11px",
  opacity: 0.7,
  marginBottom: "2px",
};

const textStyle: React.CSSProperties = {
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

const toolStyle: React.CSSProperties = {
  fontFamily: "var(--vscode-editor-font-family)",
  fontSize: "12px",
  opacity: 0.8,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  paddingLeft: "8px",
  borderLeft: "2px solid var(--vscode-textLink-foreground)",
};

const quietStyle: React.CSSProperties = {
  margin: "8px 0",
  opacity: 0.7,
};

const whyStyle: React.CSSProperties = {
  margin: 0,
  padding: "6px 8px",
  fontSize: "12px",
  borderTop: "1px solid var(--vscode-panel-border, transparent)",
  color: "var(--vscode-descriptionForeground)",
};

const linkStyle: React.CSSProperties = {
  color: "var(--vscode-textLink-foreground)",
};
