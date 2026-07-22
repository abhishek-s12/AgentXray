import { Split } from "lucide-react";

interface CrossProviderCompareBannerProps {
  provider1: string;
  provider2: string;
  model1?: string | null;
  model2?: string | null;
}

export default function CrossProviderCompareBanner({
  provider1,
  provider2,
  model1,
  model2,
}: CrossProviderCompareBannerProps) {
  const p1Label = model1 ? `${provider1} (${model1})` : provider1;
  const p2Label = model2 ? `${provider2} (${model2})` : provider2;

  return (
    <div
      className="bg-accent/40 border border-primary/20 rounded-lg p-4 flex items-center space-x-3 text-foreground select-none"
      data-testid="cross-provider-compare-banner"
    >
      <div className="p-2 bg-primary/10 text-primary rounded-full shrink-0">
        <Split className="w-5 h-5" />
      </div>
      <div>
        <h4 className="text-sm font-bold font-mono uppercase tracking-wider text-primary">
          CROSS_PROVIDER_COMPARISON
        </h4>
        <p className="text-xs mt-0.5 text-foreground/90 font-mono">
          Comparing <span className="font-bold capitalize">{p1Label}</span> vs{" "}
          <span className="font-bold capitalize">{p2Label}</span> for this task.
        </p>
      </div>
    </div>
  );
}
