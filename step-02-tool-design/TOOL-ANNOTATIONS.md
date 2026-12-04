# Tool Annotations and Structured Content

## API Sources

All APIs verified from actual type definitions in `node_modules/@modelcontextprotocol/server`:

### 1. registerTool Signature
**File**: `node_modules/@modelcontextprotocol/server/dist/mcp-BCJHyo7l.d.mts` (lines 3373-3383)

```typescript
registerTool<OutputArgs extends StandardSchemaWithJSON, InputArgs extends StandardSchemaWithJSON | undefined = undefined>(
  name: string, 
  config: {
    title?: string;
    description?: string;
    inputSchema?: InputArgs;
    outputSchema?: OutputArgs;  // ← Validates structured content
    annotations?: ToolAnnotations;  // ← Hints for LLMs
    icons?: Icon[];
    scopeChallenge?: ScopeChallengeHandler;
    _meta?: Record<string, unknown>;
  }, 
  cb: ToolCallback<InputArgs>
): RegisteredTool;
```

### 2. ToolAnnotations Type
**File**: `node_modules/@modelcontextprotocol/core/dist/schemas-DBHuY3cl.d.mts` (lines 2324-2325)

```typescript
{
  readOnlyHint: z.ZodOptional<z.ZodBoolean>;
  destructiveHint: z.ZodOptional<z.ZodBoolean>;
}
```

### 3. Tool Result Format
**Example from**: `node_modules/@modelcontextprotocol/server/dist/mcp-BCJHyo7l.d.mts` (lines 3363-3368)

```typescript
return {
  content: [{ type: 'text', text: JSON.stringify(output) }],
  structuredContent: output  // ← Validated against outputSchema
};
```

## How Claude and ChatGPT Use These Hints

### readOnlyHint: true

**Purpose**: Signals that a tool only reads data and makes no changes to system state.

**How LLMs use it**:
- **Safety**: Can be called speculatively without user confirmation since it's safe
- **Caching**: LLM clients may cache results more aggressively
- **Parallel execution**: Safe to call multiple read-only tools in parallel
- **Retries**: Can safely retry on failure without side effects
- **User prompts**: Less likely to require "are you sure?" confirmation dialogs

**Example**: `list_notes` and `get_note` have this annotation because they only retrieve data from KV without modifying anything.

### destructiveHint: true

**Purpose**: Signals that a tool makes permanent changes that cannot be easily undone.

**How LLMs use it**:
- **Confirmation**: May ask user "Are you sure?" before execution
- **Caution**: Treated with extra care in autonomous workflows
- **Logging**: Often logged more prominently for audit trails
- **User interface**: May be highlighted in red or with warning icons
- **Undo prompts**: May offer to create backups or suggest undo operations
- **Rate limiting**: May apply stricter rate limits to prevent accidents

**Example**: `delete_note` has this annotation because it permanently removes data from KV storage.

### No annotations (default)

**Purpose**: Tool may modify state but changes are either reversible or low-risk.

**How LLMs use it**:
- **Moderate caution**: Not as freely callable as read-only, but not as restricted as destructive
- **Context-dependent**: LLM decides based on the description and user intent
- **Balanced approach**: May batch with other operations, but not as aggressively as read-only

**Example**: `create_note` has no special annotations because creating a note is a normal state change that can be corrected by deleting the note if needed.

## Structured Content Benefits

### 1. Type Safety
The `outputSchema` validates that tools return the correct structure. If a tool returns data that doesn't match the schema, it fails at runtime with a clear error.

### 2. Programmatic Access
LLMs can parse structured content reliably without regex or string parsing:

```typescript
// Instead of parsing: "ID: abc-123" from text
const noteId = result.structuredContent.id;  // Direct access

// Instead of counting lines: "Found 3 notes:\n..."
const count = result.structuredContent.totalCount;  // Exact number
```

### 3. Composability
Structured output from one tool can be passed directly as structured input to another:

```typescript
// Get note IDs from list
const { notes } = await callTool('list_notes');

// Use those IDs to fetch details
for (const { id } of notes) {
  await callTool('get_note', { id });
}
```

### 4. Human + Machine Readable
Each tool returns both:
- **content**: Human-readable text summary (shown to users)
- **structuredContent**: Machine-parseable data (used by LLM for next steps)

## Implementation in Our Tools

### list_notes (read-only)
- **Annotation**: `readOnlyHint: true`
- **Text**: "Found 2 notes:\n\n1. Shopping List..."
- **Structured**: `{ notes: [{ id, title, createdAt }], totalCount: 2 }`

### get_note (read-only)
- **Annotation**: `readOnlyHint: true`
- **Text**: "# Shopping List\n\nMilk, eggs, bread..."
- **Structured**: `{ id, title, content, createdAt, updatedAt }`

### create_note (normal)
- **Annotation**: None
- **Text**: "✓ Note created successfully!\n\nTitle: Shopping List..."
- **Structured**: `{ id, title, content, createdAt, updatedAt }`

### delete_note (destructive)
- **Annotation**: `destructiveHint: true`
- **Text**: "✓ Note 'abc-123' has been permanently deleted."
- **Structured**: `{ id, deleted: true }`

## Testing Structured Content

Our tests verify both text summaries and structured content:

```typescript
// Verify text for humans
expect(result.content[0].text).toContain("Note created successfully");

// Verify structured data for machines
expect(result.structuredContent.title).toBe("Test Note");
expect(result.structuredContent.content).toBe("This is test content for the note.");
expect(result.structuredContent.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
```

This dual verification ensures both the human-facing UX and machine-readable API work correctly.
