export interface ConfigOptions {
  apiBaseUrl?: string;
  ingestToken?: string;
  wastedRelevanceThreshold?: number;
}

export const settings = {
  apiBaseUrl: process.env.AGENTXRAY_API_BASE_URL || "http://localhost:8000",
  ingestToken: process.env.AGENTXRAY_INGEST_TOKEN || "local-dev-token",
  wastedRelevanceThreshold: process.env.AGENTXRAY_WASTED_RELEVANCE_THRESHOLD
    ? parseFloat(process.env.AGENTXRAY_WASTED_RELEVANCE_THRESHOLD)
    : 0.3,
};

export function configure(options: ConfigOptions): void {
  if (options.apiBaseUrl !== undefined) {
    settings.apiBaseUrl = options.apiBaseUrl;
  }
  if (options.ingestToken !== undefined) {
    settings.ingestToken = options.ingestToken;
  }
  if (options.wastedRelevanceThreshold !== undefined) {
    settings.wastedRelevanceThreshold = options.wastedRelevanceThreshold;
  }
}
