import { TextDocument } from "vscode-languageserver-textdocument";
import { describe, expect, it } from "vitest";
import {
  checkDocument,
  newerDiagnostics,
  newKitUri,
  ownPartAt,
  putInKitActions,
  savingText,
  smallestEdit,
  updateActions,
} from "./service.js";

const SEA = `kit Sea

part tentacle(n) {
  gene reach = 0.6 in 0.2..2
  repeat n {
    forward reach
    lay { grow (0.3, 0.3, reach) }
  }
}
`;

const SQUID = "creature Squid\n\nuse Sea {\n  tentacle.reach = 0.9\n}\n\ntentacle(3)\n";
const doc = (text: string, uri = "file:///f/Squid.genie") =>
  TextDocument.create(uri, "genocode", 1, text);
const kits = (sea: string) => (name: string) => (name === "Sea" ? sea : undefined);

describe("saving with kits", () => {
  it("writes the versions a creature uses on its use line", () => {
    expect(savingText(SQUID, kits(SEA)).text).toContain("use Sea tentacle 1 {");
  });

  it("keeps the old version of a changed item another file uses, and pins that file", () => {
    const after = SEA.replace("forward reach", "forward reach * 2");
    const saving = savingText(after, () => undefined, {
      name: "Sea",
      before: SEA,
      users: [{ uri: "file:///f/Squid.genie", text: SQUID, kits: kits(SEA) }],
    });
    expect(saving.text).toContain(
      "part tentacle(n) {\n  gene reach = 0.6 in 0.2..2\n  repeat n {\n    forward reach\n",
    );
    expect(saving.text).toContain("part tentacle(n) version 2 {");
    expect(saving.kept).toEqual([{ name: "tentacle", kept: 1, becomes: 2 }]);
    expect(saving.keptFor).toEqual(["file:///f/Squid.genie"]);
    expect(saving.pinned).toEqual([
      { uri: "file:///f/Squid.genie", text: SQUID.replace("use Sea {", "use Sea tentacle 1 {") },
    ]);
  });

  it("changes only the part of the text that differs", () => {
    const d = doc("abcXdef");
    expect(smallestEdit(d, "abcYYdef")).toEqual([
      {
        range: { start: { line: 0, character: 3 }, end: { line: 0, character: 4 } },
        newText: "YY",
      },
    ]);
    expect(smallestEdit(d, "abcXdef")).toEqual([]);
  });
});

describe("newer versions", () => {
  const TWO = `${SEA}\npart tentacle(n) version 2 {\n  repeat n {\n    lay { grow 0.3 }\n  }\n}\n`;
  const PINNED = SQUID.replace("use Sea {", "use Sea tentacle 1 {");

  it("notes a pin older than the kit's newest, and offers to update it", () => {
    const c = checkDocument(doc(PINNED), kits(TWO));
    const [note] = newerDiagnostics(c);
    expect(note!.message).toBe(
      "The kit Sea has a newer tentacle: version 2. The light bulb can update it, if you want the new one.",
    );
    const actions = updateActions(c, note!.range, kits(TWO));
    expect(actions.map((a) => a.title)).toEqual(["Update tentacle to version 2"]);
    const edits = actions[0]!.edit!.changes!["file:///f/Squid.genie"]!;
    const text = TextDocument.applyEdits(c.document, edits);
    // Version 2 has no reach, so its setting and the emptied block go.
    expect(text).toBe("creature Squid\n\nuse Sea tentacle 2\n\ntentacle(3)\n");
    expect(newerDiagnostics(checkDocument(doc(text), kits(TWO)))).toEqual([]);
  });
});

describe("putting a part in a kit", () => {
  const OWN =
    "creature Squid\n\ntentacle(3)\n\npart tentacle(n) {\n  repeat n {\n    lay\n  }\n}\n";

  it("offers it inside one of the creature's own parts", () => {
    const c = checkDocument(doc(OWN));
    const inside = { start: { line: 5, character: 2 }, end: { line: 5, character: 2 } };
    expect(ownPartAt(c.program, c.document.offsetAt(inside.start))).toBe("tentacle");
    const [action] = putInKitActions(c, inside, ["Sea"]);
    expect(action!.title).toBe("Put tentacle in a kit…");
    expect(action!.command).toEqual({
      title: "Put tentacle in a kit…",
      command: "genocode.putInKit",
      arguments: ["file:///f/Squid.genie", "tentacle", ["Sea"]],
    });
    const outside = { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } };
    expect(putInKitActions(c, outside, [])).toEqual([]);
  });

  it("puts a new kit in the kits folder when there is one", () => {
    expect(newKitUri("file:///f/Squid.genie", "Sea", true)).toBe("file:///f/kits/Sea.genie");
    expect(newKitUri("file:///f/Squid.genie", "Sea", false)).toBe("file:///f/Sea.genie");
  });
});
