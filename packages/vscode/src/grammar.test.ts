// Colours sample lines with VS Code's own TextMate engine and checks what each word becomes.

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KEYWORDS } from "@genocode/core";
import * as oniguruma from "vscode-oniguruma";
import { INITIAL, Registry, type IGrammar, type IRawGrammar } from "vscode-textmate";
import { beforeAll, describe, expect, it } from "vitest";

interface Script {
  grammar(): IRawGrammar;
  KEYWORD_GROUPS: Record<string, string[]>;
}

let script: Script;
let grammar: IGrammar;

beforeAll(async () => {
  script = (await import("../scripts/grammar.mjs" as string)) as Script;
  const wasm = readFileSync(
    fileURLToPath(import.meta.resolve("vscode-oniguruma/release/onig.wasm")),
  );
  await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  const registry = new Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (sources) => new oniguruma.OnigScanner(sources),
      createOnigString: (text) => new oniguruma.OnigString(text),
    }),
    loadGrammar: async () => script.grammar(),
  });
  grammar = (await registry.loadGrammar("source.genocode"))!;
});

/** Each word of `text` with the most specific scope it gets, leaving out spaces. */
function colours(text: string): [string, string][] {
  const out: [string, string][] = [];
  let stack = INITIAL;
  for (const line of text.split("\n")) {
    const result = grammar.tokenizeLine(line, stack);
    for (const t of result.tokens) {
      const word = line.slice(t.startIndex, t.endIndex).trim();
      if (word) out.push([word, t.scopes[t.scopes.length - 1]!.replace(/\.genocode$/, "")]);
    }
    stack = result.ruleStack;
  }
  return out;
}

const scopeOf = (text: string, word: string) => colours(text).find(([w]) => w === word)?.[1];

describe("the grammar", () => {
  it("gives every keyword exactly one colour", () => {
    const grouped = Object.values(script.KEYWORD_GROUPS).flat();
    expect([...grouped].sort()).toEqual([...KEYWORDS].sort());
  });

  it("colours declarations", () => {
    expect(colours("creature Flower")).toEqual([
      ["creature", "storage.type"],
      ["Flower", "entity.name.type"],
    ]);
    expect(colours("part whorl(scale) {").slice(0, 2)).toEqual([
      ["part", "storage.type"],
      ["whorl", "entity.name.function"],
    ]);
    const gene = colours("gene petals = 7 in 3..16 step 1 // how many");
    expect(gene).toEqual([
      ["gene", "storage.type"],
      ["petals", "variable.other.constant.gene"],
      ["=", "keyword.operator.assignment"],
      ["7", "constant.numeric"],
      ["in", "keyword.other"],
      ["3", "constant.numeric"],
      ["..", "keyword.operator.range"],
      ["16", "constant.numeric"],
      ["step", "keyword.other"],
      ["1", "constant.numeric"],
      ["//", "punctuation.definition.comment"],
      ["how many", "comment.line.double-slash"],
    ]);
  });

  it("tells built-ins from the creature's own names", () => {
    const line = "lay { shape cone; colour mix(red, petal, 0.5); grow size(2) }";
    expect(scopeOf(line, "shape")).toBe("keyword.other.command");
    expect(scopeOf(line, "cone")).toBe("support.constant");
    expect(scopeOf(line, "mix")).toBe("support.function.builtin");
    expect(scopeOf(line, "red")).toBe("support.constant.colour");
    expect(scopeOf(line, "petal")).toBe("source");
    expect(scopeOf(line, "size")).toBe("entity.name.function.call");
    expect(scopeOf("forward pi * 2", "pi")).toBe("constant.language");
  });

  it("colours inputs, members, numbers and colours", () => {
    const line = "roll 90° * music.bass + turtle.colour.hue; colour #ff8000";
    expect(scopeOf(line, "90°")).toBe("constant.numeric");
    expect(scopeOf(line, "music")).toBe("variable.language");
    expect(scopeOf(line, "bass")).toBe("variable.other.property");
    // `colour` is a keyword, but not after a dot.
    expect(
      colours(line)
        .filter(([w]) => w === "colour")
        .map(([, s]) => s),
    ).toEqual(["variable.other.property", "keyword.other.command"]);
    expect(scopeOf(line, "#ff8000")).toBe("constant.other.color.rgb-value");
    expect(scopeOf("let a = 1.5e-3", "1.5e-3")).toBe("constant.numeric");
  });

  it("colours dance effect lines", () => {
    const line = "  spin follows music.bass_hit from 45 to 170 smooth 0.4";
    expect(scopeOf(line, "spin")).toBe("keyword.other.effect");
    expect(scopeOf(line, "follows")).toBe("keyword.other.setting");
    expect(scopeOf(line, "smooth")).toBe("keyword.other.setting");
    expect(scopeOf("  turn on music.mid changes by 1", "changes")).toBe("keyword.other.trigger");
    // Elsewhere these are ordinary names.
    expect(scopeOf("let spin = 1", "spin")).toBe("variable.other.declaration");
  });

  it("colours `camera` on a line of its own, but not a name called camera", () => {
    expect(colours("camera")).toEqual([["camera", "keyword.other.command"]]);
    expect(scopeOf("  camera // from here", "camera")).toBe("keyword.other.command");
    expect(scopeOf("branch { camera }", "camera")).toBe("keyword.other.command");
    expect(scopeOf("forward camera", "camera")).not.toBe("keyword.other.command");
    expect(scopeOf("let camera = 3", "camera")).not.toBe("keyword.other.command");
    expect(scopeOf("camera()", "camera")).not.toBe("keyword.other.command");
  });

  it("colours the turning words, but not names called left or turn", () => {
    expect(colours("turn up 30")).toEqual([
      ["turn", "keyword.other.command"],
      ["up", "keyword.other.command"],
      ["30", "constant.numeric"],
    ]);
    expect(scopeOf("  turn left a", "left")).toBe("keyword.other.command");
    expect(scopeOf("roll left 30", "left")).toBe("keyword.other.command");
    expect(scopeOf("roll right (1 + 2)", "right")).toBe("keyword.other.command");
    // Here `left` is a name in the angle, as core reads it.
    expect(scopeOf("roll left", "left")).not.toBe("keyword.other.command");
    expect(scopeOf("roll left - 5", "left")).not.toBe("keyword.other.command");
    expect(scopeOf("roll left -5", "left")).not.toBe("keyword.other.command");
    expect(scopeOf("roll left // a comment", "left")).not.toBe("keyword.other.command");
    expect(scopeOf("let turn = 2", "turn")).not.toBe("keyword.other.command");
  });

  it("colours kits", () => {
    expect(colours("use Sea tentacle 2 {")[0]).toEqual(["use", "storage.type"]);
    expect(colours("kit Sea")).toEqual([
      ["kit", "storage.type"],
      ["Sea", "entity.name.type"],
    ]);
    expect(scopeOf("part tentacle(n) version 2 {", "version")).toBe("storage.modifier.version");
    // Elsewhere they're ordinary names.
    expect(scopeOf("let version = 3", "version")).toBe("variable.other.declaration");
    expect(scopeOf("forward use * 2", "use")).toBe("source");
  });

  it("colours pattern code", () => {
    expect(colours("pattern Ripples")).toEqual([
      ["pattern", "storage.type"],
      ["Ripples", "entity.name.type"],
    ]);
    expect(scopeOf("texture pattern(Ripples, 30, 4)", "pattern")).toBe("support.function.builtin");
    const line = "value picture {";
    expect(scopeOf(line, "value")).toBe("keyword.control.value");
    expect(scopeOf(line, "picture")).toBe("storage.type.picture");
    expect(scopeOf("  value blur(veins, 2)", "blur")).toBe("support.function.builtin");
    expect(scopeOf("let n = clouds(6, 4)", "clouds")).toBe("support.function.builtin");
    // Elsewhere they're ordinary names.
    expect(scopeOf("value = 3", "value")).toBe("source");
    expect(scopeOf("  value += 1", "value")).toBe("source");
    expect(scopeOf("forward picture * 2", "picture")).toBe("source");
  });

  it("colours comments across lines, and strings", () => {
    const text = '/* one\ntwo */ forward 1\nprint "a \\"b\\""';
    expect(scopeOf(text, "two")).toBe("comment.block");
    expect(scopeOf(text, "forward")).toBe("keyword.other.command");
    expect(scopeOf(text, '\\"')).toBe("constant.character.escape");
  });

  it("reads every starter creature and dance style", () => {
    const reference = fileURLToPath(
      new URL("./", import.meta.resolve("@genocode/core/LANGUAGE.md")),
    );
    for (const folder of ["creatures", "dances", "patterns"]) {
      const dir = reference + folder;
      for (const name of readdirSync(dir).filter((f) => f.endsWith(".genie"))) {
        const scopes = colours(readFileSync(`${dir}/${name}`, "utf8")).map(([, s]) => s);
        expect(scopes.length, name).toBeGreaterThan(10);
        expect(
          scopes.filter((s) => s.startsWith("invalid")),
          name,
        ).toEqual([]);
      }
    }
  });
});
