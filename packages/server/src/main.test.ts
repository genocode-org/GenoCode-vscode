// Runs the built server (dist/main.js) as an editor would, over stdio.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url));

/** A minimal LSP client: numbered requests, and every message the server sends. */
class Client {
  private buffer = Buffer.alloc(0);
  private next = 1;
  private readonly waiting: { test: (m: Message) => boolean; resolve: (m: Message) => void }[] = [];
  readonly received: Message[] = [];

  constructor(private readonly server: ChildProcess) {
    server.stdout!.on("data", (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      for (;;) {
        const end = this.buffer.indexOf("\r\n\r\n");
        if (end < 0) return;
        const length = Number(
          /Content-Length: (\d+)/.exec(this.buffer.subarray(0, end).toString())![1],
        );
        if (this.buffer.length < end + 4 + length) return;
        const message = JSON.parse(
          this.buffer.subarray(end + 4, end + 4 + length).toString(),
        ) as Message;
        this.buffer = this.buffer.subarray(end + 4 + length);
        this.received.push(message);
        // The server asks the editor to change files: it agrees, as an editor would.
        if (message.method === "workspace/applyEdit" && message.id !== undefined) {
          this.send({ id: message.id, result: { applied: true } });
        }
        const i = this.waiting.findIndex((w) => w.test(message));
        if (i >= 0) this.waiting.splice(i, 1)[0]!.resolve(message);
      }
    });
  }

  send(message: object): void {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message });
    this.server.stdin!.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  }

  wait(test: (m: Message) => boolean): Promise<Message> {
    const found = this.received.find(test);
    if (found) return Promise.resolve(found);
    return new Promise((resolve) => this.waiting.push({ test, resolve }));
  }

  async request(method: string, params: object): Promise<unknown> {
    const id = this.next++;
    this.send({ id, method, params });
    return (await this.wait((m) => m.id === id)).result;
  }
}

interface Message {
  id?: number;
  method?: string;
  params?: { uri?: string; diagnostics?: { message: string }[]; message?: string };
  result?: unknown;
}

const URI = "file:///Bad.genie";
let server: ChildProcess;
let client: Client;

beforeAll(async () => {
  server = spawn(process.execPath, [MAIN, "--stdio"], { stdio: ["pipe", "pipe", "inherit"] });
  client = new Client(server);
  await client.request("initialize", { processId: null, rootUri: null, capabilities: {} });
  client.send({ method: "initialized", params: {} });
});

afterAll(() => {
  server.kill();
});

describe("the language server", () => {
  it("reports errors in an opened file", async () => {
    client.send({
      method: "textDocument/didOpen",
      params: {
        textDocument: {
          uri: URI,
          languageId: "genocode",
          version: 1,
          text: "creature Bad\n\nforward nowhere\n",
        },
      },
    });
    const published = await client.wait(
      (m) => m.method === "textDocument/publishDiagnostics" && m.params?.uri === URI,
    );
    expect(published.params?.diagnostics?.[0]?.message).toMatch(/nowhere/);
  });

  it("answers hover and formatting requests", async () => {
    const hover = (await client.request("textDocument/hover", {
      textDocument: { uri: URI },
      position: { line: 2, character: 2 },
    })) as { contents: { value: string } };
    expect(hover.contents.value).toContain("forward");

    client.send({
      method: "textDocument/didChange",
      params: {
        textDocument: { uri: URI, version: 2 },
        contentChanges: [{ text: "creature Good\n\nforward   1\n" }],
      },
    });
    const edits = await client.request("textDocument/formatting", {
      textDocument: { uri: URI },
      options: { tabSize: 2, insertSpaces: true },
    });
    expect(edits).toEqual([
      {
        range: { start: { line: 0, character: 0 }, end: { line: 3, character: 0 } },
        newText: "creature Good\n\nforward 1\n",
      },
    ]);
  });

  it("follows edits made in place", async () => {
    // A line added above the code moves everything after it.
    client.send({
      method: "textDocument/didChange",
      params: {
        textDocument: { uri: URI, version: 3 },
        contentChanges: [
          {
            range: { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } },
            text: "let n = floor(nothing)\n",
          },
        ],
      },
    });
    const published = await client.wait(
      (m) =>
        m.method === "textDocument/publishDiagnostics" &&
        m.params?.uri === URI &&
        (m.params.diagnostics ?? []).some((d) => /nothing/.test(d.message)),
    );
    expect(published.params?.diagnostics?.length).toBe(1);
    const hover = (await client.request("textDocument/hover", {
      textDocument: { uri: URI },
      position: { line: 3, character: 2 },
    })) as { contents: { value: string } };
    expect(hover.contents.value).toContain("forward");
    const floor = (await client.request("textDocument/hover", {
      textDocument: { uri: URI },
      position: { line: 1, character: 9 },
    })) as { contents: { value: string } };
    expect(floor.contents.value).toContain("floor(x)");
  });

  it("keeps the old version of a kit item another file uses, when the kit is saved", async () => {
    const folder = mkdtempSync(join(tmpdir(), "genocode-kits-"));
    try {
      const sea = "kit Sea\n\npart fin() {\n  lay { grow 1 }\n}\n";
      const squid = "creature Squid\n\nuse Sea\n\nfin()\n";
      writeFileSync(join(folder, "Sea.genie"), sea);
      writeFileSync(join(folder, "Squid.genie"), squid);
      const uri = pathToFileURL(join(folder, "Sea.genie")).href;
      const changed = sea.replace("grow 1", "grow 2");
      client.send({
        method: "textDocument/didOpen",
        params: { textDocument: { uri, languageId: "genocode", version: 1, text: changed } },
      });
      const edits = (await client.request("textDocument/willSaveWaitUntil", {
        textDocument: { uri },
        reason: 1,
      })) as { newText: string }[];
      expect(edits).toHaveLength(1);
      const saved = TextDocument.applyEdits(
        TextDocument.create(uri, "genocode", 1, changed),
        edits as never,
      );
      expect(saved).toBe(
        "kit Sea\n\npart fin() {\n  lay { grow 1 }\n}\n\npart fin() version 2 {\n  lay { grow 2 }\n}\n",
      );
      // Squid named no version: it now names the one it used, which the kit keeps.
      expect(readFileSync(join(folder, "Squid.genie"), "utf8")).toBe(
        "creature Squid\n\nuse Sea fin 1\n\nfin()\n",
      );
      const told = await client.wait((m) => m.method === "window/showMessageRequest");
      expect(told.params?.message).toBe(
        "Squid uses the old fin, so the kit keeps it as it was: your new fin is saved as version 2. New creatures get the newest.",
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("puts a creature's part in a new kit beside it", async () => {
    const folder = mkdtempSync(join(tmpdir(), "genocode-put-"));
    try {
      const squid =
        "creature Squid\n\ntentacle(3)\n\npart tentacle(n) {\n  repeat n {\n    forward 1\n    lay\n  }\n}\n";
      writeFileSync(join(folder, "Squid.genie"), squid);
      const uri = pathToFileURL(join(folder, "Squid.genie")).href;
      client.send({
        method: "textDocument/didOpen",
        params: { textDocument: { uri, languageId: "genocode", version: 1, text: squid } },
      });
      const actions = (await client.request("textDocument/codeAction", {
        textDocument: { uri },
        range: { start: { line: 5, character: 2 }, end: { line: 5, character: 2 } },
        context: { diagnostics: [] },
      })) as { title: string }[];
      expect(actions.map((a) => a.title)).toContain("Put tentacle in a kit…");
      const result = await client.request("workspace/executeCommand", {
        command: "genocode.moveToKit",
        arguments: [uri, "tentacle", "Sea"],
      });
      expect(result).toEqual({ kitUri: pathToFileURL(join(folder, "Sea.genie")).href });
      expect(readFileSync(join(folder, "Sea.genie"), "utf8")).toBe(
        "kit Sea\n\npart tentacle(n) {\n  repeat n {\n    forward 1\n    lay\n  }\n}\n",
      );
      const edit = await client.wait((m) => m.method === "workspace/applyEdit");
      const changes = (edit.params as unknown as { edit: { changes: Record<string, unknown[]> } })
        .edit.changes[uri]!;
      const after = TextDocument.applyEdits(
        TextDocument.create(uri, "genocode", 1, squid),
        changes as never,
      );
      expect(after).toBe("creature Squid\n\nuse Sea\n\ntentacle(3)\n");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
