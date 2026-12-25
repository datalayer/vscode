/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The person's agents and sessions, the Home page's first block: the agents
 * running, changing and paused (always-on marked), the open and paused
 * sessions cut to the first three and the last three with a row to show
 * them all, and on each row its actions — open or join, new session, pause,
 * resume, remove — sent to the host, which confirms a removal and says what
 * was done above the lists. The lists and the words are agent-runtimes'
 * `portable/agentsHome`, the same as Datalayer Desktop's Home.
 *
 * @module webview/home/AgentsAndSessions
 */

import React, { useState } from "react";
import { Button, Flash, Heading, IconButton, Label, Text } from "@primer/react";
import { Box, BusyDots } from "@datalayer/primer-addons";
import {
  CommentDiscussionIcon,
  CpuIcon,
  type Icon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SignInIcon,
  SyncIcon,
  TrashIcon,
  UnfoldIcon,
  FoldIcon,
  FileMediaIcon,
  FileIcon,
  TableIcon,
} from "@primer/octicons-react";
import {
  cutSessions,
  HOME_SESSIONS_SHOWN,
  HOME_WORDS,
  type HomeAction,
  type HomeAgent,
  type HomeSession,
  STATE_MARKS,
} from "@datalayer/agent-runtimes/lib/portable/agentsHome";
import type {
  AgentsHomeState,
  HomePageMessage,
} from "../../src/ui/home/homeSnapshot";

/** The octicon of each action. */
const ACTION_ICONS: Record<HomeAction, Icon> = {
  open: CommentDiscussionIcon,
  "new-session": PlusIcon,
  pause: PauseIcon,
  resume: PlayIcon,
  remove: TrashIcon,
};

/** One line, cut with an ellipsis. */
const ONE_LINE = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  minWidth: 0,
} as const;

/** Props for {@link AgentsAndSessions}. */
export interface AgentsAndSessionsProps {
  /** What the host read last; undefined before it answered. */
  state: AgentsHomeState | undefined;
  /** Sends a message to the host. */
  post: (message: HomePageMessage) => void;
}

function Actions({
  actions,
  name,
  busy,
  onAct,
}: {
  actions: HomeAction[];
  name: string;
  busy: boolean;
  onAct: (action: HomeAction) => void;
}) {
  return (
    <Box sx={{ display: "flex", gap: 1, flexShrink: 0 }}>
      {actions.map((action) => (
        <IconButton
          key={action}
          icon={ACTION_ICONS[action]}
          size="small"
          variant="invisible"
          disabled={busy}
          aria-label={`${HOME_WORDS.actions[action]} ${name}`}
          title={HOME_WORDS.actions[action]}
          onClick={() => onAct(action)}
        />
      ))}
    </Box>
  );
}

function Row({
  mark,
  title,
  detail,
  tooltip,
  badge,
  children,
}: {
  mark: string;
  title: string;
  detail: string;
  tooltip?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Box
      as="li"
      title={tooltip}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        px: 3,
        py: 1,
        borderTop: "1px solid",
        borderColor: "border.muted",
        minWidth: 0,
      }}
    >
      <Text aria-hidden sx={{ color: "fg.muted", width: 12, flexShrink: 0 }}>
        {mark}
      </Text>
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          gap: 2,
          alignItems: "baseline",
        }}
      >
        <Text sx={{ ...ONE_LINE, fontWeight: "semibold" }}>{title}</Text>
        {badge}
        <Text sx={{ ...ONE_LINE, color: "fg.muted", fontSize: 0 }}>
          {detail}
        </Text>
      </Box>
      {children}
    </Box>
  );
}

function AgentRow({
  agent,
  busy,
  onAct,
}: {
  agent: HomeAgent;
  busy: boolean;
  onAct: (action: HomeAction) => void;
}) {
  return (
    <Row
      mark={STATE_MARKS[agent.state] ?? "·"}
      title={agent.name}
      badge={
        agent.alwaysOn ? (
          <Label variant="accent" size="small">
            {HOME_WORDS.alwaysOn}
          </Label>
        ) : undefined
      }
      detail={[agent.phase, HOME_WORDS.sessionsOn(agent.sessions), agent.failed]
        .filter(Boolean)
        .join(" · ")}
      tooltip={agent.uid}
    >
      <Actions
        actions={agent.actions}
        name={agent.name}
        busy={busy}
        onAct={onAct}
      />
    </Row>
  );
}

function SessionRow({
  session,
  busy,
  onAct,
}: {
  session: HomeSession;
  busy: boolean;
  onAct: (action: HomeAction) => void;
}) {
  const title = session.title || session.uid;
  return (
    <Row
      mark={STATE_MARKS[session.state] ?? "·"}
      title={title}
      detail={[
        session.agent,
        session.state + (session.turn ? ` · ${session.turn}` : ""),
        session.where,
        session.why,
      ]
        .filter(Boolean)
        .join(" · ")}
      tooltip={session.address || session.uid}
    >
      <Actions
        actions={session.actions}
        name={title}
        busy={busy}
        onAct={onAct}
      />
    </Row>
  );
}

function Group({
  title,
  icon: GroupIcon,
  empty,
  children,
}: {
  title: string;
  icon: Icon;
  empty: string | null;
  children: React.ReactNode;
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, px: 3, py: 2 }}>
        <GroupIcon />
        <Heading as="h3" sx={{ fontSize: 1 }}>
          {title}
        </Heading>
      </Box>
      {empty ? (
        <Text as="p" sx={{ px: 3, pb: 2, m: 0, color: "fg.muted" }}>
          {empty}
        </Text>
      ) : (
        <Box as="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {children}
        </Box>
      )}
    </Box>
  );
}

/** The person's agents and sessions, with each row's actions. */
export function AgentsAndSessions({ state, post }: AgentsAndSessionsProps) {
  const [all, setAll] = useState(false);
  // The row whose action is under way: its buttons wait for the answer.
  const [busy, setBusy] = useState<string | null>(null);
  const [answered, setAnswered] = useState<AgentsHomeState | undefined>();
  if (state !== answered) {
    setAnswered(state);
    setBusy(null);
  }
  const act = (
    message: Extract<HomePageMessage, { type: "agents-act" }>,
    key: string,
  ) => {
    setBusy(key);
    post(message);
  };
  const cut = cutSessions(state?.sessions ?? [], all);

  return (
    <Box
      as="section"
      aria-labelledby="agents-and-sessions-title"
      sx={{
        border: "1px solid",
        borderColor: "border.default",
        borderRadius: 2,
        bg: "canvas.subtle",
        mb: 3,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          px: 3,
          py: 2,
          borderBottom: "1px solid",
          borderColor: "border.default",
        }}
      >
        <Heading
          as="h2"
          id="agents-and-sessions-title"
          sx={{ fontSize: 2, flex: 1, display: "flex", alignItems: "center" }}
        >
          {HOME_WORDS.title}
          {(!state || busy) && <BusyDots ariaLabel={HOME_WORDS.reading} />}
        </Heading>
        <Button
          size="small"
          leadingVisual={FileMediaIcon}
          onClick={() => post({ type: "new-file", kind: "deck" })}
        >
          New deck
        </Button>
        <Button
          size="small"
          leadingVisual={TableIcon}
          onClick={() => post({ type: "new-file", kind: "cells" })}
        >
          New spreadsheet
        </Button>
        <Button
          size="small"
          leadingVisual={FileIcon}
          onClick={() => post({ type: "new-file", kind: "docs" })}
        >
          New document
        </Button>
        <Button
          size="small"
          variant="invisible"
          onClick={() => post({ type: "decks", action: "open" })}
        >
          Open decks
        </Button>
        <IconButton
          icon={SyncIcon}
          size="small"
          variant="invisible"
          aria-label={HOME_WORDS.refresh}
          onClick={() => {
            setBusy("refresh");
            post({ type: "agents-refresh" });
          }}
        />
      </Box>
      {state?.said && (
        <Flash sx={{ m: 2 }} variant="default">
          {state.said}
        </Flash>
      )}
      {state?.problems.map((problem) => (
        <Flash key={problem} sx={{ m: 2 }} variant="danger">
          {problem}
        </Flash>
      ))}
      {state && !state.signedIn && (
        <Flash
          variant="warning"
          sx={{ m: 2, display: "flex", alignItems: "center", gap: 3 }}
        >
          <Text sx={{ flex: 1 }}>{HOME_WORDS.signedOut}</Text>
          <Button
            size="small"
            leadingVisual={SignInIcon}
            onClick={() => post({ type: "login" })}
          >
            Sign in
          </Button>
        </Flash>
      )}
      {state && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: ["1fr", "1fr", "1fr 1fr"],
            gap: 0,
          }}
        >
          <Group
            title={HOME_WORDS.agents}
            icon={CpuIcon}
            empty={
              state.signedIn && state.agents.length === 0
                ? HOME_WORDS.noAgents
                : !state.signedIn
                  ? HOME_WORDS.signedOut
                  : null
            }
          >
            {state.agents.map((agent) => (
              <AgentRow
                key={agent.uid}
                agent={agent}
                busy={busy === agent.uid}
                onAct={(action) =>
                  act(
                    {
                      type: "agents-act",
                      target: "agent",
                      uid: agent.uid,
                      action,
                    },
                    agent.uid,
                  )
                }
              />
            ))}
          </Group>
          <Group
            title={HOME_WORDS.sessions}
            icon={CommentDiscussionIcon}
            empty={state.sessions.length === 0 ? HOME_WORDS.noSessions : null}
          >
            {cut.first.map((session) => (
              <SessionRow
                key={session.key}
                session={session}
                busy={busy === session.key}
                onAct={(action) =>
                  act(
                    {
                      type: "agents-act",
                      target: "session",
                      key: session.key,
                      action,
                    },
                    session.key,
                  )
                }
              />
            ))}
            {cut.hidden > 0 && (
              <Box
                as="li"
                sx={{
                  px: 3,
                  py: 1,
                  borderTop: "1px solid",
                  borderColor: "border.muted",
                }}
              >
                <Button
                  size="small"
                  variant="invisible"
                  leadingVisual={UnfoldIcon}
                  onClick={() => setAll(true)}
                >
                  {HOME_WORDS.hidden(cut.hidden)}
                </Button>
              </Box>
            )}
            {cut.last.map((session) => (
              <SessionRow
                key={session.key}
                session={session}
                busy={busy === session.key}
                onAct={(action) =>
                  act(
                    {
                      type: "agents-act",
                      target: "session",
                      key: session.key,
                      action,
                    },
                    session.key,
                  )
                }
              />
            ))}
            {all && state.sessions.length > HOME_SESSIONS_SHOWN && (
              <Box
                as="li"
                sx={{
                  px: 3,
                  py: 1,
                  borderTop: "1px solid",
                  borderColor: "border.muted",
                }}
              >
                <Button
                  size="small"
                  variant="invisible"
                  leadingVisual={FoldIcon}
                  onClick={() => setAll(false)}
                >
                  {HOME_WORDS.showFewer}
                </Button>
              </Box>
            )}
          </Group>
        </Box>
      )}
    </Box>
  );
}
