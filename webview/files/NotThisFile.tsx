/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a file's page shows when the file's text is not what its editor
 * reads: why, and a way to the text itself.
 *
 * @module webview/files/NotThisFile
 */

// React stays in scope: the webviews compile JSX with the classic runtime.
import React from "react";
import { Button, Text } from "@primer/react";
import { Box, Notice } from "@datalayer/primer-addons";
import { AlertIcon, FileCodeIcon } from "@primer/octicons-react";

import { postToHost } from "./useTextFile";

/** What the notice names: the file, the kind expected, and why it is not one. */
export interface NotThisFileProps {
  /** The file's name. */
  fileName: string;
  /** What the file should be: `a deck`, `a workbook`. */
  expected: string;
  /** Why it is not, one line each. */
  reasons: readonly string[];
}

/** The refusal, with *Open as text*. */
export function NotThisFile({
  fileName,
  expected,
  reasons,
}: NotThisFileProps): React.JSX.Element {
  return (
    <Box sx={{ p: 4, maxWidth: 720 }}>
      <Notice
        tone="danger"
        role="alert"
        icon={AlertIcon}
        title={`${fileName} is not ${expected} yet`}
        actions={
          <Button
            size="small"
            leadingVisual={FileCodeIcon}
            onClick={() => postToHost({ type: "open-as-text" })}
          >
            Open as text
          </Button>
        }
      >
        <Box as="ul" sx={{ pl: 3, my: 1 }}>
          {reasons.map((reason, index) => (
            <li key={index}>
              <Text>{reason}</Text>
            </li>
          ))}
        </Box>
      </Notice>
    </Box>
  );
}
