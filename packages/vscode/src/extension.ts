// The VS Code extension: starts the GenoCode language server for .genie files, opens the live
// preview and single-spaces pasted code. Colours come from the grammar, and everything else (errors,
// hover help, completion, outline, formatting) from the server.

import { KEYWORDS } from "@genocode/core";
import { commands, Uri, window, type ExtensionContext } from "vscode";
import {
  LanguageClient,
  TransportKind,
  type LanguageClientOptions,
  type ServerOptions,
} from "vscode-languageclient/node";
import { registerPaste } from "./paste.js";
import { Preview } from "./preview.js";

let client: LanguageClient | undefined;

export async function activate(context: ExtensionContext): Promise<void> {
  context.subscriptions.push(
    commands.registerCommand("genocode.showPreview", () => {
      const editor = window.activeTextEditor;
      if (editor?.document.languageId === "genocode") Preview.show(context, editor.document);
    }),
    registerPaste(),
    commands.registerCommand("genocode.putInKit", putInKit),
  );

  const module = context.asAbsolutePath("dist/server.cjs");
  const server: ServerOptions = {
    run: { module, transport: TransportKind.ipc },
    debug: { module, transport: TransportKind.ipc, options: { execArgv: ["--inspect=6009"] } },
  };
  const options: LanguageClientOptions = {
    documentSelector: [{ language: "genocode" }],
  };
  client = new LanguageClient("genocode", "GenoCode", server, options);
  await client.start();
}

/**
 * The light bulb's "Put … in a kit…": asks which kit (one beside the creature, or a new one), then
 * has the server move the part there.
 */
async function putInKit(uri: string, item: string, kits: string[]): Promise<void> {
  const NEW = "New kit…";
  const picked = await window.showQuickPick(
    [
      ...kits.map((name) => ({ label: name, description: "your kit" })),
      { label: NEW, description: "a kit of its own, beside the creature" },
    ],
    { title: `Put ${item} in a kit`, placeHolder: "Which kit should it go in?" },
  );
  if (!picked) return;
  let name = picked.label;
  if (name === NEW) {
    const typed = await window.showInputBox({
      title: `Put ${item} in a new kit`,
      prompt: "A name for the kit, such as Sea",
      validateInput: (text) => {
        const t = text.trim();
        if (t === "") return "Give it a name.";
        if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(t))
          return "Use letters, digits and _ only, and don't start with a digit.";
        if (KEYWORDS.has(t)) return `${t} is one of GenoCode's own words: pick another name.`;
        if (kits.includes(t))
          return `You already have a kit called ${t}: pick it from the list instead.`;
        return undefined;
      },
    });
    if (typed === undefined) return;
    name = typed.trim();
  }
  const result = (await commands.executeCommand("genocode.moveToKit", uri, item, name)) as
    { kitUri: string } | { problem: string } | undefined;
  if (!result) return;
  if ("problem" in result) {
    void window.showWarningMessage(result.problem);
    return;
  }
  const open = "Open the kit";
  const answer = await window.showInformationMessage(
    `${item} is now in the kit ${name}. The creature uses it from there and looks just the same. Save it to keep the change.`,
    open,
  );
  if (answer === open) await window.showTextDocument(Uri.parse(result.kitUri));
}

export async function deactivate(): Promise<void> {
  await client?.stop();
}
