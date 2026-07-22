export interface ProviderInfo {
  id: string;
  name: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
}

export const PROVIDERS: Record<string, ProviderInfo> = {
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    badgeBg: "bg-orange-500/10",
    badgeText: "text-orange-400",
    badgeBorder: "border-orange-500/20"
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    badgeBg: "bg-emerald-500/10",
    badgeText: "text-emerald-400",
    badgeBorder: "border-emerald-500/20"
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    badgeBg: "bg-blue-500/10",
    badgeText: "text-blue-400",
    badgeBorder: "border-blue-500/20"
  },
  ollama: {
    id: "ollama",
    name: "Ollama",
    badgeBg: "bg-purple-500/10",
    badgeText: "text-purple-400",
    badgeBorder: "border-purple-500/20"
  },
  custom: {
    id: "custom",
    name: "Custom",
    badgeBg: "bg-neutral-500/10",
    badgeText: "text-neutral-400",
    badgeBorder: "border-neutral-500/20"
  }
};

export const FALLBACK_PROVIDER: ProviderInfo = {
  id: "custom",
  name: "Custom",
  badgeBg: "bg-neutral-500/10",
  badgeText: "text-neutral-400",
  badgeBorder: "border-neutral-500/20"
};
