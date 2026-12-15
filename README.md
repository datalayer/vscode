<a href="https://datalayer.ai"><img src="https://images.datalayer.io/legacy/datalayer-25.png" width="150"/></a>

[![Become a Sponsor](https://img.shields.io/static/v1?label=Become%20a%20Sponsor&message=%E2%9D%A4&logo=GitHub&style=flat&color=1ABC9C)](https://github.com/sponsors/datalayer)

[![Build Status](https://github.com/datalayer/vscode/actions/workflows/build-extension.yml/badge.svg)](https://github.com/datalayer/vscode/actions/workflows/build-extension.yml)
[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/datalayer.datalayer-jupyter-vscode?label=VS%20Code%20Marketplace&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=datalayer.datalayer-jupyter-vscode)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/datalayer.datalayer-jupyter-vscode?label=Installs)](https://marketplace.visualstudio.com/items?itemName=datalayer.datalayer-jupyter-vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

# Datalayer for Visual Studio Code

**Your Datalayer agents and their sessions, in VS Code.** Talk to the applications you deployed, decide their approvals from the editor, pick any conversation back up, and run a coding agent in your own folder behind the Shield. Notebooks and documents run on cloud runtimes when you need the compute.

<img src="https://images.datalayer.io/products/vscode/home.png" alt="The Datalayer page in VS Code: your sessions, agents, spaces, outline and settings under tabs, beside the Datalayer sidebar and the Datalayer Chat"/>

## Three products, in the editor

- **Agent Ready** scores how well an AI agent can find, read, use and pay your website, and says what to fix first. [Agent Ready →](guides/agent-ready.md)
- **Agent Server** stands in front of your website and your API: agents find it, read it and call it, and every call is decided by your policy. [Agent Server →](guides/agent-server.md)
- **Agent Studio** is where your agents are: talk to them, pick their sessions back up, run a coding agent in your folder. The **Sessions** and **Agents** views and the **Datalayer Chat** are Agent Studio in VS Code, described below.

## Agent Ready

**Datalayer: Audit a Website (Agent Ready)** audits a website from your machine with the open-source engine. The **Agent Ready** view shows its score out of 100, the score it would have with an agent server, the fixes that count most, and the four layers (Discovery, Accessibility, Usability, Payments) with their checks. Failed checks are said on the files they are about (`robots.txt`, `llms.txt`, the `.well-known` files) when your folder holds them. From a website's row: audit again, get the prompt that tells a coding agent what to fix, draft the missing files.

[More about Agent Ready →](guides/agent-ready.md)

## Agent Server

Check your `agent-server.yaml` as you write it (a refused configuration is underlined on its key), start the Agent Server in a terminal, and follow it in the **Agent Server** view: what it serves, the actions agents can call with the decision your policy gives each, the last decisions, and the calls waiting for a person, which you **grant** or **refuse** from the editor.

[More about Agent Server →](guides/agent-server.md)

## Talk to your agents

Pick an application you deployed in the Datalayer Agent Studio in the **Datalayer Chat** sidebar and talk to it. The conversation is a session of the deployment, in your name.

- **Approvals** when a rule says _ask me first_: in the chat, or from the editor's notification.
- **Diffs** of what a coding agent changed, opened in the editor's diff view.
- **Terminals** showing what the agent ran, as it runs.
- **The status bar** says when sessions are waiting for you.

[More about the chat →](guides/agents.md)

## Pick up any session

The **Sessions** view lists your conversations, on Datalayer and on this machine, with their state, agent and turns. Right-click one to **Resume**, **Switch Agent…**, **Fork…**, **Export…**, **Rename…** or **End**; import a conversation export as a new session.

[More about sessions →](guides/sessions.md)

## A coding agent in your folder

Run Claude Code, Codex or another coding agent of the catalogue in a workspace folder, behind the Shield, through a local runtime. Install `agent` (agent-runtimes 1.10.11 or later) once:

```bash
uv tool install 'agent-runtimes[shield]'
```

Then **Datalayer: Check a Coding Agent on This Machine**, and **Datalayer: Start a coding agent here**.

[More about local coding agents →](guides/sessions.md#a-coding-agent-in-your-folder)

## Notebooks and documents

Jupyter notebooks and Datalayer documents, run on cloud CPUs or GPUs, local Python or your Jupyter servers, switched from the kernel picker. Your cloud spaces are in the sidebar.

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

[GitHub issues](https://github.com/datalayer/vscode/issues) · [Datalayer docs](https://docs.datalayer.ai) · [datalayer.ai](https://datalayer.ai)

## License

MIT, see [LICENSE](./LICENSE.txt).
