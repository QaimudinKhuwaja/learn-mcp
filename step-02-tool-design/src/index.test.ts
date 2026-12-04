import { describe, it, expect } from "vitest";
import { SELF } from "cloudflare:test";

/**
 * Parse Server-Sent Events (SSE) response to extract JSON from data: lines
 */
function parseSseResponse(sseText: string): any {
  const lines = sseText.split("\n");
  for (const line of lines) {
    if (line.startsWith("data: ")) {
      const jsonText = line.substring(6); // Remove "data: " prefix
      return JSON.parse(jsonText);
    }
  }
  throw new Error("No data: line found in SSE response");
}

/**
 * Helper to fetch and validate response status before parsing
 */
async function fetchMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  id: number
): Promise<any> {
  const response = await SELF.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Host": "localhost",
        "Accept": "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args,
        },
      }),
    })
  );

  // Check HTTP status first
  if (response.status !== 200) {
    const body = await response.text();
    throw new Error(
      `HTTP ${response.status}: ${response.statusText}\n\nBody: ${body}`
    );
  }

  const text = await response.text();

  // Check if it's SSE format
  if (!text.includes("data: ")) {
    throw new Error(
      `Response is not SSE format. Status: ${response.status}\n\nBody: ${text}`
    );
  }

  return parseSseResponse(text);
}

describe("MCP Server - Notes Tools", () => {
  it("should handle create_note with invalid input (empty title)", async () => {
    const result = await fetchMcpTool(
      "create_note",
      {
        title: "",
        content: "Some content",
      },
      100
    );

    // DEBUG: Print actual response structure
    console.log("Empty title response:", JSON.stringify(result, null, 2));

    // SDK validation error - returned as isError result for tools/call (not JSON-RPC error)
    expect(result.result).toBeDefined();
    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("Input validation error");
    expect(result.result.content[0].text).toContain("create_note");
  });

  it("should handle create_note with invalid input (too long content)", async () => {
    const result = await fetchMcpTool(
      "create_note",
      {
        title: "Test",
        content: "x".repeat(50001), // Exceeds 50,000 char limit
      },
      101
    );

    // DEBUG: Print actual response structure
    console.log("Too long content response:", JSON.stringify(result, null, 2));

    // SDK validation error - returned as isError result for tools/call (not JSON-RPC error)
    expect(result.result).toBeDefined();
    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toContain("Input validation error");
    expect(result.result.content[0].text).toContain("create_note");
  });

  it("should handle get_note with missing ID", async () => {
    const result = await fetchMcpTool(
      "get_note",
      { id: "nonexistent-id-12345" },
      102
    );

    // Runtime error - isError result, not JSON-RPC error
    expect(result.result).toBeDefined();
    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toBe(
      'Note with ID "nonexistent-id-12345" not found. Use list_notes to see available notes.'
    );
  });

  it("should handle delete_note with missing ID", async () => {
    const result = await fetchMcpTool(
      "delete_note",
      { id: "nonexistent-id-67890" },
      103
    );

    // Runtime error - isError result, not JSON-RPC error
    expect(result.result).toBeDefined();
    expect(result.result.isError).toBe(true);
    expect(result.result.content[0].text).toBe(
      'Note with ID "nonexistent-id-67890" not found. It may have already been deleted. Use list_notes to see available notes.'
    );
  });

  it("should create, list, get, and delete notes with structured content", async () => {
    // 1. Create a note
    const createResult = await fetchMcpTool(
      "create_note",
      {
        title: "Test Note",
        content: "This is test content for the note.",
      },
      1
    );

    expect(createResult.result).toBeDefined();
    expect(createResult.result.content[0].text).toContain(
      "Note created successfully"
    );

    // Verify structured content for create_note
    expect(createResult.result.structuredContent).toBeDefined();
    expect(createResult.result.structuredContent.id).toBeDefined();
    expect(createResult.result.structuredContent.title).toBe("Test Note");
    expect(createResult.result.structuredContent.content).toBe(
      "This is test content for the note."
    );
    expect(createResult.result.structuredContent.createdAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    );
    expect(createResult.result.structuredContent.updatedAt).toBe(
      createResult.result.structuredContent.createdAt
    );

    const noteId = createResult.result.structuredContent.id;
    const createdAt = createResult.result.structuredContent.createdAt;

    // 2. List notes (should show the created note)
    const listResult = await fetchMcpTool("list_notes", {}, 2);
    expect(listResult.result.content[0].text).toContain("Test Note");
    expect(listResult.result.content[0].text).toContain(noteId);

    // Verify structured content for list_notes
    expect(listResult.result.structuredContent).toBeDefined();
    expect(listResult.result.structuredContent.notes).toHaveLength(1);
    expect(listResult.result.structuredContent.notes[0].id).toBe(noteId);
    expect(listResult.result.structuredContent.notes[0].title).toBe(
      "Test Note"
    );
    expect(listResult.result.structuredContent.notes[0].createdAt).toBe(
      createdAt
    );
    expect(listResult.result.structuredContent.totalCount).toBe(1);

    // 3. Get the specific note
    const getResult = await fetchMcpTool("get_note", { id: noteId }, 3);
    expect(getResult.result.content[0].text).toContain("Test Note");
    expect(getResult.result.content[0].text).toContain("This is test content");

    // Verify structured content for get_note
    expect(getResult.result.structuredContent).toBeDefined();
    expect(getResult.result.structuredContent.id).toBe(noteId);
    expect(getResult.result.structuredContent.title).toBe("Test Note");
    expect(getResult.result.structuredContent.content).toBe(
      "This is test content for the note."
    );
    expect(getResult.result.structuredContent.createdAt).toBe(createdAt);
    expect(getResult.result.structuredContent.updatedAt).toBe(createdAt);

    // 4. Delete the note
    const deleteResult = await fetchMcpTool("delete_note", { id: noteId }, 4);
    expect(deleteResult.result.content[0].text).toContain(
      "permanently deleted"
    );

    // Verify structured content for delete_note
    expect(deleteResult.result.structuredContent).toBeDefined();
    expect(deleteResult.result.structuredContent.id).toBe(noteId);
    expect(deleteResult.result.structuredContent.deleted).toBe(true);

    // 5. Try to get the deleted note (should fail)
    const getDeletedResult = await fetchMcpTool(
      "get_note",
      { id: noteId },
      5
    );
    expect(getDeletedResult.result.content[0].text).toContain("not found");
    expect(getDeletedResult.result.isError).toBe(true);
  });
});
