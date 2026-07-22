import { describe, it, expect } from "vitest";
import { PROVIDERS, FALLBACK_PROVIDER } from "./providers";

describe("Providers Constants", () => {
  it("defines styling configs for all known providers", () => {
    const keys = ["anthropic", "openai", "gemini", "ollama", "custom"];
    for (const key of keys) {
      expect(PROVIDERS[key]).toBeDefined();
      expect(PROVIDERS[key].id).toBe(key);
      expect(typeof PROVIDERS[key].badgeBg).toBe("string");
      expect(typeof PROVIDERS[key].badgeText).toBe("string");
      expect(typeof PROVIDERS[key].badgeBorder).toBe("string");
    }
  });

  it("provides fallback provider settings for custom/unknown entries", () => {
    expect(FALLBACK_PROVIDER).toBeDefined();
    expect(FALLBACK_PROVIDER.id).toBe("custom");
    expect(FALLBACK_PROVIDER.name).toBe("Custom");
  });
});
