import { PROVIDERS, FALLBACK_PROVIDER } from "../constants/providers";

interface ProviderBadgeProps {
  provider: string;
  model?: string | null;
}

export default function ProviderBadge({ provider, model }: ProviderBadgeProps) {
  if (!provider) {
    return null;
  }
  const normProvider = provider.toLowerCase();
  const info = PROVIDERS[normProvider] || {
    ...FALLBACK_PROVIDER,
    id: provider,
    name: provider
  };

  return (
    <span
      className={`inline-flex items-center h-5 px-1.5 rounded-sm border text-[10px] font-mono font-medium ${info.badgeBg} ${info.badgeText} ${info.badgeBorder} select-none`}
    >
      <span className="capitalize">{info.name}</span>
      {model && (
        <>
          <span className="mx-1 text-muted opacity-50 select-none">·</span>
          <span className="text-[9px] opacity-75">{model}</span>
        </>
      )}
    </span>
  );
}
