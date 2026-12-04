# Step 02: Tool Design - Notes

https://learn-mcp-step-02.qaimudin-khuwaja.workers.dev/mcp

## Commands

**Run locally**:
```bash
npm run dev
```

**Test**:
```bash
npm test
```

**Deploy**:
```bash
npm run deploy
```

## KV Namespace Setup

Created KV namespace bound as `NOTES` in `wrangler.toml`:
```toml
[[kv_namespaces]]
binding = "NOTES"
id = "1be1571c40be4245a521e21973669935"
```

## Tools Implemented

1. **create_note** - Creates a new note with title and content, stores in KV with generated ID
2. **list_notes** - Lists all notes with IDs, titles, and timestamps, sorted by creation date
3. **get_note** - Retrieves full content of a specific note by ID with metadata
4. **delete_note** - Permanently removes a note by ID after checking it exists

All tools include:
- Input/output schemas with Zod validation
- Structured content alongside human-readable text
- Proper annotations (readOnlyHint for list/get, destructiveHint for delete)
- Clear error handling with actionable messages

## Reflection

- What I learned: A model picks tools only from their names, descriptions and schemas, so tool design matters most. Errors should tell the model the next step, and notes must live in Workers KV because requests can reach different copies of the Worker.
- What was hard and how I got past it: Claude guessed APIs that did not exist (the factory has no `env`, and the test worker had no KV binding), so I made it read the real type files in node_modules and fix them. I also learned by printing the real response that invalid input returns a normal result with isError: true, not a JSON-RPC error.
- What I will learn next on my own: How clients decide which tool to call, and how to give the handler access to `env` without building it on every request.
 
