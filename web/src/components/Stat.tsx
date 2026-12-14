import { formatCount } from "../lib/time";

export function Stat({ n, label, singular }: { n: number | undefined; label: string; singular?: string }) {
  if (n === undefined) return null;
  const word = n === 1 && singular ? singular : label;
  return (
    <span className="stat">
      <span className="stat-n">{formatCount(n)}</span> {word}
    </span>
  );
}
