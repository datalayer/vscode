<a href="https://datalayer.ai"><img src="https://images.datalayer.io/legacy/datalayer-25.png" width="150"/></a>

[![Become a Sponsor](https://img.shields.io/static/v1?label=Become%20a%20Sponsor&message=%E2%9D%A4&logo=GitHub&style=flat&color=1ABC9C)](https://github.com/sponsors/datalayer)

[![Build Status](https://github.com/datalayer/vscode/actions/workflows/build-extension.yml/badge.svg)](https://github.com/datalayer/vscode/actions/workflows/build-extension.yml)
[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/datalayer.datalayer-jupyter-vscode?label=VS%20Code%20Marketplace&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=datalayer.datalayer-jupyter-vscode)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/datalayer.datalayer-jupyter-vscode?label=Installs)](https://marketplace.visualstudio.com/items?itemName=datalayer.datalayer-jupyter-vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

# Datalayer for Visual Studio Code

**Your Datalayer agents and their sessions, in VS Code.** Talk to the agents you deployed, decide their approvals from the editor, pick any conversation back up, and run a coding agent in your own folder behind the Shield. Notebooks and documents run on cloud runtimes when you need the compute.

<img src="https://images.datalayer.io/products/vscode/home.png" alt="The Datalayer page in VS Code: Agent Ready, Agent Studio and Agent Server at a glance, beside the Datalayer sidebar and the Datalayer Chat"/>

## Three products, in the editor

- **Agent Ready** scores how well an AI agent can find, read, use and pay your website, and says what to fix first. [Agent Ready →](guides/agent-ready.md)
- **Agent Studio** is where you build your agents, set the scene and put them on stage: your agents, the scenes, the stages, the battles and their rankings, as the Studio on datalayer.ai shows them. [Talk to your agents →](guides/agents.md)
- **Agent Server** is what runs and what is said to it: your running agents and their sessions, and, in front of your website and your API, every call an agent makes, decided by your policy. [Agent Server →](guides/agent-server.md) · [Sessions →](guides/sessions.md)

Each is one view of the **Datalayer** sidebar, between **Home** and **Settings**. **Home** holds _Open Datalayer_, your profile and your **Spaces**, with the notebooks, documents, decks and spreadsheets they hold.

- **Agent Ready**: your websites, each with its score and the score it would have with an agent server, what to fix first, and the files agents look for.
- **Agent Studio**: the groups of the Studio, in its order. **Agents** lists the agents you build, each with its state (Draft, Running, Paused, Failed) and its last version; **Scenes** and **Battles** list yours and the catalogue's; **Stages** lists your agents at an address on Datalayer, live or paused, and Datalayer's public stages; **Rankings** lists every Battle played in the last 7 days, each configuration with its wins and its win rate. A group is read when you open it, and a row opens its page on datalayer.ai. **Create an Agent** and **Start a Coding Agent Here** are in the view's title.
- **Agent Server**: the calls waiting for you (counted on the view's badge), the actions agents can call, the activity and your site; then your running **Agents** and your **Sessions**, each a group with its own actions.

Agent Ready and Agent Server run on your machine and need no account. Signed in, each view also shows what you have **On Datalayer**, beside what is on this machine: the websites you follow and their past audits in Agent Ready; your websites, the traffic that reached your agents, the actions and the calls waiting for you in Agent Server. The **Outline** view shows while the open notebook or document has an outline.

**Datalayer: Home** opens your agents and sessions first, then the three products on one page. **Your agents and sessions**: your agents on Datalayer, running, starting or pausing, then paused, each with its phase, how many sessions are on it and an _always-on_ mark when it is one; your open and paused sessions, on Datalayer and on this machine, most recent first, cut to the first three and the last three with a row that shows them all. Each row has its actions: **Open** a session in the Datalayer Chat (join it), **New session** on a running agent, **Pause**, **Resume** and **Remove** (asked first: removing an agent ends its sessions, their conversations kept as ended history). Pausing a session leaves its agent running with its other sessions; a session paused with its agent comes back when you resume the agent (one you paused on its own before stays paused until you resume it). Every refusal is the service's own sentence, above the lists. Then the ring they form around your agent (Ready measures, Studio builds, Serve answers, and what you serve is measured again), each step opening its view; your score today beside the score with Agent Server, the steps to get set up, then each product, in its colour of the ring, with its figures and its actions. The ring follows your color theme and stands still when your system asks for reduced motion.

The status bar (bottom right) shows your last Agent Ready score and the number of calls waiting at the Agent Server; a click opens the view. When a call starts waiting, a notification offers **Grant**, **Refuse** and **Open**; `datalayer.agentServer.notifyApprovals` turns it off.

## Agent Ready

**Datalayer Agent Ready: Audit a Website** audits a website from your machine with the open-source engine. The **Agent Ready** view shows its score out of 100, the score it would have with an agent server, the fixes that count most, the files agents look for, and the checks of the four layers (Discovery, Accessibility, Usability, Payments). Failed checks are said on the files they are about (`robots.txt`, `llms.txt`, the `.well-known` files) when your folder holds them. From a website's row: audit again, get the prompt that tells a coding agent what to fix, draft the missing files.

[More about Agent Ready →](guides/agent-ready.md)

## Agent Server

Check your `agent-server.yaml` as you write it (a refused configuration is underlined on its key), start the Agent Server in a terminal, and follow it in the **Agent Server** view: the calls waiting for a person, which you **grant** or **refuse** from the view, the notification or the command palette, the actions agents can call with the decision your policy gives each, the last decisions, and what your site serves.

[More about Agent Server →](guides/agent-server.md)

## Talk to your agents

Pick an agent you deployed in the Datalayer Agent Studio in the **Datalayer Chat** sidebar and talk to it. The conversation is a session of the deployment, in your name.

- **Approvals** when a rule says _ask me first_: in the chat, or from the editor's notification.
- **Diffs** of what a coding agent changed, opened in the editor's diff view.
- **Terminals** showing what the agent ran, as it runs.
- **The status bar** says when sessions are waiting for you.

[More about the chat →](guides/agents.md)

## Pick up any session

The **Sessions** group of the **Agent Server** view lists your conversations, on Datalayer and on this machine, with their state, agent and turns. Right-click one to **Resume**, **Switch Agent…**, **Fork…**, **Export…**, **Rename…** or **End**; import a conversation export as a new session.

[More about sessions →](guides/sessions.md)

## A coding agent in your folder

Run Claude Code, Codex or another coding agent of the catalogue in a workspace folder, behind the Shield, through a local runtime. Install `agent` (agent-runtimes 1.13.83 or later) once:

```bash
uv tool install 'agent-runtimes[shield]'
```

Then **Datalayer Agent Server: Check a Coding Agent on This Machine**, and **Datalayer Agent Server: Start a Coding Agent Here**.

[More about local coding agents →](guides/sessions.md#a-coding-agent-in-your-folder)

## Decks

A deck is a `.deck` file, its content the YAML of the deck: open one and it shows in the deck editor (see [Decks, spreadsheets and documents](#decks-spreadsheets-and-documents)), with nothing to install.

An agent beside the deck writes and changes it for you. **Datalayer: Open the Deck with its Agent** (the editor's title bar, or a `.deck` file's menu in the Explorer) opens the deck of the active editor with its agent; **Datalayer: Open Decks** opens the decks of a folder; **Datalayer: New Deck on the Decks Server…** asks a title and creates the starter deck there. What the agent writes is the same `.deck` file: the deck editor follows it. Install `decks` once:

```bash
uv tool install datalayer_decks
```

The first deck you open in a folder starts that folder's **decks server** (`decks server`, datalayer_decks 1.0.30 or later) in the background, on a free port of 127.0.0.1 only: one per folder, its output in the _Datalayer: Decks_ channel, stopped when the folder closes, when VS Code closes, or with **Datalayer: Stop the Decks Server**. In a window that reaches the server through a forwarded address that is not this machine's own (a codespace, a tunnel in a browser), the deck opens but its agent's file tools are refused, and the extension says so: they answer a page of the server's own 127.0.0.1 address only. Decks are kept as YAML in `~/.datalayer/decks` (or `DATALAYER_DECKS_DIR`).

The deck opens in an editor tab from the server's own address. The agent beside it changes the deck with the deck's own tools, and reads and writes the files of your folder through the server's MCP server (`list_files`, `read_file`, `write_file`, nothing outside the folder), which answers that page on this machine only. Pick its model from the chat's footer; sign in to Datalayer in the deck's panel the first time (its inference is Datalayer's, billed in credits).

## Decks, spreadsheets and documents

Three kinds of files open in an editor of their own, each a plain file of your folder that `git` follows:

| File     | What it is                                             | Create it with                 |
| -------- | ------------------------------------------------------ | ------------------------------ |
| `.deck`  | a slide deck, written as YAML                          | **Datalayer: New Deck**        |
| `.cells` | a spreadsheet: sheets, formulas, charts, as JSON       | **Datalayer: New Spreadsheet** |
| `.docs`  | a rich-text document with executable code blocks, JSON | **Datalayer: New Document**    |

The three commands are also on the Home page and in the Explorer's menu. A new file opens unsaved, with a starter content; saving it asks where. Save, Save As, Revert, Auto Save and hot exit work as for any file. A file changed by another program while it is open (an agent, `git`, the `datalayer` command line) is read again; a document with changes that are not saved asks first. In a deck or a spreadsheet, undo and redo are VS Code's own. _Reopen Editor With… → Text Editor_ shows the file's text.

Documents were `.dlex` (and `.lexical`) files before: rename yours to `.docs`, their content is unchanged.

[More about the three editors →](guides/decks-spreadsheets-documents.md)

## Notebooks and documents

Jupyter notebooks and Datalayer documents, run on cloud CPUs or GPUs, local Python or your Jupyter servers, switched from the kernel picker. Your cloud spaces are the **Spaces** group of the **Home** view.

[More about notebooks, documents and runtimes →](guides/notebooks-and-documents.md)

## Get started

1. Install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=datalayer.datalayer-jupyter-vscode), or a `.vsix` from the [releases](https://github.com/datalayer/vscode/releases) (**Extensions: Install from VSIX…**).
2. Create a free account at [datalayer.app](https://datalayer.app).
3. Sign in: **Datalayer: Login to Datalayer**.
4. Open **Datalayer: Home**, or the **Datalayer Chat** sidebar.

All commands and settings: [guides/commands-and-settings.md](guides/commands-and-settings.md).

## Developers

- [DEVELOPMENT.md](./dev/docs/DEVELOPMENT.md): setup, debugging, architecture
- [CONTRIBUTING.md](./dev/docs/CONTRIBUTING.md) and [TESTING.md](./dev/docs/TESTING.md)
- [CHANGELOG.md](./CHANGELOG.md)
- [API reference](https://vscode.netlify.app)

## Support

[support@datalayer.ai](mailto:support@datalayer.ai) · [GitHub issues](https://github.com/datalayer/vscode/issues) · [Datalayer docs](https://docs.datalayer.ai) · [datalayer.ai](https://datalayer.ai)

## License

MIT, see [LICENSE](./LICENSE.txt).
