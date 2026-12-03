import { describe, it, expect } from "vitest";
import worker from "./index";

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

describe("MCP Server - Concurrent Request Isolation", () => {
  it("should handle 20 concurrent greet requests without mixing names", async () => {
    // Generate 20 unique names
    const names = Array.from({ length: 20 }, (_, i) => `User${i}`);

    // Create 20 concurrent requests to the greet tool
    const requests = names.map((name, index) => {
      const request = new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Host": "localhost",
          "Accept": "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: index,
          method: "tools/call",
          params: {
            name: "greet",
            arguments: { name },
          },
        }),
      });
      return worker.fetch(request);
    });

    // Execute all requests concurrently
    const responses = await Promise.all(requests);

    // Parse all SSE responses to extract JSON
    const results = await Promise.all(
      responses.map(async (res) => {
        const sseText = await res.text();
        return parseSseResponse(sseText);
      })
    );

    // Verify each response contains its own name
    for (let i = 0; i < names.length; i++) {
      const result = results[i];
      const expectedName = names[i];

      // Check the response structure
      expect(result.jsonrpc).toBe("2.0");
      expect(result.id).toBe(i);
      expect(result.result).toBeDefined();

      // Check the content contains the correct name
      const content = result.result.content;
      expect(content).toBeDefined();
      expect(Array.isArray(content)).toBe(true);
      expect(content.length).toBeGreaterThan(0);

      const text = content[0].text;

      // Check this response has the EXACT expected greeting
      const expectedGreeting = `Hello, ${expectedName}!`;
      expect(text).toContain(expectedGreeting);

      // Ensure no other names leaked into this response
      // Use exact greeting pattern to avoid false positives (e.g., "User1" substring in "User10")
      for (let j = 0; j < names.length; j++) {
        if (i !== j) {
          const otherGreeting = `Hello, ${names[j]}!`;
          expect(text).not.toContain(otherGreeting);
        }
      }
    }
  });
});
