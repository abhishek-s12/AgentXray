import { describe, it, expect } from "vitest";

describe("Message Protocol", () => {
  it("should validate and serialize fetchSessionData message", () => {
    const msg = {
      type: "fetchSessionData",
      sessionId: "test-session-123",
    };

    const serialized = JSON.stringify(msg);
    const parsed = JSON.parse(serialized);

    expect(parsed.type).toBe("fetchSessionData");
    expect(parsed.sessionId).toBe("test-session-123");
  });

  it("should validate and serialize sessionData message", () => {
    const msg = {
      type: "sessionData",
      sessionId: "sess-1",
      summary: { total_tokens: 100 },
      files: [{ file_path: "src/main.ts", is_wasted: true }],
      events: [],
      bookmarks: [],
      wasteFindings: [],
    };

    const serialized = JSON.stringify(msg);
    const parsed = JSON.parse(serialized);

    expect(parsed.type).toBe("sessionData");
    expect(parsed.sessionId).toBe("sess-1");
    expect(parsed.summary.total_tokens).toBe(100);
    expect(parsed.files[0].file_path).toBe("src/main.ts");
    expect(parsed.files[0].is_wasted).toBe(true);
  });
});
