# Commands and settings

All commands are in the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) under **Datalayer**.

## Commands

| Area         | Commands                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home         | Home                                                                                                                                                           |
| Agent Ready  | Audit a Website, Refresh Agent Ready, Open the Agent Ready Report, Write the Prompt That Fixes the Website, Draft the Files Agents Look For                    |
| Agent Server | Check agent-server.yaml, Start the Agent Server, Refresh Agent Server, Open the Agent Server Console; on a waiting call: Grant, Refuse                         |
| Account      | Login to Datalayer, Logout, Show Authentication Status                                                                                                         |
| Sessions     | Refresh and filter sessions, Import a Conversation…; on a session: Resume, Switch Agent…, Fork…, Export…, Rename…, End, Reveal in Explorer, Open in the Studio |
| Local agents | Start the Local Runtime, Stop the Local Runtime, Check a Coding Agent on This Machine, Set a Harness Credential, Start a coding agent here                     |
| Applications | Try this application; open its Validate or Ship tab in the browser                                                                                             |
| Documents    | New Jupyter Notebook, New Datalayer Document (local or in a space); on a space's file: Open, Rename, Delete                                                    |
| Runtimes     | Select or switch runtime, Terminate runtimes, View runtime controllers status                                                                                  |

## Signing in

Signed out, three places offer **Sign In with Datalayer**, each running the same sign-in as **Datalayer: Login to Datalayer**:

- the **Accounts** menu (bottom left), where VS Code shows a badge and a _Sign in with Datalayer_ entry; signed in, the menu lists your Datalayer account, with _Sign Out_;
- the status bar (bottom right); signed in, it reads _Datalayer_ and opens your account's menu;
- the **Datalayer Chat** sidebar.

## Settings

Open the settings (`Ctrl+,` / `Cmd+,`) and search for **Datalayer**.

**Agents**

- `datalayer.agentChat.enabled`: list your applications in the Datalayer Chat (default: on).

**Agent Ready and Agent Server**

- `datalayer.agentReady.url`: the website this workspace is the source of; offered when you audit, and the one whose failed checks are said on your files. Empty takes the only website audited in the workspace.
- `datalayer.agentServer.port`: the port the Agent Server listens on when started from the editor (default: 8770).
- `datalayer.agentServer.consolePort`: the port of its console on this machine, which the Agent Server view reads (default: 8771).

**Local runtime**

- `datalayer.local.enabled`: start a local runtime (`agent serve local:`) in a workspace folder when a session asks for it (default: on).
- `datalayer.local.agentPath`: where `agent` (agent-runtimes 1.10.11 or later) is; empty looks on PATH, then under uv tool's and pipx's bins.

**Runtimes**

- `datalayer.runtime.defaultMinutes`: a new runtime's duration (default: 10, at most 1,440).
- `datalayer.autoConnect.strategies`: what a document does when it opens (default: `["Active Runtime", "Ask"]`).
  - `["Active Runtime"]`: connect to the runtime with the most time left.
  - `["Active Runtime", "Ask"]`: that, or ask when there is none.
  - `["Ask"]`: always ask.
  - `[]`: never connect by itself.

**Service URLs**

- `datalayer.services.iamUrl`, `datalayer.services.runtimesUrl`, `datalayer.services.spacerUrl`, `datalayer.services.spacerWsUrl`.

**Logging**

- `datalayer.logging.level`: trace, debug, info, warn or error (default: info).
- `datalayer.logging.includeTimestamps` (default: on), `datalayer.logging.enableDatalayerLogging` (API calls, default: on), `datalayer.logging.enablePerformanceMonitoring` (default: off).
