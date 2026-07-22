interface DependencyWarningsBannerProps {
  warnings: string[];
}

export default function DependencyWarningsBanner({
  warnings,
}: DependencyWarningsBannerProps) {
  if (!warnings || warnings.length === 0) return null;

  return (
    <div className="bg-destructive/10 border border-destructive/30 text-destructive-foreground rounded-lg p-4 space-y-2">
      <div className="flex items-center space-x-2">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="w-5 h-5 text-destructive"
        >
          <path
            fillRule="evenodd"
            d="M9.401 3.003c1.155-2 4.043-2 5.197 0l7.355 12.748c1.154 2-.29 4.5-2.599 4.5H4.645c-2.309 0-3.752-2.5-2.598-4.5L9.4 3.003ZM12 8.25a.75.75 0 0 1 .75.75v3.75a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75Zm0 8.25a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"
            clipRule="evenodd"
          />
        </svg>
        <span className="font-semibold text-sm">Circular Dependencies Detected</span>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">
        The pipeline detected cycle import loops in the session files. These do not block optimization plan generation, but may indicate tight architectural coupling that could impact prompt layout efficiency.
      </p>
      <ul className="list-disc pl-5 pt-1 space-y-1">
        {warnings.map((w, idx) => (
          <li key={idx} className="text-xs font-mono break-all text-foreground">
            {w}
          </li>
        ))}
      </ul>
    </div>
  );
}
