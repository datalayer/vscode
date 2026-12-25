# Notebooks, documents and runtimes

## Editors

**Jupyter notebooks** (`.ipynb`): full notebook editing, run on Datalayer cloud CPUs or GPUs, local Python kernels (direct ZMQ, no Jupyter server needed) or remote Jupyter servers, switched from the kernel picker.

**Datalayer documents** (`.docs`): a rich-text editor with real-time collaboration, for reports mixing text, images, tables, equations and executable code blocks.

**Decks** (`.deck`) and **spreadsheets** (`.cells`) have editors of their own too: see [Decks, spreadsheets and documents](decks-spreadsheets-documents.md).

All follow your VS Code theme.

## The Datalayer sidebar

- **Home** (**Datalayer: Home**, or _Open Datalayer_ at the top of the sidebar): your sessions, agents, spaces, outline and settings as one page. Signed in, a **Profile** row under _Open Datalayer_ (or **Datalayer: Profile**) opens your profile: your picture, username, display name, initials, origin and identifier, with a button that copies the identifier, the same view as on the web. It is read-only; **Edit on Datalayer** opens your profile settings on the web. Signing out closes it.
- **Spaces**, a group of the **Home** view, under _Open Datalayer_ and your profile: your cloud notebooks and documents, as `datalayer://Space Name/document.ipynb`, and the decks and spreadsheets of your spaces (see [Decks, spreadsheets and documents](decks-spreadsheets-documents.md)). Create, rename and delete them in place; shared spaces included. **Create a Space** and **Refresh Spaces** are on the group's row and in the Home view's title.
- **Agents**: your runtimes and their agents. Create and terminate runtimes; each shows its environment (CPU or GPU, memory), its time left and its health.
- **Outline**: the headings of the open document.
- **Settings**: **Datasources** (Athena, BigQuery, Microsoft Sentinel, Splunk: create, edit from the row or its menu) and **Secrets** (the credentials datasources use).

## Runtimes

- **Auto-connect**: a document connects to an available runtime when it opens (`datalayer.autoConnect.strategies`).
- **On demand**: create a runtime from the kernel picker when you need one.
- **Reuse**: an existing healthy runtime is reused, to save credits.
- **Duration**: 1 to 1,440 minutes (`datalayer.runtime.defaultMinutes`).

Runtimes use credits while they run.

## Questions

**Do I need Python locally?** No. Cloud runtimes run everything. You can still use a local Python or Jupyter environment.

**Can I use it without a Datalayer account?** Yes, for local `.ipynb` files and your own Python or Jupyter environments. Cloud runtimes, spaces, agents and sessions need an account.

**Can I edit cloud documents?** Yes: create, edit and collaborate on notebooks and documents in your spaces.

**GitHub Copilot?** The extension gives Copilot tools to create notebooks and insert cells, for example _"Create a local notebook and add a plot"_.
