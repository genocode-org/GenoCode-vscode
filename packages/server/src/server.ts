// The language server: answers an editor's questions about the .genie files it has open.

import {
  CodeActionKind,
  createConnection,
  ErrorCodes,
  ProposedFeatures,
  ResponseError,
  TextDocuments,
  TextDocumentSyncKind,
  type Connection,
} from "vscode-languageserver/node";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { moveToKit } from "@genocode/core";
import {
  checkDocument,
  colourChoices,
  colours,
  completions,
  definition,
  diagnostics,
  foldingRanges,
  formatting,
  highlights,
  hover,
  kitUris,
  MOVE_TO_KIT,
  newerDiagnostics,
  newKitUri,
  putInKitActions,
  references,
  renameTarget,
  renaming,
  savingText,
  smallestEdit,
  symbols,
  updateActions,
  type Checked,
  type KitUser,
} from "./service.js";

/** Starts a server on the connection the editor asked for (`--stdio`, `--node-ipc` or a socket). */
export function startServer(connection: Connection = createConnection(ProposedFeatures.all)): void {
  const documents = new TextDocuments(TextDocument);
  // The last check of each open file and the version it was of, so hover and completion don't
  // check it again. The version is kept apart because edits change the document in place.
  const checked = new Map<string, { version: number; checked: Checked }>();

  const checkedOf = (uri: string): Checked | undefined => {
    const document = documents.get(uri);
    if (!document) return undefined;
    const last = checked.get(uri);
    if (last && last.version === document.version) return last.checked;
    const next = checkDocument(document, (name) => kitText(uri, name));
    checked.set(uri, { version: document.version, checked: next });
    return next;
  };

  /** The kit `name` as the file at `uri` finds it: an open file's text first, else the disk's. */
  const kitText = (uri: string, name: string): string | undefined => {
    for (const at of kitUris(uri, name)) {
      const open = documents.get(at);
      if (open) return open.getText();
      try {
        if (at.startsWith("file:")) return readFileSync(fileURLToPath(at), "utf8");
      } catch {
        // not there: try the next place
      }
    }
    return undefined;
  };

  /** The checker's errors and warnings, and notes on kits with newer versions. */
  const allDiagnostics = (c: Checked) => [...diagnostics(c), ...newerDiagnostics(c)];

  /** A file's text: open in the editor, else on disk. */
  const textAt = (uri: string): string | undefined => {
    const open = documents.get(uri);
    if (open) return open.getText();
    try {
      return uri.startsWith("file:") ? readFileSync(fileURLToPath(uri), "utf8") : undefined;
    } catch {
      return undefined;
    }
  };
  const exists = (uri: string) =>
    documents.get(uri) !== undefined || (uri.startsWith("file:") && existsSync(fileURLToPath(uri)));

  /**
   * The files that use the kit at `kitUri`: those beside it, and beside its `kits` folder, that
   * find this very file when they look for `name`. They see the kit as `before`.
   */
  const usersOf = (kitUri: string, name: string, before: string): KitUser[] => {
    const folders = [new URL(".", kitUri)];
    if (folders[0]!.pathname.endsWith("/kits/")) folders.push(new URL("..", folders[0]!));
    const users: KitUser[] = [];
    for (const folder of folders) {
      let files: string[];
      try {
        files = readdirSync(fileURLToPath(folder)).filter((f) => f.endsWith(".genie"));
      } catch {
        continue;
      }
      for (const f of files) {
        const uri = new URL(encodeURIComponent(f), folder).href;
        if (uri === kitUri) continue;
        const text = textAt(uri);
        if (text === undefined || !new RegExp(`\\buse\\s+${name}\\b`).test(text)) continue;
        if (kitUris(uri, name).find(exists) !== kitUri) continue;
        users.push({ uri, text, kits: (n) => (n === name ? before : kitText(uri, n)) });
      }
    }
    return users;
  };

  /** The kits a file can find: `.genie` files that start with `kit`, beside it or in its `kits` folder. */
  const kitsNear = (uri: string): string[] => {
    const names = new Set<string>();
    for (const folder of [new URL(".", uri), new URL("kits/", uri)]) {
      let files: string[];
      try {
        files = readdirSync(fileURLToPath(folder)).filter((f) => f.endsWith(".genie"));
      } catch {
        continue;
      }
      for (const f of files) {
        const text = textAt(new URL(encodeURIComponent(f), folder).href);
        if (text !== undefined && /^\s*kit\s/.test(text)) names.add(f.replace(/\.genie$/, ""));
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  };

  /**
   * Puts the creature's part `item` in the kit `name`: found where the creature would look, or
   * new beside it (in its `kits` folder if it has one). The kit is written, the creature edited.
   */
  const putInKit = async (
    uri: string,
    item: string,
    name: string,
  ): Promise<{ kitUri: string } | { problem: string }> => {
    const c = checkedOf(uri);
    if (!c || !uri.startsWith("file:")) return { problem: "Save the creature as a file first." };
    const found = kitUris(uri, name).find(exists);
    let kitsFolder = false;
    try {
      kitsFolder = statSync(fileURLToPath(new URL("kits/", uri))).isDirectory();
    } catch {
      kitsFolder = false;
    }
    const kitUri = found ?? newKitUri(uri, name, kitsFolder);
    const kitBefore = found ? textAt(found) : undefined;
    if (kitBefore !== undefined && !/^\s*kit\s/.test(kitBefore)) {
      return { problem: `${name}.genie isn't a kit. Pick another name.` };
    }
    const moved = moveToKit(c.program, item, name, kitBefore, (n) => kitText(uri, n));
    if ("problem" in moved) return moved;
    const openKit = documents.get(kitUri);
    if (openKit) {
      await connection.workspace.applyEdit({
        changes: { [kitUri]: smallestEdit(openKit, moved.kit) },
      });
    } else {
      writeFileSync(fileURLToPath(kitUri), moved.kit);
    }
    await connection.workspace.applyEdit({
      changes: { [uri]: smallestEdit(c.document, moved.text) },
    });
    return { kitUri };
  };

  connection.onExecuteCommand(async ({ command, arguments: args }) => {
    if (command !== MOVE_TO_KIT || !args) return undefined;
    const [uri, item, name] = args as [string, string, string];
    return putInKit(uri, item, name);
  });

  connection.onInitialize(() => ({
    capabilities: {
      executeCommandProvider: { commands: [MOVE_TO_KIT] },
      textDocumentSync: {
        openClose: true,
        change: TextDocumentSyncKind.Incremental,
        willSaveWaitUntil: true,
      },
      codeActionProvider: {
        codeActionKinds: [CodeActionKind.QuickFix, CodeActionKind.RefactorMove],
      },
      hoverProvider: true,
      completionProvider: { triggerCharacters: ["."] },
      documentFormattingProvider: true,
      documentSymbolProvider: { label: "GenoCode" },
      foldingRangeProvider: true,
      definitionProvider: true,
      referencesProvider: true,
      documentHighlightProvider: true,
      renameProvider: { prepareProvider: true },
      colorProvider: true,
    },
    serverInfo: { name: "GenoCode" },
  }));

  documents.onDidChangeContent(({ document }) => {
    const c = checkedOf(document.uri);
    if (c) void connection.sendDiagnostics({ uri: document.uri, diagnostics: allDiagnostics(c) });
    // A kit that changed changes the files that use it: check the other open files again.
    if (c?.program.file.kind !== "kit") return;
    for (const other of documents.all()) {
      if (other.uri === document.uri) continue;
      checked.delete(other.uri);
      const again = checkedOf(other.uri);
      if (again)
        void connection.sendDiagnostics({ uri: other.uri, diagnostics: allDiagnostics(again) });
    }
  });
  documents.onDidClose(({ document }) => {
    checked.delete(document.uri);
    void connection.sendDiagnostics({ uri: document.uri, diagnostics: [] });
  });

  connection.onHover(({ textDocument, position }) => {
    const c = checkedOf(textDocument.uri);
    return c ? hover(c, position) : null;
  });
  connection.onCompletion(({ textDocument, position }) => {
    const c = checkedOf(textDocument.uri);
    return c ? completions(c, position) : [];
  });
  connection.onDocumentFormatting(({ textDocument }) => {
    const document = documents.get(textDocument.uri);
    if (!document) return null;
    const edits = formatting(document);
    if (edits) return edits;
    void connection.window.showWarningMessage(
      "This file has errors, so it can't be formatted. Fix them first.",
    );
    return null;
  });
  connection.onDocumentSymbol(({ textDocument }) => {
    const c = checkedOf(textDocument.uri);
    return c ? symbols(c) : null;
  });
  connection.onFoldingRanges(({ textDocument }) => {
    const document = documents.get(textDocument.uri);
    return document ? foldingRanges(document) : null;
  });

  connection.onDefinition(({ textDocument, position }) => {
    const c = checkedOf(textDocument.uri);
    return c ? definition(c, position) : null;
  });
  connection.onReferences(({ textDocument, position, context }) => {
    const c = checkedOf(textDocument.uri);
    return c ? references(c, position, context.includeDeclaration) : [];
  });
  connection.onDocumentHighlight(({ textDocument, position }) => {
    const c = checkedOf(textDocument.uri);
    return c ? highlights(c, position) : [];
  });
  connection.onPrepareRename(({ textDocument, position }) => {
    const c = checkedOf(textDocument.uri);
    const target = c && renameTarget(c, position);
    if (!target) {
      throw new ResponseError(
        ErrorCodes.InvalidRequest,
        "Only genes, parts, functions and variables can be renamed.",
      );
    }
    return target;
  });
  connection.onRenameRequest(async ({ textDocument, position, newName }) => {
    const c = checkedOf(textDocument.uri);
    if (!c) return null;
    const result = renaming(c, position, newName);
    if ("error" in result) throw new ResponseError(ErrorCodes.InvalidRequest, result.error);
    if (result.warning) {
      const go = "Rename anyway";
      const answer = await connection.window.showWarningMessage(result.warning, { title: go });
      if (answer?.title !== go) return null;
    }
    return { changes: { [textDocument.uri]: result.edits } };
  });

  // Saving writes versions on `use` lines, and a kit keeps the old versions other files use.
  documents.onWillSaveWaitUntil(({ document }) => {
    const c = checkedOf(document.uri);
    if (!c) return [];
    const file = c.program.file;
    let kit: { name: string; before: string; users: KitUser[] } | undefined;
    if (file.kind === "kit" && document.uri.startsWith("file:")) {
      let before: string | undefined;
      try {
        before = readFileSync(fileURLToPath(document.uri), "utf8");
      } catch {
        before = undefined;
      }
      if (before !== undefined && before !== document.getText()) {
        kit = { name: file.name, before, users: usersOf(document.uri, file.name, before) };
      }
    }
    const saving = savingText(document.getText(), (n) => kitText(document.uri, n), kit);
    // Files that didn't name their versions yet get them, from the kit as it was.
    for (const p of saving.pinned) {
      const open = documents.get(p.uri);
      if (open) {
        void connection.workspace.applyEdit({ changes: { [p.uri]: smallestEdit(open, p.text) } });
      } else {
        try {
          writeFileSync(fileURLToPath(p.uri), p.text);
        } catch {
          // can't be written: it keeps working until the kit's next change
        }
      }
    }
    if (saving.kept.length > 0) {
      const who = saving.keptFor.map((u) =>
        decodeURIComponent(
          u
            .split("/")
            .pop()!
            .replace(/\.genie$/, ""),
        ),
      );
      const names = [...new Set(saving.kept.map((k) => k.name))].join(", ");
      void connection.window.showInformationMessage(
        `${who.join(", ")} ${who.length === 1 ? "uses" : "use"} the old ${names}, so the kit keeps ${saving.kept.length === 1 ? "it" : "them"} as ${saving.kept.length === 1 ? "it was" : "they were"}: ${saving.kept.map((k) => (k.becomes === undefined ? `${k.name} stays in the kit` : `your new ${k.name} is saved as version ${k.becomes}`)).join(", ")}. New creatures get the newest.`,
      );
    }
    return smallestEdit(document, saving.text);
  });

  connection.onCodeAction(({ textDocument, range }) => {
    const c = checkedOf(textDocument.uri);
    if (!c) return [];
    return [
      ...updateActions(c, range, (n) => kitText(textDocument.uri, n)),
      ...putInKitActions(c, range, kitsNear(textDocument.uri)),
    ];
  });

  connection.onDocumentColor(({ textDocument }) => {
    const document = documents.get(textDocument.uri);
    return document ? colours(document) : [];
  });
  connection.onColorPresentation(({ textDocument, color, range }) => {
    const document = documents.get(textDocument.uri);
    return document ? colourChoices(document, color, range) : [];
  });

  documents.listen(connection);
  connection.listen();
}
