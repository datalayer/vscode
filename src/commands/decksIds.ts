/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The decks commands' ids, apart from the commands: the Home page runs
 * them without loading the decks server.
 *
 * @module commands/decksIds
 */

/** *Datalayer: Open Decks*. */
export const DECKS_OPEN_COMMAND = "datalayer.decks.open";

/** *Datalayer: New Deck…*. */
export const DECKS_NEW_COMMAND = "datalayer.decks.new";

/** *Datalayer: Open the Deck with its Agent*: a `.deck` file's page on its folder's decks server. */
export const DECKS_AGENT_COMMAND = "datalayer.decks.openWithAgent";

/** *Datalayer: Stop the Decks Server*. */
export const DECKS_STOP_COMMAND = "datalayer.decks.stop";
