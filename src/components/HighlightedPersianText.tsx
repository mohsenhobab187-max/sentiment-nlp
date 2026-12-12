import { splitTextWithEvidenceHighlights } from '../engines/sentiment';

interface HighlightedPersianTextProps {
  text: string;
  matchedPositive?: string[];
  matchedNegative?: string[];
  enabled?: boolean;
}

export function HighlightedPersianText({
  text,
  matchedPositive = [],
  matchedNegative = [],
  enabled = true,
}: HighlightedPersianTextProps) {
  if (!enabled || (matchedPositive.length === 0 && matchedNegative.length === 0)) {
    return <span>{text}</span>;
  }

  const spans = splitTextWithEvidenceHighlights(text, matchedPositive, matchedNegative);

  return (
    <span>
      {spans.map((span, idx) => {
        if (span.polarity === 'positive') {
          return (
            <mark
              key={idx}
              className="bg-emerald-50 text-emerald-900 border-b border-emerald-500 px-0.5 rounded-sm font-medium"
            >
              {span.text}
            </mark>
          );
        }
        if (span.polarity === 'negative') {
          return (
            <mark
              key={idx}
              className="bg-rose-50 text-rose-900 border-b border-rose-500 px-0.5 rounded-sm font-medium"
            >
              {span.text}
            </mark>
          );
        }
        return <span key={idx}>{span.text}</span>;
      })}
    </span>
  );
}
