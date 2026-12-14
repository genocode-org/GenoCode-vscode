// The language server: answers an editor's questions about the .genie files it has open.

import {
  createConnection,
  ErrorCodes,
  ProposedFeatures,
  ResponseError,
  TextDocuments,
  TextDocumentSyncKind,
  type Connection,
} from "vscode-languageserver/node";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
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
  references,
  renameTarget,
  renaming,
  symbols,
  type Checked,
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

  connection.onInitialize(() => ({
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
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
    if (c) void connection.sendDiagnostics({ uri: document.uri, diagnostics: diagnostics(c) });
    // A kit that changed changes the files that use it: check the other open files again.
    if (c?.program.file.kind !== "kit") return;
    for (const other of documents.all()) {
      if (other.uri === document.uri) continue;
      checked.delete(other.uri);
      const again = checkedOf(other.uri);
      if (again)
        void connection.sendDiagnostics({ uri: other.uri, diagnostics: diagnostics(again) });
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
