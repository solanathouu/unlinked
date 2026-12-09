# Unlinked over MCP (read-only Relate server)

Any MCP client can query the Unlinked graph through the Relate CLI's own MCP server. The server is read-only:
it exposes `read_cypher` and `get_schema`, the `write_cypher` tool is absent, and `read_cypher` rejects any
write statement. The same named Cypher queries (`queries/*.cypher`) run in the browser app, in the CLI and here.

## 1. Build the store

The Relate stores are not committed; they are rebuilt from the snapshots in `data/snapshots/` in about one
second per case, with no API key and no network:

```bash
node bin/unlinked.js store
```

`node bin/unlinked.js mcp raynaud-fish-oil` builds that store if needed and prints the exact commands below with
absolute paths. Run through npx (`npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz mcp raynaud-fish-oil`),
it copies the store into the current folder as `unlinked-raynaud-fish-oil.rl`, so the server keeps working after npm
clears its cache. You need the Relate CLI 1.6.0 on your PATH (https://relatedb.ai).

## 2. Connect a client

Claude Code, from the repository root: the project file `.mcp.json` already declares the server `unlinked` on
`data/raynaud-fish-oil.rl` (relative path); Claude Code asks you to approve it on first start. To add it by hand:

```bash
claude mcp add unlinked -- relate serve --mcp stdio --database ./data/raynaud-fish-oil.rl --read-only
```

Claude Desktop does not start servers from the repository folder, so use an absolute path in
`claude_desktop_config.json` (Settings, Developer, Edit Config):

```json
{
  "mcpServers": {
    "unlinked": {
      "command": "/absolute/path/to/relate",
      "args": ["serve", "--mcp", "stdio", "--database", "/absolute/path/to/unlinked/data/raynaud-fish-oil.rl", "--read-only"]
    }
  }
}
```

To serve another case, point `--database` at `data/migraine-magnesium.rl` or `data/somatomedin-arginine.rl`.

## 3. Ask

> Which bridges link Raynaud disease and fish oil as of 1985? Use the named queries.

The project skill `.claude/skills/unlinked/SKILL.md` tells the agent the schema, the named queries and their
parameters, the time machine rule (count `CO_OCCURS.years` up to the year, never after) and how to cite counts
and years. A good answer runs `queries/closed-discovery.cypher` with
`{"a": "mesh:D011928", "c": "mesh:D005395", "year": 1985}` and reports, for example, Blood Viscosity with 38
works shared with Raynaud Disease and 2 with Fish Oils up to 1985.

## 4. Check it yourself

```bash
npm run mcp:smoke
```

`mcp/smoke.ts` starts the server, speaks JSON-RPC over stdio with no client library, and checks that the tools
are `read_cypher` and `get_schema` only, that `get_schema` reports Term, Work, CO_OCCURS and MENTIONS, that
`read_cypher` on the exact text of `queries/closed-discovery.cypher` returns the same rows as the Node client on
the same store, that `queries/similar-works.cypher` (vector index) does too, and that `write_cypher` and a `SET`
through `read_cypher` are both refused.

The same query from the command line, with its Cypher printed:

```bash
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz query raynaud-fish-oil closed-discovery a=mesh:D011928 c=mesh:D005395 year=1985
```

## Vector and hybrid search

Each snapshot ships precomputed work embeddings (`data/snapshots/<case>/embeddings.bin` + `embeddings.json`:
all-MiniLM-L6-v2 of title and evidence sentence, int8 with one scale per vector). The store builder loads them
as `Work.embedding` with a cosine vector index `work_embedding`, plus a full-text index `work_text` on title and
sentence, so neither the stores nor the MCP server need the model. Relate reports vector scores as cosine
mapped to [0, 1], `(1 + cos) / 2`: unrelated texts score about 0.5, not 0.

- `queries/similar-works.cypher` (`{id, year}`): works closest to a given work, the query vector being its stored
  embedding. Runs as is over MCP.
- `queries/hybrid-evidence.cypher` (`{vector, q, terms, year}`): vector and full-text arms, each restricted to works
  up to `year` that mention one of `terms`, fused by reciprocal rank (k = 60). Over MCP, pass `vector: null`.

From the CLI, `search` embeds the question with the model when `@huggingface/transformers` is installed (a
devDependency: a clone after `npm install`; the model, about 23 MB, is downloaded once into `.cache/`). Under
`npx` it says so and runs the full-text arm only.

```bash
npx -y https://github.com/solanathouu/unlinked/archive/main.tar.gz search raynaud-fish-oil "fish oil blood viscosity"
```
