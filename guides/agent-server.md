# Agent Server

The Agent Server is put in front of the website and the API you already have, without rebuilding them. It gives AI agents a way to find your site (`llms.txt`, `robots.txt`, an API catalog, an MCP server card), to read it (your pages as Markdown, your OpenAPI description) and to call your API (each operation as an MCP tool), and it decides every call an agent makes by your policy: allow, ask a person, or deny.

In VS Code you check its configuration, start it on your machine, see what it serves and decides, and grant or refuse the calls that wait for you.

## Install it once

```bash
uv tool install 'agent-runtimes[shield]'
pip install datalayer_agent_server
```

## `agent-server.yaml`

The Agent Server reads one file, `agent-server.yaml`: your site's name, its public address (`origin`), the site it forwards to (`upstream`), your OpenAPI description and your policy. The [Agent Server documentation](https://github.com/datalayer/agent-server#agent-serveryaml) lists every key.

- **Datalayer: Check agent-server.yaml** says what the configuration yields: the documents served, the gated prefix, the MCP tools. It is in the command palette, in the editor's title bar and in the Explorer's menu of the file.
- A configuration the Agent Server refuses is underlined on the key it names, with its sentence, in the editor and in the **Problems** panel: an unknown key, a missing policy, a value out of range.
- The file is checked again each time you save it.

## Start it

**Datalayer: Start the Agent Server** runs the proxy in a terminal named _Agent Server_, in front of the `upstream` of your configuration, with its console on your machine. Stop it by closing the terminal.

Your own pages are never gated: only requests under the API prefix and MCP tool calls are.

## The Agent Server view

The **Agent Server** view of the Datalayer sidebar reads the console of the Agent Server running on your machine:

- **Your site**: its public address and the site it stands in front of; under it, the MCP endpoint, the gated API address, each document served, whether pages are served as Markdown, **agent enrichment** (the Agent Server adds your agent's tag to the pages it serves to people) and reporting.
- **Approvals**: the calls waiting for a person, the newest first, then the ones decided. **Grant** (✓) or **Refuse** (✗) a waiting call from its row. The view's badge counts the calls waiting.
- **Actions**: each operation of your API an agent can call, with the decision your policy gives it: _runs without asking_, _a person says yes first_ or _refused_. Hover one for the reason and the rule.
- **Activity**: the decisions since the Agent Server started, the last first, with the counts allowed, asked and refused.

While the view is open and an Agent Server answers, it is read again every few seconds. **Refresh** reads it now; **Open the Agent Server Console** opens the same console in your browser.

A row shows what a call is (its tool or its path, its kind, who called), never the values it carries.

## What stays on your machine

The view asks the console on `127.0.0.1` only. Approvals and activity are held by the running Agent Server and are gone when it stops, unless your configuration writes an `activity_log`. A console you bound to another address, with a token, is opened in the browser, not in this view.

## Settings

- `datalayer.agentServer.port`: the port the Agent Server listens on when started from the editor (default: 8770).
- `datalayer.agentServer.consolePort`: the port of its console on this machine, which the view reads (default: 8771).
