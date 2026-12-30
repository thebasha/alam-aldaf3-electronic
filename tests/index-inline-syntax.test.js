import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("all inline JavaScript blocks in the app entry point parse successfully", () => {
  const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi)]
    .filter(([, attributes, body]) => {
      const hasSrc = /\\bsrc\\s*=/.test(attributes);
      const type = attributes.match(/\\btype\\s*=\\s*["']([^"']+)["']/i)?.[1] || "text/javascript";
      return !hasSrc && body.trim() && /(?:java|ecma)script/i.test(type);
    });

  assert.ok(scripts.length > 0, "expected inline JavaScript blocks to be found");
  for (const [index, [, attributes, body]] of scripts.entries()) {
    const id = attributes.match(/\\bid\\s*=\\s*["']([^"']+)["']/i)?.[1] || `inline script ${index + 1}`;
    assert.doesNotThrow(() => new vm.Script(body, { filename: id }), `invalid JavaScript in ${id}`);
  }
});
