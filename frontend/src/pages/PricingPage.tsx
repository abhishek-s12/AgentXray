import { useProvidersPricing } from "../api/hooks";
import ProviderBadge from "../components/ProviderBadge";
import { formatCurrency } from "../lib/utils";
import { RotateCcw, HelpCircle, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export default function PricingPage() {
  const { data: pricing, isLoading, error, refetch } = useProvidersPricing();

  const formatDate = (unixMs: number) => {
    return new Date(unixMs).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    });
  };

  // Group pricing rows by provider
  const groupedPricing = pricing
    ? pricing.reduce((acc, row) => {
        const prov = row.provider.toLowerCase();
        if (!acc[prov]) {
          acc[prov] = [];
        }
        acc[prov].push(row);
        return acc;
      }, {} as Record<string, typeof pricing>)
    : {};

  // Sort groups and models within groups alphabetically
  const sortedProviderKeys = Object.keys(groupedPricing).sort();
  for (const prov of sortedProviderKeys) {
    groupedPricing[prov].sort((a, b) => a.model.localeCompare(b.model));
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 font-mono text-xs select-none">
      {/* Title */}
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center space-x-3">
          <Link
            to="/"
            className="p-1 rounded-sm hover:bg-card-hover border border-border text-muted hover:text-foreground transition-colors shrink-0 active-press-scale interactive-hover-transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-medium text-foreground">
              PRICING_REFERENCE
            </h1>
            <p className="text-[10px] text-muted mt-1 uppercase tracking-wider block">
              Active LLM token pricing grids per provider and model.
            </p>
          </div>
        </div>

        <button
          onClick={() => refetch()}
          className="h-8 px-3 rounded-sm bg-card hover:bg-card-hover border border-border text-xs font-mono text-foreground flex items-center space-x-1.5 transition-colors cursor-pointer active-press-scale interactive-hover-transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {isLoading && (
        <div className="space-y-4 animate-pulse">
          <div className="bg-card border border-border h-40 rounded-sm" />
          <div className="bg-card border border-border h-40 rounded-sm" />
        </div>
      )}

      {error && (
        <div className="bg-danger-bg border border-danger-border text-danger rounded-sm p-5 flex flex-col items-center justify-center space-y-2 shadow-sm">
          <HelpCircle className="w-8 h-8 text-danger" />
          <span className="font-semibold uppercase tracking-wider">Failed to Load Pricing</span>
          <p className="text-foreground/80">{error.message}</p>
        </div>
      )}

      {!isLoading && !error && sortedProviderKeys.length === 0 && (
        <div className="border border-dashed border-border rounded-sm p-12 text-center text-muted font-mono text-xs shadow-sm">
          No pricing configurations found.
        </div>
      )}

      {!isLoading && !error && sortedProviderKeys.map((providerKey) => {
        const rows = groupedPricing[providerKey];
        return (
          <div key={providerKey} className="bg-card border border-border rounded-sm p-5 space-y-4 select-none shadow-sm" data-testid={`pricing-group-${providerKey}`}>
            <h2 className="text-xs font-semibold font-mono text-primary uppercase tracking-wider capitalize border-b border-border pb-3">
              {providerKey} Models
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono text-left border-collapse">
                <thead>
                  <tr className="border-b border-border text-muted/80 text-[10px] uppercase tracking-wider h-10 select-none">
                    <th className="pb-2.5 font-medium w-1/4">Model Name</th>
                    <th className="pb-2.5 text-right font-medium">Input / M</th>
                    <th className="pb-2.5 text-right font-medium">Output / M</th>
                    <th className="pb-2.5 text-right font-medium">Reasoning / M</th>
                    <th className="pb-2.5 text-right font-medium">Effective From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map((r, idx) => (
                    <tr key={idx} className="hover:bg-card-hover/40 transition-colors h-12 group interactive-hover-transition active-press-scale" data-testid="pricing-row">
                      <td className="py-2">
                        <ProviderBadge provider={r.provider} model={r.model} />
                      </td>
                      <td className="py-2 text-right text-foreground/90 font-tnum">
                        {formatCurrency(r.input_price_per_million)}
                      </td>
                      <td className="py-2 text-right text-foreground/90 font-tnum">
                        {formatCurrency(r.output_price_per_million)}
                      </td>
                      <td className="py-2 text-right text-muted font-tnum">
                        {r.reasoning_price_per_million !== null && r.reasoning_price_per_million !== undefined
                          ? formatCurrency(r.reasoning_price_per_million)
                          : "—"}
                      </td>
                      <td className="py-2 text-right text-muted font-tnum">
                        {formatDate(r.effective_from)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

