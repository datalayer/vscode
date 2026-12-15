# Agent Ready

Agents now read the web for people. Agent Ready measures how well an AI agent can **find**, **read**, **use** and **pay** a website, scores it out of 100, and says what to fix first. In VS Code the audit runs on your own machine, with the open-source engine: it reads the site's public pages and files, as an agent does. A site on `localhost` is audited like any other.

## Install the engine once

Agent Ready runs through `agent`, the command the extension already uses for local coding agents:

```bash
uv tool install 'agent-runtimes[shield]' --with datalayer_agent_ready
```

`--with` installs the engine in `agent`'s own environment: installed anywhere else, `agent ready` is not found. With the Agent Server too, name both: `--with datalayer_agent_ready --with datalayer_agent_server`.

If `agent` is somewhere the extension does not look, name it in `datalayer.local.agentPath`.

## Audit a website

1. Open the folder the report is to be written in: the source of the website, usually.
2. Run **Datalayer Agent Ready: Audit a Website**, or press **Audit a Website** in the **Agent Ready** view of the Datalayer sidebar.
3. Type the address, for example `https://example.com`.

The engine writes `report.md` and `report.json` under `agent-ready-reports/<domain>/` of the folder. When it is done, a notification says the score, and the score the site would have with an agent server in front of it when that is higher.

An audit you run in a terminal (`agent ready audit https://example.com`) in the same folder shows up in the view too: the view reads the reports, whoever wrote them.

## The Agent Ready view

Each audited website is a row with its score and its grade. Click it to open its report. Under it:

- **With an agent server**: the score once an agent server serves the site, and the points it adds, when it would be higher.
- **Fix first**: the fixes that count most, with the points each adds. One marked _an agent server closes it_ needs no change to your site: see [Agent Server](agent-server.md).
- **Files agents look for**: `llms.txt`, `robots.txt`, the API catalog and the others, each published, drafted or missing, with how many are left to publish.
- **Checks**: the four layers, **Discovery**, **Accessibility**, **Usability** and **Payments**, each with its checks: passed, partial or failed, with its points. Hover a check to read what was found and what to do; the link icon opens the specification it follows.

The view needs no account: everyone who installs the extension has it.

The site with the lowest score is listed first. The engine holds one report per website: an audit replaces the one before.

On a website's row:

- **Audit again** (the icon on the row) after you publish a fix.
- **Write the Fix Prompt** (also the icon on **Fix first**): opens a prompt that tells a coding agent what to fix, most valuable first. Paste it into the Datalayer Chat or any coding agent.
- **Draft the Files Agents Look For** (also the icon on **Files agents look for**): writes drafts of the missing files under `agent-ready-files/<domain>/`. Read each, publish it at its path on your site, then audit again.

## Findings on your files

When the folder is the source of the website, the failed checks are said on the files they are about, in the **Problems** panel and in the editor: `robots.txt`, `llms.txt`, `llms-full.txt`, `sitemap.xml`, `pricing.md` and the files under `.well-known/`. A failed check is an error, a partial one a warning; each says what the engine found and what to do, and links to the specification.

The findings are those of one website: the one named in `datalayer.agentReady.url`, or, when the setting is empty, the only website audited in the folder. They change when you audit again, not as you type: the audit reads the site as it is published.

## Your websites on Datalayer

Signed in, the view has two parts: **This workspace**, the websites audited on this machine, and **On Datalayer**, the websites you follow there (your own first, then those you compare yours with). Each shows its newest score, the score with an agent server, the score it aims for when you set one, and its **past audits**, the newest first, the weekly ones marked.

- The icon on a website's row, or **Datalayer Agent Ready: Audit a Website on Datalayer**, asks Datalayer to audit it now. The row says _auditing…_ until it is done.
- Right-click it and choose **Audit a Website** to audit the same address from this machine instead.

Signed out, the view shows this machine's audits only, and one row offers the sign-in. Nothing is asked of Datalayer until you sign in, and nothing is changed there unless you ask for an audit. Datalayer is read when you sign in and when you refresh the view.

## The score at a glance

The status bar (bottom right) shows the last score, for example _47/100_: the website named in `datalayer.agentReady.url`, else the last one audited. Hover it for the score with an agent server; click it to open the Agent Ready view. The **Datalayer: Home** page shows the same score beside the score with Agent Server.

## Settings

- `datalayer.agentReady.url`: the website this workspace is the source of. Offered when you audit, and the one whose findings are said on your files.
