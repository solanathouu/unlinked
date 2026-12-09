#!/usr/bin/env node
// Entry point of `npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz <command>`.
// Node runs .ts files natively, except under node_modules (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING),
// which is where npx installs a git dependency. This hook strips the types of this package's own
// .ts files with Node's own stripper (module.stripTypeScriptTypes, the same transform Node applies
// to .ts files elsewhere), so the committed sources run as they are: no build step, no dist/.
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

// Both APIs print an ExperimentalWarning on some Node versions; it says nothing useful to a user.
const emitWarning = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type ?? warning?.name;
  if (type === "ExperimentalWarning") return;
  return emitWarning.call(process, warning, ...rest);
};

const ROOT = new URL("../", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(ROOT) && url.endsWith(".ts") && !url.slice(ROOT.length).includes("node_modules/")) {
      return { format: "module", source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8")), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

await import("./cli.ts");
