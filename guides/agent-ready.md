# Agent Ready

Agents now read the web for people. Agent Ready measures how well an AI agent can **find**, **read**, **use** and **pay** a website, scores it out of 100, and says what to fix first. In VS Code the audit runs on your own machine, with the open-source engine: it reads the site's public pages and files, as an agent does. A site on `localhost` is audited like any other.

## Install the engine once

Agent Ready runs through `agent`, the command the extension already uses for local coding agents:

```bash
uv tool install 'agent-runtimes[shield]'
pip install datalayer_agent_ready
```

If `agent` is somewhere the extension does not look, name it in `datalayer.local.agentPath`.

## Audit a website

1. Open the folder the report is to be written in: the source of the website, usually.
2. Run **Datalayer: Audit a Website (Agent Ready)**, or press **Audit a Website** in the **Agent Ready** view of the Datalayer sidebar.
3. Type the address, for example `https://example.com`.

The engine writes `report.md` and `report.json` under `agent-ready-reports/<domain>/` of the folder. When it is done, a notification says the score, and the score the site would have with an agent server in front of it when that is higher.

An audit you run in a terminal (`agent ready audit https://example.com`) in the same folder shows up in the view too: the view reads the reports, whoever wrote them.

## The Agent Ready view

Each audited website is a row with its score and its grade. Click it to open its report. Under it:

- **With an agent server**: the score once an agent server serves the site, when it would be higher.
- **Fix first**: the fixes that count most, with the points each adds. One marked _an agent server closes it_ needs no change to your site: see [Agent Server](agent-server.md).
- **Discovery**, **Accessibility**, **Usability**, **Payments**: the four layers, each with its checks: passed, partial or failed, with its points. Hover a check to read what was found and what to do; the link icon opens the specification it follows.
- **Files agents look for**: `llms.txt`, `robots.txt`, the API catalog and the others, each published, drafted or missing.

The site with the lowest score is listed first. The engine holds one report per website: an audit replaces the one before.

On a website's row:

- **Audit again** (the icon on the row) after you publish a fix.
- **Write the Prompt That Fixes the Website**: opens a prompt that tells a coding agent what to fix, most valuable first. Paste it into the Datalayer Chat or any coding agent.
- **Draft the Files Agents Look For**: writes drafts of the missing files under `agent-ready-files/<domain>/`. Read each, publish it at its path on your site, then audit again.

## Findings on your files

When the folder is the source of the website, the failed checks are said on the files they are about, in the **Problems** panel and in the editor: `robots.txt`, `llms.txt`, `llms-full.txt`, `sitemap.xml`, `pricing.md` and the files under `.well-known/`. A failed check is an error, a partial one a warning; each says what the engine found and what to do, and links to the specification.

The findings are those of one website: the one named in `datalayer.agentReady.url`, or, when the setting is empty, the only website audited in the folder. They change when you audit again, not as you type: the audit reads the site as it is published.

## Settings

- `datalayer.agentReady.url`: the website this workspace is the source of. Offered when you audit, and the one whose findings are said on your files.
