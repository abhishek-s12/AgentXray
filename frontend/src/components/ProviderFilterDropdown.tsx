import { PROVIDERS } from "../constants/providers";

interface ProviderFilterDropdownProps {
  value: string;
  onChange: (val: string) => void;
}

export default function ProviderFilterDropdown({ value, onChange }: ProviderFilterDropdownProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 px-2 rounded bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground cursor-pointer focus:outline-none"
      data-testid="provider-filter-select"
    >
      <option value="">All providers</option>
      {Object.values(PROVIDERS)
        .filter((p) => p.id !== "custom")
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  );
}

