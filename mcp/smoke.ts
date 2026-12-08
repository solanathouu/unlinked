// End-to-end smoke test of the read-only Relate MCP server (npm run mcp:smoke).
// Starts `relate serve --mcp stdio --database data/<case>.rl --read-only`, speaks newline-delimited
// JSON-RPC to it (initialize, tools/list, tools/call), and checks that:
//   1. the tools are read_cypher and get_schema, and write_cypher is absent;
//   2. get_schema reports the Term and Work labels and the CO_OCCURS and MENTIONS relationships;
//   3. read_cypher runs the exact text of queries/closed-discovery.cypher and returns the same rows
//      as the Node client (@relate/relate) on the same store;
//   4. read_cypher runs queries/similar-works.cypher (vector index, query vector = a stored embedding,
//      no model needed) and returns the same rows as the Node client;
//   5. writes are refused: write_cypher is an unknown tool, and read_cypher rejects a SET.
// Relate CLI: $RELATE_BIN, else `relate` on PATH. Case: first argument (default raynaud-fish-oil).
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { Database } from "../pipeline/graph.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const caseId = process.argv[2] ?? "raynaud-fish-oil";
const store = `data/${caseId}.rl`;
const emb = `${ROOT}data/snapshots/${caseId}/embeddings.bin`;
if (!existsSync(`${ROOT}${store}`) || (existsSync(emb) && statSync(`${ROOT}${store}`).mtimeMs < statSync(emb).mtimeMs)) execFileSync(process.execPath, [`${ROOT}bin/unlinked.js`, "store", caseId], { stdio: "inherit" });
const manifest = JSON.parse(readFileSync(`${ROOT}data/snapshots/${caseId}/manifest.json`, "utf8"));
const params = { a: manifest.a.id, c: manifest.c.id, year: manifest.cutoff_year };
const statement = readFileSync(`${ROOT}queries/closed-discovery.cypher`, "utf8");

const bin = process.env.RELATE_BIN ?? "relate";
const args = ["serve", "--mcp", "stdio", "--database", store, "--read-only"];
console.log(`$ ${bin} ${args.join(" ")}`);
const server = spawn(bin, args, { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"] });
server.on("error", (e) => { console.error(`cannot start ${bin}: ${e.message} (install the Relate CLI 1.6.0 or set RELATE_BIN)`); process.exit(1); });
let stderr = "";
server.stderr.on("data", (d) => (stderr += d));

const pending = new Map<number, (msg: any) => void>();
createInterface({ input: server.stdout }).on("line", (line) => {
  const msg = JSON.parse(line);
  pending.get(msg.id)?.(msg);
  pending.delete(msg.id);
});
let nextId = 1;
function request(method: string, params: unknown = {}): Promise<any> {
  const id = nextId++;
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no answer to ${method} after 30 s; server stderr:\n${stderr}`)), 30_000);
    pending.set(id, (m) => { clearTimeout(t); resolve(m); });
  });
}
const call = (name: string, args: unknown) => request("tools/call", { name, arguments: args }).then((m) => m.result);

let failed = 0;
function check(ok: boolean, what: string) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
}

const t0 = Date.now();
const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "unlinked-smoke", version: "0.1.0" } });
check(!!init.result?.serverInfo, `initialize: ${init.result?.serverInfo?.name} ${init.result?.serverInfo?.version}, protocol ${init.result?.protocolVersion}`);
server.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

const tools: string[] = (await request("tools/list")).result.tools.map((t: any) => t.name);
check(tools.includes("read_cypher") && tools.includes("get_schema") && !tools.includes("write_cypher"), `tools/list: ${tools.join(", ")} (write_cypher absent)`);

const schemaRes = await call("get_schema", {});
const schema = JSON.parse(schemaRes.content[0].text);
check(!schemaRes.isError && !!schema.Term?.relationships?.CO_OCCURS && !!schema.Work?.relationships?.MENTIONS,
  `get_schema: Term (${schema.Term?.count} nodes), Work (${schema.Work?.count} nodes), CO_OCCURS, MENTIONS`);

const readRes = await call("read_cypher", { statement, parameters: params });
const mcpRows = readRes.isError ? [] : JSON.parse(readRes.content[0].text).rows;
const db = Database.open(`${ROOT}${store}`, { readOnly: true });
const conn = db.connect();
const nodeRows = conn.query(statement, params).rows;
const similar = readFileSync(`${ROOT}queries/similar-works.cypher`, "utf8");
const simParams = { id: JSON.parse(readFileSync(`${ROOT}data/snapshots/${caseId}/embeddings.json`, "utf8")).ids[0], year: manifest.cutoff_year };
const simNode = conn.query(similar, simParams).rows;
conn.close();
db.close();
check(!readRes.isError && mcpRows.length > 0 && JSON.stringify(mcpRows) === JSON.stringify(nodeRows),
  `read_cypher queries/closed-discovery.cypher ${JSON.stringify(params)}: ${mcpRows.length} rows, identical to the Node client; top 3: ${mcpRows.slice(0, 3).map((r: any) => `${r.name} (n_ab ${r.n_ab}, n_bc ${r.n_bc})`).join("; ")}`);

const simRes = await call("read_cypher", { statement: similar, parameters: simParams });
const simRows = simRes.isError ? [] : JSON.parse(simRes.content[0].text).rows;
check(!simRes.isError && simRows.length > 0 && JSON.stringify(simRows) === JSON.stringify(simNode),
  `read_cypher queries/similar-works.cypher ${JSON.stringify(simParams)}: ${simRows.length} rows, identical to the Node client; top: ${simRows[0] ? `${simRows[0].year} ${String(simRows[0].title).slice(0, 60)} (score ${simRows[0].score})` : simRes.content?.[0]?.text}`);

const w1 = await call("write_cypher", { statement: "CREATE (:Probe) RETURN 1" });
check(w1.isError === true, `write_cypher refused: ${w1.content?.[0]?.text}`);
const w2 = await call("read_cypher", { statement: `MATCH (t:Term {id: $a}) SET t.name = "changed" RETURN t.name`, parameters: { a: params.a } });
check(w2.isError === true, `read_cypher with SET refused: ${w2.content?.[0]?.text}`);

server.stdin.end();
console.log(`${failed === 0 ? "MCP smoke test passed" : `${failed} check(s) failed`} in ${((Date.now() - t0) / 1000).toFixed(2)} s`);
process.exit(failed === 0 ? 0 : 1);
