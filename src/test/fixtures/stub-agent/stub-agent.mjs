// A stand-in for `agent` in the extension-host suite: no
// Python, no model, no key. It answers `--version`, serves a local runtime
// (`run local:`, the only run it knows: a bare `run` is a runtime on
// Datalayer, refused here) with the routes the
// extension calls — the harness catalogue, the agent configured and listed
// with its ULID, a session of it opened and listed under that ULID
// (`/api/v1/agents/<AGENT_ULID>/sessions`) — and serves an agent's page (`specs run
// --web`), printing the lines the real command prints. Like agent-runtimes, it
// runs `agent/v1` specs only: configure refuses any other schema (the retired
// `loop.app/v1` among them) with a 422, and `specs run` refuses such a file. Its approvals
// websocket (`/api/v1/tool-approvals/ws`) raises one approval for each
// session opened and takes the decision as the real one does
// (`agent.snapshot` / `tool_approval_decision`); a session is
// described and its messages read by uid. Nothing else; a request
// it does not know is a 404.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

// Above any floor the extension asks for: the suite does not follow each bump.
const VERSION = "99.0.0";
// The ULID of the stub's one agent, `default`, under which its sessions are addressed.
const AGENT_UID = "01J0STVB0000000000000000AA";
const args = process.argv.slice(2);
// The one spec schema agent-runtimes runs (agentspecs' `parse_agent`).
const AGENT_SCHEMA = "agent/v1";
const schemaRefusal = (schema) =>
  `An agent spec declares \`schema: ${AGENT_SCHEMA}\`${schema ? `, not ${schema}` : ""}.`;

const CATALOGUE = {
  harnesses: [
    {
      id: "claude-code",
      name: "Claude Code",
      acp: {
        command: "npx",
        args: ["-y", "@agentclientprotocol/claude-agent-acp@0.91.0"],
        load_session: true,
        modes: ["default", "plan"],
      },
      requires: { secrets: ["ANTHROPIC_API_KEY"], binaries: ["node", "git"] },
      terms: {
        served_to_third_parties: "api_key_only",
        licence:
          "Apache-2.0 (adapter); Anthropic Commercial Terms of Service (the agent)",
      },
      registered: {
        adapter: "@agentclientprotocol/claude-agent-acp",
        version: "0.91.0",
        credential: "ANTHROPIC_API_KEY",
        binaries: "Node 22, git",
      },
      capabilities: {
        resume: "load",
        fork_history: "replay",
        interrupt: true,
        steering: false,
        images: true,
        compaction: "own",
      },
      instructions_file: "CLAUDE.md",
    },
    {
      id: "fake",
      name: "Fake harness",
      acp: {
        command: "python3",
        args: ["acp_fake_agent.py"],
        load_session: false,
        modes: [],
      },
      requires: { secrets: [], binaries: [] },
      terms: { served_to_third_parties: "permitted", licence: "BSD-3-Clause" },
      registered: {
        adapter: "",
        version: "",
        credential: "none",
        binaries: "",
      },
      capabilities: {
        resume: "replay",
        fork_history: "replay",
        interrupt: true,
        steering: false,
        images: false,
        compaction: "none",
      },
      instructions_file: "AGENTS.md",
    },
  ],
};

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );
}

function body(request) {
  return new Promise((resolve) => {
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => resolve(text));
  });
}

if (args[0] === "--version") {
  console.log(`agent_runtimes: ${VERSION}`);
  process.exit(0);
}

if (args[0] === "run" && args[1] !== "local:") {
  console.error(
    `✗ The stub agent serves on this machine with \`run local:\` only, not: ${args.join(" ")}`,
  );
  process.exit(2);
}

if (args[0] === "run") {
  const sessions = [];
  let configured = null;
  // The approvals, as the runtime's websocket lists them: one raised per
  // session opened (`git push` of the fake harness), pending until decided.
  const approvals = [];
  const decisions = [];
  const sockets = new Set();
  const snapshot = () => ({
    version: "1.0",
    type: "agent.snapshot",
    agentId: "default",
    payload: {
      agentId: "default",
      approvals: approvals.map((approval) => ({ ...approval })),
      pendingApprovalCount: approvals.filter(
        (approval) => approval.status === "pending",
      ).length,
    },
  });
  const pushSnapshot = () => {
    const message = JSON.stringify(snapshot());
    for (const socket of sockets)
      if (socket.readyState === 1) socket.send(message);
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const json = (status, value) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(value));
    };
    // Where the runtime answers it (routes/health.py, at the root): the
    // extension waits on it before it lists or opens anything.
    if (request.method === "GET" && url.pathname === "/health")
      return json(200, {
        status: "healthy",
        service: "agent-runtimes",
        version: VERSION,
      });
    if (request.method === "GET" && url.pathname === "/api/v1/harnesses")
      return json(200, CATALOGUE);
    if (request.method === "GET" && url.pathname === "/api/v1/runtime-agents")
      return json(200, {
        agents: configured
          ? [
              {
                id: "default",
                agent_uid: AGENT_UID,
                agent_spec_id: configured.id,
              },
            ]
          : [],
      });
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/agents/configure"
    ) {
      const asked = JSON.parse(await body(request));
      if (!asked.agentspec || asked.agentspec.schema !== AGENT_SCHEMA)
        return json(422, {
          detail: {
            problems: [schemaRefusal(asked.agentspec?.schema ?? "")],
          },
        });
      if (!asked.agentspec.id)
        return json(422, {
          detail: { problems: ["The agent spec names no id."] },
        });
      configured = asked.agentspec;
      return json(200, {
        agentspec: { id: configured.id, name: configured.name },
      });
    }
    const sessionsOf = url.pathname.match(
      /^\/api\/v1\/agents\/([0-9A-Z]{26})\/sessions(?:\/([0-9A-Z]{26})(\/messages)?)?$/,
    );
    if (sessionsOf && (!configured || sessionsOf[1] !== AGENT_UID))
      return json(404, {
        detail: `There is no agent ${sessionsOf[1]} on this runtime.`,
      });
    if (request.method === "POST" && sessionsOf && !sessionsOf[2]) {
      const asked = JSON.parse(await body(request));
      if (!/^[0-9A-Z]{26}$/.test(asked.session_uid ?? ""))
        return json(422, {
          detail: "The stub opens a session under the ULID its caller names.",
        });
      const uid = asked.session_uid;
      const session = {
        address: `${AGENT_UID}:${uid}`,
        agent_uid: AGENT_UID,
        session_uid: uid,
        uid,
        locality: "local",
        state: "open",
        turn: "idle",
        agent: "default",
        agent_spec_id: configured.id,
        title: asked.title || configured.name || "",
        turns: 0,
        held: true,
      };
      sessions.push(session);
      approvals.push({
        id: `approval-${uid}`,
        agent_id: "default",
        tool_name: "Run git push",
        tool_call_id: `call-${uid}`,
        tool_args: { command: "git push", _class: "execute" },
        status: "pending",
        created_at: new Date().toISOString(),
      });
      pushSnapshot();
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(
        `data: ${JSON.stringify({ type: "CUSTOM", name: "agent.session", value: session })}\n\n`,
      );
      // A silent opening still ends its run, as the runtime's does.
      response.write(
        `data: ${JSON.stringify({ type: "RUN_FINISHED", threadId: uid, runId: uid })}\n\n`,
      );
      response.end();
      return;
    }
    if (request.method === "GET" && sessionsOf && !sessionsOf[2])
      return json(200, { sessions });
    if (request.method === "GET" && sessionsOf) {
      const session = sessions.find(
        (candidate) => candidate.uid === sessionsOf[2],
      );
      if (!session)
        return json(404, {
          detail: `There is no session ${sessionsOf[2]} here.`,
        });
      if (sessionsOf[3])
        return json(200, {
          messages: [
            {
              id: `${session.uid}-u1`,
              role: "user",
              content: "Hello from the stub",
            },
            {
              id: `${session.uid}-a1`,
              role: "assistant",
              content: "The stub answers.",
            },
          ],
        });
      return json(200, session);
    }
    if (request.method === "GET" && url.pathname === "/stub/decisions")
      return json(200, { decisions });
    json(404, {
      detail: `The stub agent does not serve ${request.method} ${url.pathname}.`,
    });
  });
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname !== "/api/v1/tool-approvals/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      sockets.add(ws);
      ws.send(JSON.stringify(snapshot()));
      ws.on("message", (raw) => {
        let message;
        try {
          message = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (
          message.type === "tool_approval_decision" &&
          typeof message.approvalId === "string" &&
          typeof message.approved === "boolean"
        ) {
          const approval = approvals.find(
            (candidate) => candidate.id === message.approvalId,
          );
          if (approval && approval.status === "pending") {
            approval.status = message.approved ? "approved" : "rejected";
            decisions.push({
              approvalId: message.approvalId,
              approved: message.approved,
            });
          }
          pushSnapshot();
        } else if (message.type === "request_snapshot") {
          ws.send(JSON.stringify(snapshot()));
        }
      });
      ws.on("close", () => sockets.delete(ws));
    });
  });
  const port = await listen(server);
  console.log(`Auto-selected free port ${port}`);
  console.log(
    `Uvicorn running on http://127.0.0.1:${port} (Press CTRL+C to quit)`,
  );
  process.on("SIGTERM", () => process.exit(0));
} else if (args[0] === "specs" && args[1] === "run") {
  const file = args[2];
  const web = args.includes("--web");
  if (!web) {
    console.log("✗ The stub agent serves an agent with --web only.");
    process.exit(1);
  }
  if (/\.ya?ml$/i.test(file)) {
    const schema =
      readFileSync(file, "utf8").match(/^\s*schema:\s*["']?([^"'\s]+)/m)?.[1] ??
      "";
    if (schema !== AGENT_SCHEMA) {
      console.log(`✗ ${schemaRefusal(schema)}`);
      process.exit(1);
    }
  }
  const portIndex = args.indexOf("--port");
  const asked = portIndex >= 0 ? Number(args[portIndex + 1]) : 0;
  const name = file.split(/[\\/]/).pop();
  const server = createServer((request, response) => {
    if (request.url === "/app") {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(
        `<!DOCTYPE html><html><body><h1>${name}</h1><p>served by the stub agent</p></body></html>`,
      );
      return;
    }
    response.writeHead(302, { Location: "/app" });
    response.end();
  });
  const port = await new Promise((resolve) =>
    server.listen(asked, "127.0.0.1", () => resolve(server.address().port)),
  );
  console.log(
    `🧪  ${name} is served on this machine at http://127.0.0.1:${port}/app${args.includes("--watch") ? `, reloaded when a file of ${process.cwd()} changes` : ""}. Ctrl-C stops it.`,
  );
  process.on("SIGTERM", () => process.exit(0));
} else {
  console.error(
    `The stub agent knows --version, run local: and specs run --web; not: ${args.join(" ")}`,
  );
  process.exit(2);
}
