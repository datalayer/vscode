# Talk to your agents

An agent you built and deployed in the Datalayer Agent Studio answers in VS Code, in the **Datalayer Chat** sidebar. It is on by default. Turn it off with the **Datalayer › Agent Chat: Enabled** setting (`datalayer.agentChat.enabled`): the sidebar then lists no agent and asks Datalayer nothing about them. Your runtimes' chat works the same either way.

## Open a conversation

1. Sign in: **Datalayer: Login to Datalayer**.
2. In the Studio, open the agent's **Deploy** tab and turn on **Always on**. VS Code talks to the runtime of the always-on deployment.
3. Open the **Datalayer Chat** sidebar and pick the agent under **Your agents**. A deployment that cannot be talked to is listed under **Not available here**, with the reason: paused, not live, not always-on, or its runtime not running.
4. Talk to it. The conversation is a session of the deployment, in your name, through the same session API as its hosted page.

## Your runtimes and snapshots

The **Agents** group of the **Agent Server** view (and of the **Datalayer: Home** page) lists your runtimes and your snapshots: what runs.

- **Click a runtime** to open the **Datalayer Chat** with that agent picked. A runtime that runs a deployed agent is talked to as that agent, under **Your agents**; one still starting may need **Refresh Agents** first (right-click the **Agents** group).
- **Click a snapshot** to open its details in an editor tab: name, description, environment, date, size, format, language, metadata, files and ID, with **Restore from the Snapshot** and **Delete the Snapshot**. Deleting it closes the tab.
- **Create an agent** from the **+** of the Agent Studio view or of its **Agents** group (an agent runtime from the **+** of the Agent Server view's **Agents** group), or from the **+** beside the agent picker at the top of the Datalayer Chat: both run the same flow.

## The Agent Studio view

The **Agent Studio** view shows what the Studio on datalayer.ai shows, as five groups in the Studio's order. A group asks Datalayer when you open it, says _Asking Datalayer…_ meanwhile, and says in one row why when it cannot be read. A click on a row opens its page on datalayer.ai in your browser; the arrow on a group's row opens the group's page.

| Group        | What it lists                                                                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agents**   | The agents you build, each with its state (Draft, Running, Paused, Failed), its last version and whether it is always on. The public demos and the agents shared with you are not listed. |
| **Scenes**   | **My Scenes**, then the **Catalog**'s examples.                                                                                                                                           |
| **Stages**   | **Your Stages**: your agents at an address on Datalayer, live or paused, each opening its Deploy tab; then the public stages **On Datalayer**, which need no account.                     |
| **Battles**  | **Your battles**, then **The catalogue**'s.                                                                                                                                               |
| **Rankings** | Every Battle played in the last 7 days: its plays, and under it each configuration with its win rate, its wins and its plays.                                                             |

Signed out, the catalogues, the public stages and the rankings are still listed; what is yours offers the sign-in. **Refresh Agent Studio** (the view's title) forgets what was read and asks again for the groups that are open. A stage that is live has the chat on its row: it opens the **Datalayer Chat** on that stage, whichever agent was picked before, and says why when the stage cannot be talked to (not always on, its runtime not running). On the **Datalayer: Home** page, the Agent Studio tab shows what the view has read; its refresh reads the five groups.

## What the chat shows

- **Approvals**: when one of its rules says _ask me first_, the request appears in the chat, where you approve or decline it. The editor also shows a notification naming the agent, the action and its class (_execute_, _write_, _delete_…), never what it would run, with **Approve**, **Decline** and **Show**. A decision from the notification is taken only after the chat has shown the request and the approval was read again; one answered elsewhere is said so.
- **Diffs**: what a coding agent changed in a file is drawn in the chat as a diff. **Open in the editor** opens it in the diff view, _before_ and _after_. The editor reviews a diff; it never applies one.
- **Terminals**: what the agent ran is written, as it runs, to a read-only terminal named after the session: the command, its output, its exit.
- **The status bar**: _Datalayer: 2 waiting for you_ while sessions wait on you (click to open the first), _Datalayer: working…_ while a turn runs. A session the chat does not show tells you when its turn finishes, in a notification.
- **What it did**: under the chat, each tool it called, as a line, for example `Support Desk → odoo-accounting: odoo_accounting_aged_balance`.

## Your open file

Only when the agent lets its host pass the page (`deployment.embedded.host.context: [page]` in its agent spec) and a rule lets `host_context` run: when its agent asks, it gets the file open in your editor (its path, language, text up to 20,000 characters, and the selection). Nothing is read before it asks.

## Signed users

An agent that takes only a signed user (`deployment.embedded.host.user: signed`) is opened with a short user token Datalayer signs for you (fifteen minutes). The extension host asks for it with your token and sends it with each run; the sidebar never holds it. Only the deployed version decides: its spec is read from that version (`GET /api/runtimes/v1/agents/<uid>/versions/<n>`), never from one saved since.

## Try an agent while you build it

**Datalayer Agent Studio: Try This Agent** opens the agent of the open agent spec (a `.yaml` declaring `schema: agent/v1`) or `app.py` beside the editor, with hot reload (`agent specs run <file> --web --watch`). A YAML declaring any other schema, the retired `loop.app/v1` among them, is refused: an agent spec declares `schema: agent/v1`. Its Validate and Deploy tabs open in the Studio in the browser from the same menu, once the file is saved as an agent (`agent specs push <file> --agent <uid>`).
