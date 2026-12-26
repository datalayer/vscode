# Notebooks, documents and runtimes

## Editors

**Jupyter notebooks** (`.ipynb`): full notebook editing, run on Pyodide, a local Python environment, a Jupyter server or a Datalayer cloud runtime, switched from the kernel picker (see [Kernels](#kernels)).

**Documents** (`.docs`): a rich-text editor with real-time collaboration, for reports mixing text, images, tables, equations and executable code blocks. Its code blocks run on the same kernels.

**Decks** (`.deck`) and **spreadsheets** (`.cells`) have editors of their own too: see [Decks, spreadsheets and documents](decks-spreadsheets-documents.md).

All follow your VS Code theme.

## The Datalayer sidebar

- **Home** (**Datalayer: Home**, or _Open Datalayer_ at the top of the sidebar): your sessions, agents, spaces, outline and settings as one page. Signed in, a **Profile** row under _Open Datalayer_ (or **Datalayer: Profile**) opens your profile: your picture, username, display name, initials, origin and identifier, with a button that copies the identifier, the same view as on the web. It is read-only; **Edit on Datalayer** opens your profile settings on the web. Signing out closes it.
- **Spaces**, a group of the **Home** view, under _Open Datalayer_ and your profile: your cloud notebooks and documents, as `datalayer://Space Name/document.ipynb`, and the decks and spreadsheets of your spaces (see [Decks, spreadsheets and documents](decks-spreadsheets-documents.md)). Create, rename and delete them in place; shared spaces included. **Create a Space** and **Refresh Spaces** are on the group's row and in the Home view's title.
- **Agents**: your runtimes and their agents. Create and terminate runtimes; each shows its environment (CPU or GPU, memory), its time left and its health.
- **Outline**: the headings of the open document.
- **Settings**: **Datasources** (Athena, BigQuery, Microsoft Sentinel, Splunk: create, edit from the row or its menu) and **Secrets** (the credentials datasources use).

## Kernels

A notebook, local or of a space, and a document's code blocks run on the kernel you pick. The kernel picker, in the editor's toolbar, offers:

- **Pyodide**: Python running in the editor itself, with nothing to install and no account. It is the kernel a notebook or a document connects to when it opens, unless `datalayer.autoConnect.strategies` says otherwise. It needs the network: Pyodide (`datalayer.pyodide.version`) is downloaded from cdn.jsdelivr.net when it starts, IPython and nbformat are installed from there and from PyPI, and a package your code imports is downloaded when it is first imported. Without the network it does not start: pick a Python environment.
- **Python Environments…**: a Python of this machine, found by the Python extension. Its kernel is started by the extension (`ipykernel` must be installed in it; no Jupyter server is needed) and runs in the notebook's folder.
- **Existing Jupyter Server…**: a Jupyter server you name by its URL with its token, as `jupyter server list` prints it (`http://localhost:8888/?token=…`). An address copied from JupyterLab in the browser (`…/lab/tree/a.ipynb?token=…`) is taken too: the server it belongs to is found. The notebook connects to a kernel the server already runs, or to the default kernel the server is asked to start when it runs none. A server that is not reached or refuses the token is said at once, and the notebook keeps the kernel it had. Leaving it (_Terminate Runtime_ in the picker) disconnects: the server and its kernel keep running.
- **Datalayer Platform**: a cloud runtime, CPU or GPU; you sign in when you are not. See below.

The local runtime (`agent run local:`, which the extension starts for a coding agent's session) is not a kernel: it serves no Jupyter kernels.

## Runtimes

- **Auto-connect**: `datalayer.autoConnect.strategies` can connect a notebook or a document to an available runtime when it opens (`["Active Runtime", "Pyodide"]`).
- **On demand**: create a runtime from the kernel picker when you need one.
- **Reuse**: an existing healthy runtime is reused, to save credits.
- **Duration**: 1 to 1,440 minutes (`datalayer.runtime.defaultMinutes`).

Runtimes use credits while they run.

## Questions

**Do I need Python locally?** No. Pyodide and cloud runtimes run everything. You can still use a local Python environment or a Jupyter server.

**Can I use it without a Datalayer account?** Yes, for local `.ipynb`, `.docs`, `.deck` and `.cells` files, on Pyodide, your own Python environments and Jupyter servers. Cloud runtimes, spaces, agents and sessions need an account.

**Can I edit cloud documents?** Yes: create, edit and collaborate on the notebooks, documents, decks and spreadsheets of your spaces.

**How do I put a local file in a space?** Right-click a `.ipynb`, `.docs`, `.deck` or `.cells` file in the Explorer: **Copy to a Datalayer Space** copies it to your default space, under the file's name. The local file stays.

**GitHub Copilot?** The extension gives Copilot tools to create notebooks and insert cells, for example _"Create a local notebook and add a plot"_.
