# Error Handling in MCP Tools

## Two Types of Errors

MCP tools can encounter two distinct types of errors, each with different handling and response formats:

### 1. Schema Validation Errors (SDK-handled)

**When**: Input fails `inputSchema` validation before the tool handler executes.

**Handled by**: The MCP SDK automatically validates input against the tool's `inputSchema` using Zod.

**Response format**: JSON-RPC error (not a tool result)
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "error": {
    "code": -32602,
    "message": "String must contain at least 1 character(s)"
  }
}
```

**Client sees**: `result.error` (not `result.result`)

**Examples**:
- Empty title when min length is 1
- Content exceeding 50,000 characters
- Missing required fields
- Wrong data types (string vs number)

**Error messages** (from Zod):
- `"String must contain at least 1 character(s)"` - Empty string when min(1)
- `"String must contain at most 50000 character(s)"` - String too long
- `"Required"` - Missing required field
- `"Expected string, received number"` - Type mismatch

**Code location**: SDK validates in `node_modules/@modelcontextprotocol/server` before calling the tool handler.

**Tool handler never executes** when schema validation fails.

---

### 2. Runtime Errors (Tool-handled)

**When**: Tool handler detects a logical error during execution (note not found, operation failed, etc.).

**Handled by**: The tool handler's code explicitly returns an error result.

**Response format**: Tool result with `isError: true`
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "Note with ID \"abc\" not found. Use list_notes to see available notes."
      }
    ],
    "isError": true
  }
}
```

**Client sees**: `result.result.isError === true`

**Examples**:
- Note ID not found in KV
- KV storage operation failure
- Unexpected runtime exception

**Error message requirements**:
1. **Clear**: State exactly what went wrong
2. **Actionable**: Tell the model what to do next
3. **Specific**: Include relevant IDs/names in quotes

**Good error messages**:
- ✓ `"Note with ID \"abc-123\" not found. Use list_notes to see available notes."`
- ✓ `"Note with ID \"xyz-789\" not found. It may have already been deleted. Use list_notes to see available notes."`

**Bad error messages**:
- ✗ `"Note not found"` (not actionable)
- ✗ `"Error"` (not clear)
- ✗ `"Invalid ID"` (not specific)

---

## Implementation in Our Tools

### create_note
**Schema validation**: Title (1-200 chars), content (1-50,000 chars)
- Empty title → SDK returns JSON-RPC error -32602
- Too-long content → SDK returns JSON-RPC error -32602

**Runtime errors**: None currently (KV.put failures caught in try/catch)

### get_note
**Schema validation**: ID (1-100 chars)
- Empty ID → SDK returns JSON-RPC error -32602

**Runtime errors**: 
```typescript
if (!note) {
  return {
    content: [{
      type: "text",
      text: `Note with ID "${id}" not found. Use list_notes to see available notes.`
    }],
    isError: true
  };
}
```

### list_notes
**Schema validation**: None (no input parameters)

**Runtime errors**: KV.list failures caught in try/catch
```typescript
catch (error) {
  return {
    content: [{
      type: "text",
      text: `Error listing notes: ${error instanceof Error ? error.message : "Unknown error"}`
    }],
    isError: true
  };
}
```

### delete_note
**Schema validation**: ID (1-100 chars)
- Empty ID → SDK returns JSON-RPC error -32602

**Runtime errors**:
```typescript
if (!existingNote) {
  return {
    content: [{
      type: "text",
      text: `Note with ID "${id}" not found. It may have already been deleted. Use list_notes to see available notes.`
    }],
    isError: true
  };
}
```

---

## Testing Error Cases

### Schema Validation Errors (test JSON-RPC error)
```typescript
const result = await fetchMcpTool("create_note", { title: "", content: "x" }, 1);
expect(result.error).toBeDefined();
expect(result.error.code).toBe(-32602);
expect(result.error.message).toContain("String must contain at least 1 character(s)");
```

### Runtime Errors (test isError result)
```typescript
const result = await fetchMcpTool("get_note", { id: "nonexistent" }, 1);
expect(result.result).toBeDefined();
expect(result.result.isError).toBe(true);
expect(result.result.content[0].text).toBe(
  'Note with ID "nonexistent" not found. Use list_notes to see available notes.'
);
```

---

## Why No Throwing?

Tools should **never throw exceptions** for expected error conditions. Instead:

1. **Catch all exceptions** in the tool handler
2. **Return structured error results** with `isError: true`
3. **Provide actionable error messages** that guide the model

**Why?**
- Thrown exceptions create opaque errors the model can't reason about
- `isError: true` results are structured data the model can parse
- Clear error messages enable the model to take corrective action (call list_notes, retry, etc.)

**Example - Don't throw**:
```typescript
// ❌ BAD - throws exception
if (!note) {
  throw new Error("Note not found");
}
```

**Example - Return error result**:
```typescript
// ✓ GOOD - returns structured error
if (!note) {
  return {
    content: [{
      type: "text",
      text: `Note with ID "${id}" not found. Use list_notes to see available notes.`
    }],
    isError: true
  };
}
```

---

## Error Handling Checklist

For every tool:

- [ ] Input validation is defined in `inputSchema` (SDK handles validation)
- [ ] All expected error conditions return `isError: true` results
- [ ] Error messages are clear, specific, and actionable
- [ ] Error messages include relevant IDs/names in quotes
- [ ] Error messages suggest next steps (e.g., "Use list_notes to see available notes")
- [ ] All exceptions are caught in try/catch blocks
- [ ] Caught exceptions return `isError: true` results (never re-throw)
- [ ] Tests verify exact error messages for both schema and runtime errors

---

## SDK Validation Implementation

**Source**: `node_modules/@modelcontextprotocol/server/dist/mcp-BCJHyo7l.d.mts`

The SDK uses Zod's `~standard.validate` to check incoming arguments when a `tools/call` arrives (line 1374). When validation fails, the SDK returns a JSON-RPC error with:
- **code**: `-32602` (INVALID_PARAMS)
- **message**: The Zod validation error message

This happens **before** the tool handler executes, so the handler never sees invalid input.
