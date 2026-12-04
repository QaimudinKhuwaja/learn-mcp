https://learn-mcp-step-03.qaimudin-khuwaja.workers.dev/mcp

## How to Run, Test, and Deploy

### Setup
```bash
cd step-03-resources-and-prompts
npm install

# Create a new KV namespace for this step
wrangler kv namespace create NOTES

# Update wrangler.toml with the returned namespace ID
# Replace PLACEHOLDER_KV_NAMESPACE_ID with the actual ID
```

### Local Development
```bash
npm run dev
# Server runs at http://localhost:8787/mcp
```

### Type Checking
```bash
npm run typecheck
```

### Testing
```bash
npm test
```

### Deploy
```bash
npm run deploy
# Deploys to learn-mcp-step-03.qaimudin-khuwaja.workers.dev
```

## Why MCP Prompts Are Rarely Used Today

Prompts are still in the spec and not deprecated, but few servers use them today. Skills served over MCP (step 10) have largely taken over the job prompts were meant for.

**Key differences between prompts and skills:**

**Who picks it:**
- Prompts: The user explicitly picks them (like a slash command)
- Skills: The model loads them when it needs them

**When it loads:**
- Prompts: Pre-defined and always available in the server
- Skills: Loaded on demand by the model based on the task

**Why skills work better across clients:**
- Skills can include full procedural knowledge, not just message templates
- Better client support and integration
- The model decides when to use them, reducing friction
- Can be scoped per company (step 10 covers this)

## Tool, Resource, or Prompt? Feature Decision Guide

### Tools (Model-Controlled)
**Features:**
- `create_note` - Tool
- `get_note` - Tool
- `list_notes` - Tool
- `delete_note` - Tool

**Why tools:**
The model should autonomously decide when to create, read, list, or delete notes based on the user's request. These are actions that happen as part of fulfilling user intent, not reference data the user explicitly attaches.

### Resources (User/App-Controlled)
**Features:**
- `note://{id}` - Resource template

**Why a resource:**
A specific note is reference data the user might want to explicitly attach to a conversation ("here's the meeting notes from last week, help me draft follow-up emails"). Resources give users explicit control over what context is added, while keeping the tools available for when the model should autonomously fetch notes.

### Prompts (User-Controlled)
**Features:**
- `summarize_notes` - Prompt

**Why a prompt:**
This is a repeatable workflow users might want to trigger with one action. However, as the step notes mention, this would be better as a skill (step 10), which is why prompts are rarely used in modern MCP servers. We include it here to learn the primitive, but skills are the modern approach.

**What should move:**
The `summarize_notes` prompt would be better implemented as a skill in step 10, where it would be loaded by the model when needed rather than requiring explicit user selection.

## Anything to Move?

**get_note (tool) vs note://{id} (resource) - Should one replace the other?**
No. They serve different control mechanisms and complement each other:
- `get_note` tool: The model autonomously fetches a note when needed to fulfill the user's request
- `note://{id}` resource: The user explicitly attaches a specific note as reference context (e.g., "here's the meeting notes, help me draft follow-ups")

Both are needed. If we only had the tool, users couldn't explicitly attach notes they want as context. If we only had the resource, the model couldn't autonomously fetch notes when it determines they're needed.

**Other tools - Should any become resources?**
- `create_note`, `delete_note`: No. Resources are read-only. These are write actions.
- `list_notes`: No. This is a discovery operation the model performs, not reference data the user attaches.

**Current categorization is correct.** Each feature is in the right primitive based on who controls it (model vs user/app) and whether it's read-only data or an action.

## Reflection

- 

- 

- 
