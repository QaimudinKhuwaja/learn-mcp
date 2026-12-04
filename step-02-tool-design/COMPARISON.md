# Tool Design Comparison: Good vs Bad

This document compares a deliberately bad tool design (`note` in `bad-note-tool.ts`) with our well-designed `create_note` tool to demonstrate design principles that make tools more reliable.

**Note**: The bad tool is NOT registered in the server - it exists only for educational comparison.

**Disclaimer**: This comparison presents design arguments based on how LLMs reason about tools, not measurements from actual testing.

---

## Side-by-Side Comparison

| Aspect | Bad Tool (`note`) | Good Tool (`create_note`) |
|--------|-------------------|---------------------------|
| **Tool Name** | `note` | `create_note` |
| **Description** | None | "Create a new note with a title and content. Use this when..." |
| **Parameters** | `t`, `c` (no descriptions) | `title`, `content` (with detailed descriptions) |
| **Constraints** | `z.string()` (unlimited) | `z.string().min(1).max(200)` |
| **Output Schema** | None | Fully validated structure |
| **Structured Content** | Missing | Complete note object |
| **Error Handling** | Throws exceptions | Returns `isError: true` with guidance |
| **Success Message** | `"ok 123"` | Detailed confirmation with next steps |

---

## Why Good Design Matters

### 1. Tool Names and Selection

**Bad**: `note` is ambiguous - does it create, read, update, or delete notes?

When a user says "save this note", the LLM sees tools like `note`, `create_note`, `list_notes`, `get_note`, `delete_note`. The verb-less name `note` doesn't signal intent, forcing the LLM to guess or look deeper into documentation that may not exist.

**Good**: `create_note` clearly indicates the action (verb + noun).

The LLM can match user intent ("save this", "create a note") directly to the tool name without ambiguity.

---

### 2. Descriptions and Context

**Bad**: No description means the LLM must infer purpose from the name alone.

Without knowing *when* to use the tool or *what it's for*, the LLM may call it in wrong contexts or skip it when it should be used.

**Good**: "Create a new note... Use this when the user wants to save information, ideas, tasks..."

The description maps user intents ("remember this for later", "save these notes") directly to tool usage, reducing context mismatches.

---

### 3. Parameter Names and Descriptions

**Bad**: Single-letter names `t` and `c` with no descriptions.

The LLM must guess: Is `t` title, text, tag, or timestamp? Is `c` content, category, or code? Without guidance on length or format, the LLM can't construct valid inputs.

**Good**: `title` and `content` with explicit descriptions: "A short, descriptive title (1-200 characters)..."

The LLM knows exactly what each parameter expects, including constraints and best practices.

---

### 4. Schema Constraints

**Bad**: `z.string()` accepts any string - empty, gigabytes long, etc.

No validation means runtime failures: empty titles create bad data, oversized content causes storage failures. These failures happen *after* the tool is called, wasting the LLM's context and requiring recovery.

**Good**: `z.string().min(1).max(200)` validates inputs before execution.

Invalid inputs are rejected at the schema level with clear error messages. The LLM knows immediately what went wrong and can correct the input.

---

### 5. Structured Content

**Bad**: Returns only `"ok 123"` as text.

When the LLM needs to chain tools (create a note, then read it back), it must parse the text to extract the ID. String parsing is brittle and unreliable.

**Good**: Returns `structuredContent: { id, title, content, createdAt, updatedAt }`

The LLM can access `result.structuredContent.id` directly and pass it to the next tool. No parsing, no errors.

---

### 6. Error Handling

**Bad**: Throws exceptions, producing opaque JSON-RPC errors.

```json
{ "error": { "code": -32603, "message": "Internal error" } }
```

The LLM sees that *something* failed but doesn't know what, why, or how to recover. It can only report the failure to the user.

**Good**: Returns structured errors with actionable guidance.

```json
{
  "content": [{"text": "Error creating note: Storage quota exceeded"}],
  "isError": true
}
```

The LLM understands the specific problem (storage full) and can suggest solutions (delete old notes, use different storage).

---

### 7. Success Messages

**Bad**: `"ok 123"` confirms success but provides no context.

Users (and LLMs reasoning about next steps) don't know what "123" refers to or how to use it.

**Good**: 
```
✓ Note created successfully!
Title: Shopping List
ID: 1234-abcd
Created: 1/15/2024, 2:30:45 PM

Use get_note with ID "1234-abcd" to retrieve it later.
```

The confirmation includes what was created, the ID for future reference, and guidance on next steps.

---

## Why Each Flaw Makes Failures More Likely

**Vague name** → LLM picks wrong tool or skips the right one

**Missing description** → LLM uses tool in wrong contexts

**Cryptic parameters** → LLM constructs invalid inputs

**No constraints** → Runtime failures that could have been caught at validation

**No structured output** → Tool chaining breaks when LLM can't extract data

**Exception throwing** → LLM can't recover because it doesn't understand the error

**Poor messages** → LLM and users can't determine success or plan next actions

---

## Conclusion

Good tool design respects how LLMs reason about tools. Clear names, detailed descriptions, tight constraints, structured output, and graceful errors don't just make code better - they make tools more discoverable, more reliable, and more composable.

The bad tool demonstrates that shortcuts in design compound: each missing piece of information forces the LLM to guess, and each guess creates a chance for failure. The good tool eliminates guesswork at every step.

**These are design arguments, not measurements** - but the reasoning holds: reducing ambiguity and providing structure makes tools work better in practice.
