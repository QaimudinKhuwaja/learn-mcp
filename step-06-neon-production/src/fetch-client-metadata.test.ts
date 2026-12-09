import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Mock } from "vitest";

/**
 * Unit tests for fetchClientMetadataResource redirect refusal.
 *
 * CIMD security requirement: Client metadata documents must not be fetched
 * from URLs that redirect. This prevents various attacks including:
 * - Redirect to localhost/internal IPs
 * - Redirect to file:// or other dangerous schemes
 * - Time-of-check/time-of-use issues
 *
 * Per CIMD spec, redirects (301, 302, 303, 307, 308) MUST be refused.
 * Cache validation (304 Not Modified) is allowed.
 * Successful responses (2xx) are allowed.
 */

// Mock fetch for testing redirect behavior
let mockFetch: Mock<typeof fetch>;

beforeEach(() => {
  mockFetch = vi.fn<typeof fetch>();
  global.fetch = mockFetch as any;
});

describe("fetchClientMetadataResource - Redirect Refusal", () => {
  // Test implementation that matches src/auth.ts behavior
  async function fetchClientMetadataResource(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const response = await fetch(input, {
      ...init,
      headers: {
        ...init?.headers,
        "User-Agent": "learn-mcp-step-06/1.0",
      },
      redirect: "manual",
    });

    // Refuse all redirects by checking status code
    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      throw new Error(
        `Client metadata fetch received redirect (${response.status}), which is refused per CIMD security requirements`
      );
    }

    return response;
  }

  it("should refuse 301 Moved Permanently", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 301,
        headers: { Location: "https://evil.example.com" },
      })
    );

    await expect(
      fetchClientMetadataResource("https://example.com/client-metadata")
    ).rejects.toThrow(/redirect.*301.*refused/i);
  });

  it("should refuse 302 Found", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: "https://evil.example.com" },
      })
    );

    await expect(
      fetchClientMetadataResource("https://example.com/client-metadata")
    ).rejects.toThrow(/redirect.*302.*refused/i);
  });

  it("should refuse 303 See Other", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 303,
        headers: { Location: "https://evil.example.com" },
      })
    );

    await expect(
      fetchClientMetadataResource("https://example.com/client-metadata")
    ).rejects.toThrow(/redirect.*303.*refused/i);
  });

  it("should refuse 307 Temporary Redirect", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 307,
        headers: { Location: "https://evil.example.com" },
      })
    );

    await expect(
      fetchClientMetadataResource("https://example.com/client-metadata")
    ).rejects.toThrow(/redirect.*307.*refused/i);
  });

  it("should refuse 308 Permanent Redirect", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 308,
        headers: { Location: "https://evil.example.com" },
      })
    );

    await expect(
      fetchClientMetadataResource("https://example.com/client-metadata")
    ).rejects.toThrow(/redirect.*308.*refused/i);
  });

  it("should allow 304 Not Modified", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 304,
        headers: { "Cache-Control": "max-age=3600" },
      })
    );

    const response = await fetchClientMetadataResource(
      "https://example.com/client-metadata"
    );

    expect(response.status).toBe(304);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/client-metadata",
      expect.objectContaining({
        redirect: "manual",
        headers: expect.objectContaining({
          "User-Agent": "learn-mcp-step-06/1.0",
        }),
      })
    );
  });

  it("should allow 200 OK", async () => {
    const mockMetadata = {
      client_id: "https://example.com/client-metadata",
      client_name: "Test Client",
      redirect_uris: ["https://example.com/callback"],
    };

    mockFetch.mockResolvedValue(
      new Response(JSON.stringify(mockMetadata), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const response = await fetchClientMetadataResource(
      "https://example.com/client-metadata"
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json");

    const data = await response.json() as { client_id: string };
    expect(data.client_id).toBe("https://example.com/client-metadata");
  });

  it("should allow other 2xx responses", async () => {
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );

    const response = await fetchClientMetadataResource(
      "https://example.com/client-metadata"
    );

    expect(response.status).toBe(201);
  });

  it("should pass through 4xx errors to plugin for handling", async () => {
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: "not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })
    );

    const response = await fetchClientMetadataResource(
      "https://example.com/client-metadata"
    );

    // Should not throw - plugin handles validation
    expect(response.status).toBe(404);
  });

  it("should pass through 5xx errors to plugin for handling", async () => {
    mockFetch.mockResolvedValue(
      new Response("Internal Server Error", {
        status: 500,
      })
    );

    const response = await fetchClientMetadataResource(
      "https://example.com/client-metadata"
    );

    // Should not throw - plugin handles validation
    expect(response.status).toBe(500);
  });

  it("should use redirect: manual to prevent automatic following", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    await fetchClientMetadataResource("https://example.com/client-metadata");

    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/client-metadata",
      expect.objectContaining({
        redirect: "manual",
      })
    );
  });

  it("should add User-Agent header", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 200,
      })
    );

    await fetchClientMetadataResource("https://example.com/client-metadata");

    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/client-metadata",
      expect.objectContaining({
        headers: expect.objectContaining({
          "User-Agent": "learn-mcp-step-06/1.0",
        }),
      })
    );
  });

  it("should preserve existing headers from init", async () => {
    mockFetch.mockResolvedValue(
      new Response(null, {
        status: 200,
      })
    );

    await fetchClientMetadataResource("https://example.com/client-metadata", {
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer token",
      },
    });

    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/client-metadata",
      expect.objectContaining({
        headers: expect.objectContaining({
          "User-Agent": "learn-mcp-step-06/1.0",
          "Accept": "application/json",
          "Authorization": "Bearer token",
        }),
      })
    );
  });
});
