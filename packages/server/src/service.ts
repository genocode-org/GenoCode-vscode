// What the language server knows about a .genie file, as plain functions of its text, so they can be
// tested without an editor. Everything comes from @genocode/core, the same code the web app uses.

import {
  applyTextEdits,
  check,
  colourLiterals,
  keepVersions,
  kitNeeds,
  newerItems,
  pinEdits,
  staleSettingEdits,
  updateEdits,
  type KeptVersion,
  type NewerItem,
  completionsAt,
  formatText,
  geneRange,
  helpAt,
  lex,
  rename,
  rgb,
  symbolAt,
  toRgb,
  writeColour,
  type CheckResult,
  type ColourForm,
  type CompletionKind,
  type Diagnostic as CoreDiagnostic,
  type GeneInfo,
  type Span,
  type Stmt,
} from "@genocode/core";
import {
  CodeActionKind,
  type CodeAction,
  type Color,
  type ColorInformation,
  type ColorPresentation,
  CompletionItemKind,
  DiagnosticSeverity,
  DocumentHighlightKind,
  FoldingRangeKind,
  MarkupKind,
  SymbolKind,
  type CompletionItem,
  type Diagnostic,
  type DocumentHighlight,
  type DocumentSymbol,
  type FoldingRange,
  type Hover,
  type Location,
  type Position,
  type Range,
  type TextEdit,
} from "vscode-languageserver";
import type { TextDocument } from "vscode-languageserver-textdocument";
import { sectionLink } from "./sections.js";

/** A document and what the checker found in it. */
export interface Checked {
  document: TextDocument;
  program: CheckResult;
}

/**
 * Checks a document. A file that uses kits finds each in its own `kit { }` blocks, then through
 * `kits` (docs/LANGUAGE.md section 3.1).
 */
export function checkDocument(
  document: TextDocument,
  kits?: (name: string) => string | undefined,
): Checked {
  return { document, program: check(document.getText(), kits ? { kits } : {}) };
}

/**
 * Where a file looks for the kit called `name`, in order: `Name.genie` in its own folder, then in
 * a `kits` folder beside it.
 */
export function kitUris(uri: string, name: string): string[] {
  try {
    return [new URL(`${name}.genie`, uri).href, new URL(`kits/${name}.genie`, uri).href];
  } catch {
    return []; // an untitled file has no folder
  }
}

const rangeOf = (document: TextDocument, span: Span): Range => ({
  start: document.positionAt(span.start),
  end: document.positionAt(span.end),
});

/** The checker's errors and warnings. */
export function diagnostics({ document, program }: Checked): Diagnostic[] {
  return program.diagnostics.map((d: CoreDiagnostic) => ({
    range: rangeOf(document, d.span),
    severity: d.severity === "error" ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning,
    message: d.message,
    source: "genocode",
  }));
}

/** Help for the word under the pointer, with a link to its section of the language guide. */
export function hover({ document, program }: Checked, position: Position): Hover | null {
  const found = helpAt(program, document.offsetAt(position));
  if (!found) return null;
  const { title, text, section } = found.help;
  const link = sectionLink(section);
  const more = link ? `\n\n[Language guide, section ${section}](${link})` : "";
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: "```genocode\n" + title + "\n```\n\n" + text + more,
    },
    range: rangeOf(document, found.span),
  };
}

const COMPLETION_KINDS: Record<CompletionKind, CompletionItemKind> = {
  keyword: CompletionItemKind.Keyword,
  function: CompletionItemKind.Function,
  constant: CompletionItemKind.Constant,
  input: CompletionItemKind.Variable,
  gene: CompletionItemKind.Field,
  part: CompletionItemKind.Class,
  variable: CompletionItemKind.Variable,
  member: CompletionItemKind.Property,
};

/** The names that can be typed at `position`. */
export function completions({ document, program }: Checked, position: Position): CompletionItem[] {
  return completionsAt(program, document.offsetAt(position)).map((c) => ({
    label: c.label,
    kind: COMPLETION_KINDS[c.kind],
    detail: c.detail,
  }));
}

/** The whole file in standard layout, or undefined if it has syntax errors. */
export function formatting(document: TextDocument): TextEdit[] | undefined {
  const text = document.getText();
  const formatted = formatText(text).text;
  if (formatted === undefined) return undefined;
  if (formatted === text) return [];
  return [{ range: rangeOf(document, { start: 0, end: text.length }), newText: formatted }];
}

/** The outline: the creature, its genes, parts, functions, patterns, variants, background and
 * dance. */
export function symbols({ document, program }: Checked): DocumentSymbol[] {
  const { file } = program;
  const range = (span: Span) => rangeOf(document, span);
  const geneSymbol = (g: GeneInfo): DocumentSymbol => ({
    name: g.name,
    detail: geneRange(g),
    kind: SymbolKind.Field,
    range: range(g.span),
    selectionRange: range(g.decl!.nameSpan),
  });
  const genesOf = (owner: string | undefined, section: string) =>
    program.genes
      .filter((g) => g.decl && g.owner === owner && g.section === section)
      .map(geneSymbol);

  const children: DocumentSymbol[] = [];
  // A pattern file's genes belong to the pattern it makes (`Ripples.rings`).
  const top =
    file.kind === "pattern" ? genesOf(file.name, "pattern") : genesOf(undefined, file.kind);
  for (const g of top) children.push(g);
  for (const item of file.items) {
    const named = (kind: SymbolKind, inside: DocumentSymbol[] = []): DocumentSymbol | undefined =>
      "nameSpan" in item
        ? {
            name: item.name,
            kind,
            range: range(item.span),
            selectionRange: range(item.nameSpan),
            children: inside,
          }
        : undefined;
    let symbol: DocumentSymbol | undefined;
    switch (item.kind) {
      case "Part":
        symbol = named(SymbolKind.Class, genesOf(item.name, "creature"));
        break;
      case "Function":
        symbol = named(SymbolKind.Function, genesOf(item.name, "creature"));
        break;
      case "Pattern":
        symbol = named(SymbolKind.Namespace, genesOf(item.name, "pattern"));
        break;
      case "Variant":
        symbol = named(SymbolKind.Constant);
        break;
      case "Background":
      case "Dance":
        symbol = blockSymbol(item, range, genesOf(undefined, item.kind.toLowerCase()));
        break;
    }
    if (symbol) children.push(symbol);
  }
  children.sort((a, b) => document.offsetAt(a.range.start) - document.offsetAt(b.range.start));
  return [
    {
      name: file.name || "(no name)",
      detail: file.kind,
      kind: file.kind === "creature" ? SymbolKind.Module : SymbolKind.Namespace,
      range: range(file.span),
      selectionRange: range(file.nameSpan),
      children,
    },
  ];
}

function blockSymbol(
  item: Stmt,
  range: (span: Span) => Range,
  genes: DocumentSymbol[],
): DocumentSymbol {
  const keyword = item.kind === "Background" ? "background" : "dance";
  const head = { start: item.span.start, end: item.span.start + keyword.length };
  return {
    name: keyword,
    kind: SymbolKind.Namespace,
    range: range(item.span),
    selectionRange: range(head),
    children: genes,
  };
}

/** Blocks in `{ }` and comments that span lines. */
export function foldingRanges(document: TextDocument): FoldingRange[] {
  const { tokens, comments } = lex(document.getText());
  const line = (offset: number) => document.positionAt(offset).line;
  const out: FoldingRange[] = [];
  const open: number[] = [];
  for (const t of tokens) {
    if (t.kind !== "op") continue;
    if (t.text === "{") open.push(line(t.span.start));
    else if (t.text === "}") {
      const start = open.pop();
      // Fold up to the line before `}`, so the closing brace stays in sight.
      const end = line(t.span.start) - 1;
      if (start !== undefined && end > start) out.push({ startLine: start, endLine: end });
    }
  }
  // Runs of `//` lines fold together, like one block comment.
  let run: { start: number; end: number } | undefined;
  const endRun = () => {
    if (run && run.end > run.start)
      out.push({ startLine: run.start, endLine: run.end, kind: FoldingRangeKind.Comment });
    run = undefined;
  };
  for (const c of comments) {
    if (c.text.startsWith("/*")) {
      endRun();
      if (c.endLine > c.line)
        out.push({ startLine: c.line, endLine: c.endLine, kind: FoldingRangeKind.Comment });
    } else if (!c.ownLine) {
      endRun();
    } else if (run && c.line === run.end + 1) {
      run.end = c.line;
    } else {
      endRun();
      run = { start: c.line, end: c.line };
    }
  }
  endRun();
  return out;
}

/** Where the gene, part, function or variable at `position` is declared. */
export function definition({ document, program }: Checked, position: Position): Location | null {
  const uses = symbolAt(program, document.offsetAt(position));
  return uses ? { uri: document.uri, range: rangeOf(document, uses.declaration) } : null;
}

/** Every place the name at `position` is used. */
export function references(
  { document, program }: Checked,
  position: Position,
  includeDeclaration: boolean,
): Location[] {
  const uses = symbolAt(program, document.offsetAt(position));
  if (!uses) return [];
  return uses.spans
    .filter((s) => includeDeclaration || s.start !== uses.declaration.start)
    .map((s) => ({ uri: document.uri, range: rangeOf(document, s) }));
}

/** The name at `position` and its other uses, to light up while the cursor is on it. */
export function highlights(
  { document, program }: Checked,
  position: Position,
): DocumentHighlight[] {
  const uses = symbolAt(program, document.offsetAt(position));
  if (!uses) return [];
  return uses.spans.map((s) => ({
    range: rangeOf(document, s),
    kind:
      s.start === uses.declaration.start ? DocumentHighlightKind.Write : DocumentHighlightKind.Read,
  }));
}

/** The name that would be renamed at `position`, or undefined if nothing there can be. */
export function renameTarget(
  { document, program }: Checked,
  position: Position,
): { range: Range; placeholder: string } | undefined {
  const offset = document.offsetAt(position);
  const uses = symbolAt(program, offset);
  const here = uses?.spans.find((s) => s.start <= offset && offset <= s.end);
  return uses && here ? { range: rangeOf(document, here), placeholder: uses.name } : undefined;
}

/** The edits that rename the name at `position`, a warning to confirm first, or why it can't be. */
export function renaming(
  { document, program }: Checked,
  position: Position,
  newName: string,
): { edits: TextEdit[]; warning: string | undefined } | { error: string } {
  const result = rename(program, document.offsetAt(position), newName);
  if ("error" in result) return result;
  return {
    edits: result.edits.map((e) => ({ range: rangeOf(document, e.span), newText: e.text })),
    warning: result.warning,
  };
}

/** The colours written out in the file, for swatches beside them. */
export function colours(document: TextDocument): ColorInformation[] {
  return colourLiterals(document.getText()).map((c) => {
    const [red, green, blue] = toRgb(c.colour);
    return { range: rangeOf(document, c.span), color: { red, green, blue, alpha: c.colour.a } };
  });
}

const FORMS: ColourForm[] = ["hsv", "rgb", "hex", "name"];

/** A colour picked for the colour at `range`, written each way it can be, its own way first. */
export function colourChoices(
  document: TextDocument,
  color: Color,
  range: Range,
): ColorPresentation[] {
  const start = document.offsetAt(range.start);
  const literal = colourLiterals(document.getText()).find((c) => c.span.start === start);
  const picked = rgb(color.red, color.green, color.blue, color.alpha);
  const first = literal?.form ?? "hsv";
  const out: ColorPresentation[] = [];
  for (const form of [first, ...FORMS.filter((f) => f !== first)]) {
    const text = writeColour(picked, form, form === first && literal?.alpha === true);
    if (text && !out.some((p) => p.label === text))
      out.push({ label: text, textEdit: { range, newText: text } });
  }
  return out;
}

// ---------- kit versions (docs/LANGUAGE.md section 3.1) ----------

/**
 * The one edit that turns the document's text into `text`: only the part that differs, so the
 * cursor and the rest of the file stay where they are. None when they're the same.
 */
export function smallestEdit(document: TextDocument, text: string): TextEdit[] {
  const old = document.getText();
  if (old === text) return [];
  let start = 0;
  while (start < old.length && start < text.length && old[start] === text[start]) start++;
  let end = 0;
  while (
    end < old.length - start &&
    end < text.length - start &&
    old[old.length - 1 - end] === text[text.length - 1 - end]
  ) {
    end++;
  }
  return [
    {
      range: { start: document.positionAt(start), end: document.positionAt(old.length - end) },
      newText: text.slice(start, text.length - end),
    },
  ];
}

/** A file that uses a kit being saved, and how it finds kits, with that kit as it was before. */
export interface KitUser {
  uri: string;
  text: string;
  kits: (name: string) => string | undefined;
}

/** What saving a file changes, besides the file. */
export interface Saving {
  /** The text to save. */
  text: string;
  /** For a kit: the items kept as they were, because other files use them. */
  kept: KeptVersion[];
  /** The files that use those items. */
  keptFor: string[];
  /** Files that use the kit without naming versions, with them named: to save as well. */
  pinned: { uri: string; text: string }[];
}

/**
 * Gets a file ready to save. Its `use` lines name the version of each item it needs, so a later
 * change to a kit can't change it. A kit saved over `before` keeps the old code of each changed
 * item that one of `users` uses, and the change becomes the item's next version; users that
 * don't name their versions yet get them, from the kit as it was.
 */
export function savingText(
  text: string,
  kits: (name: string) => string | undefined,
  kit?: { name: string; before: string; users: KitUser[] },
): Saving {
  const saving: Saving = { text, kept: [], keptFor: [], pinned: [] };
  if (kit) {
    const needs = new Map<string, Map<string, number>>();
    for (const user of kit.users) {
      const program = check(user.text, { kits: user.kits });
      for (const [use, items] of kitNeeds(program)) {
        if (use.name !== kit.name || use.from !== "library") continue;
        needs.set(user.uri, items);
        const pinned = applyTextEdits(user.text, pinEdits(program));
        if (pinned !== user.text) saving.pinned.push({ uri: user.uri, text: pinned });
      }
    }
    const result = keepVersions(kit.before, text, (item, version) =>
      [...needs.values()].some((items) => items.get(item) === version),
    );
    saving.text = applyTextEdits(text, result.edits);
    saving.kept = result.kept;
    saving.keptFor = [...needs]
      .filter(([, items]) => result.kept.some((k) => items.get(k.name) === k.kept))
      .map(([uri]) => uri);
  }
  saving.text = applyTextEdits(saving.text, pinEdits(check(saving.text, { kits })));
  return saving;
}

/** Notes on `use` lines whose kit has newer versions of what they name. */
export function newerDiagnostics({ document, program }: Checked): Diagnostic[] {
  return newerItems(program).map((n) => {
    const pin = n.kit.use.pins.find((p) => p.name === n.name)!;
    return {
      range: rangeOf(document, { start: pin.nameSpan.start, end: pin.versionSpan.end }),
      severity: DiagnosticSeverity.Information,
      message: `The kit ${n.kit.name} has a newer ${n.name}: version ${n.newest}. The light bulb can update it, if you want the new one.`,
      source: "genocode",
    };
  });
}

/** The text with `items` moved to their newest versions, and settings they no longer have taken out. */
function updated(
  program: CheckResult,
  items: NewerItem[],
  kits: (name: string) => string | undefined,
): string {
  const text = applyTextEdits(program.text, updateEdits(items));
  return applyTextEdits(text, staleSettingEdits(check(text, { kits })));
}

/** Quick fixes that update the versions named in `range` (and one that updates them all). */
export function updateActions(
  { document, program }: Checked,
  range: Range,
  kits: (name: string) => string | undefined,
): CodeAction[] {
  const from = document.offsetAt(range.start);
  const to = document.offsetAt(range.end);
  const all = newerItems(program);
  const here = all.filter((n) => {
    const pin = n.kit.use.pins.find((p) => p.name === n.name)!;
    return pin.nameSpan.start <= to && from <= pin.versionSpan.end;
  });
  const actions: CodeAction[] = here.map((n) => ({
    title: `Update ${n.name} to version ${n.newest}`,
    kind: CodeActionKind.QuickFix,
    edit: { changes: { [document.uri]: smallestEdit(document, updated(program, [n], kits)) } },
  }));
  if (here.length > 0 && all.length > 1) {
    actions.push({
      title: "Update everything from kits to the newest versions",
      kind: CodeActionKind.QuickFix,
      edit: { changes: { [document.uri]: smallestEdit(document, updated(program, all, kits)) } },
    });
  }
  return actions;
}

// ---------- putting a part in a kit ----------

/** The command the light bulb's "Put … in a kit…" runs, in the extension: it asks which kit. */
export const PUT_IN_KIT = "genocode.putInKit";
/** The server's command that does it, once the kit is chosen. */
export const MOVE_TO_KIT = "genocode.moveToKit";

/** The creature's own part, function or pattern at `offset`, if it can be put in a kit. */
export function ownPartAt(program: CheckResult, offset: number): string | undefined {
  if (program.file.kind !== "creature" || !program.ok) return undefined;
  const s = program.file.items.find(
    (s) =>
      (s.kind === "Part" || s.kind === "Function" || s.kind === "Pattern") &&
      s.span.start <= offset &&
      offset <= s.span.end,
  );
  return s && (s.kind === "Part" || s.kind === "Function" || s.kind === "Pattern")
    ? s.name
    : undefined;
}

/** "Put tentacle in a kit…", when `range` is in one of the creature's own parts. */
export function putInKitActions(
  { document, program }: Checked,
  range: Range,
  kits: string[],
): CodeAction[] {
  const name = ownPartAt(program, document.offsetAt(range.start));
  if (name === undefined) return [];
  const title = `Put ${name} in a kit…`;
  return [
    {
      title,
      kind: CodeActionKind.RefactorMove,
      command: { title, command: PUT_IN_KIT, arguments: [document.uri, name, kits] },
    },
  ];
}

/** Where a new kit called `name` goes: in the creature's `kits` folder if it has one, else beside it. */
export function newKitUri(uri: string, name: string, hasKitsFolder: boolean): string {
  return new URL(hasKitsFolder ? `kits/${name}.genie` : `${name}.genie`, uri).href;
}
