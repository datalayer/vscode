# Agent Server

The Agent Server is put in front of the website and the API you already have, without rebuilding them. It gives AI agents a way to find your site (`llms.txt`, `robots.txt`, an API catalog, an MCP server card), to read it (your pages as Markdown, your OpenAPI description) and to call your API (each operation as an MCP tool), and it decides every call an agent makes by your policy: allow, ask a person, or deny.

In VS Code you check its configuration, start it on your machine, see what it serves and decides, and grant or refuse the calls that wait for you.

## Install it once

```bash
uv tool install 'agent-runtimes[shield]' --with datalayer_agent_server
```

`--with` installs the Agent Server in `agent`'s own environment: installed anywhere else, `agent server` is not found. With Agent Ready's engine too, name both: `--with datalayer_agent_ready --with datalayer_agent_server`.

## `agent-server.yaml`

The Agent Server reads one file, `agent-server.yaml`: your site's name, its public address (`origin`), the site it forwards to (`upstream`), your OpenAPI description and your policy. The [Agent Server documentation](https://github.com/datalayer/agent-server#agent-serveryaml) lists every key.

- **Datalayer Agent Server: Check agent-server.yaml** says what the configuration yields: the documents served, the gated prefix, the MCP tools. It is in the command palette, in the editor's title bar and in the Explorer's menu of the file.
- A configuration the Agent Server refuses is underlined on the key it names, with its sentence, in the editor and in the **Problems** panel: an unknown key, a missing policy, a value out of range.
- The file is checked again each time you save it.

## Start it

**Datalayer Agent Server: Start the Agent Server** runs the proxy in a terminal named _Agent Server_, in front of the `upstream` of your configuration, with its console on your machine. Stop it by closing the terminal.

Your own pages are never gated: only requests under the API prefix and MCP tool calls are.

## The Agent Server view

The **Agent Server** view of the Datalayer sidebar reads the console of the Agent Server running on your machine. It needs no account. What asks for you comes first:

- **Approvals**: the calls waiting for a person, the newest first, then the ones decided. **Grant** (✓) or **Refuse** (✗) a waiting call from its row. The view's badge counts the calls waiting.
- **Actions**: each operation of your API an agent can call, with the decision your policy gives it: _runs without asking_, _a person says yes first_ or _refused_. Hover one for the reason and the rule.
- **Activity**: the decisions since the Agent Server started, the last first, with the counts allowed, asked and refused.
- **Your site**: its public address and the site it stands in front of; under it, the MCP endpoint, the gated API address, each document served, whether pages are served as Markdown, **agent enrichment** (the Agent Server adds your agent's tag to the pages it serves to people) and reporting.

While no Agent Server runs, a row of the view offers to start one; **Check agent-server.yaml** is in the view's **…** menu.

Under the Agent Server's own rows, the view lists what runs and what is said to it: your running **Agents** (your runtimes on Datalayer and their snapshots, see [Agents](agents.md)) and your **Sessions** (your conversations with agents, on Datalayer and on this machine, see [Sessions](sessions.md)). Each is a group with its actions on its row; **Refresh** reads them again too.

While an Agent Server answers, it is read again every few seconds, the view open or not, so that a waiting call reaches you. With none running, the extension asks only when the workspace holds an `agent-server.yaml`, twice a minute. **Refresh** reads it now; **Open the Console** opens the same console in your browser.

## Agent Server on Datalayer

Signed in, the view has two parts: **This machine**, the Agent Server running here, and **On Datalayer**:

- **Approvals**: the calls of your agents held for you. **Grant** or **Refuse** one from its row, as for a call of this machine. A call that is not yours to settle is refused by Datalayer, in its own sentence.
- **Actions**: each tool your agents reach, with the decision the Shield gives it; what asks or is refused comes first.
- **Traffic**: the requests and sessions of the last 7 days, by agent, by the way they came, and what agents came for.
- **Websites**: your websites connected to Datalayer, each proven or not. Copy an address from its row.

The view's badge, the status bar and the notifications count the calls waiting on Datalayer with those of this machine. Datalayer is asked for the waiting calls twice a minute while you are signed in, and for the rest every five minutes or when you refresh. Signed out, nothing is asked, and one row offers the sign-in. Nothing is changed on Datalayer unless you grant or refuse a call.

## When a call waits for you

- A notification says what is asked, its kind and who asks, with **Grant**, **Refuse** and **Open** (the view). When more than three calls arrive together, one notification counts them. Turn the notifications off with `datalayer.agentServer.notifyApprovals`.
- The status bar (bottom right) counts the calls waiting while an Agent Server runs; a click opens the view.
- **Datalayer Agent Server: Grant a Waiting Call** and **Refuse a Waiting Call** are in the command palette: you pick the call, among those of this machine and of Datalayer.

A row shows what a call is (its tool or its path, its kind, who called), never the values it carries.

## What stays on your machine

The view asks the console on `127.0.0.1` only. Approvals and activity are held by the running Agent Server and are gone when it stops, unless your configuration writes an `activity_log`. A console you bound to another address, with a token, is opened in the browser, not in this view.

## Settings

- `datalayer.agentServer.port`: the port the Agent Server listens on when started from the editor (default: 8770).
- `datalayer.agentServer.consolePort`: the port of its console on this machine, which the view reads (default: 8771).
- `datalayer.agentServer.notifyApprovals`: a notification when a call starts waiting (default: on).
