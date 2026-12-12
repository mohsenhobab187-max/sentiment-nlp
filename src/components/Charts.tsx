import React from 'react';
import {
  ConfidenceBucket,
  DriverImpactItem,
  EmotionType,
  SentimentLabel,
} from '../types/farsiInsight';

export function SentimentDonutChart({
  distribution,
}: {
  distribution: Record<SentimentLabel, number>;
}) {
  const entries: Array<{ label: SentimentLabel; count: number; color: string }> = [
    { label: 'مثبت', count: distribution.مثبت, color: '#059669' },
    { label: 'منفی', count: distribution.منفی, color: '#E11D48' },
    { label: 'ترکیبی', count: distribution.ترکیبی, color: '#D97706' },
    { label: 'خنثی', count: distribution.خنثی, color: '#64748B' },
  ];
  const total = entries.reduce((s, e) => s + e.count, 0) || 1;

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          {entries.map((e) => {
            const pct = e.count / total;
            const dash = pct * circumference;
            const seg = (
              <circle
                key={e.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={e.color}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-offset}
              />
            );
            offset += dash;
            return seg;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-xl font-bold text-slate-900 font-mono-num">
            {total === 1 && entries.every((e) => e.count === 0) ? 0 : total}
          </span>
          <span className="text-[11px] text-slate-500">متن معتبر</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {entries.map((e) => {
          const pct = Math.round((e.count / total) * 100);
          return (
            <div key={e.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-slate-700 font-medium">
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: e.color }} />
                  <span>{e.label}</span>
                </div>
                <span className="text-slate-600 font-mono-num">
                  {e.count} ({pct}٪)
                </span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: e.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EmotionBarsChart({
  distribution,
}: {
  distribution: Record<EmotionType, number>;
}) {
  const entries = (Object.entries(distribution) as Array<[EmotionType, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const maxVal = Math.max(1, ...entries.map(([, v]) => v));

  return (
    <div className="space-y-2.5">
      {entries.map(([emotion, count]) => {
        const pct = Math.round((count / maxVal) * 100);
        return (
          <div key={emotion} className="grid grid-cols-12 items-center gap-3 text-xs">
            <span className="col-span-3 text-slate-700 font-medium truncate">{emotion}</span>
            <div className="col-span-7 h-2.5 bg-slate-100 rounded-sm overflow-hidden">
              <div
                className="h-full bg-blue-700 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="col-span-2 text-left text-slate-600 font-mono-num">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

export function DriverImpactChart({
  drivers,
  selectedDriver,
  onSelectDriver,
}: {
  drivers: DriverImpactItem[];
  selectedDriver: string | null;
  onSelectDriver: (name: string) => void;
}) {
  if (drivers.length === 0) {
    return <p className="text-xs text-slate-500 py-6 text-center">داده‌ای برای محاسبه پیشران‌های اثرگذار یافت نشد.</p>;
  }

  const maxAbs = Math.max(5, ...drivers.map((d) => Math.abs(d.impactScore)));

  return (
    <div className="space-y-2">
      {drivers.slice(0, 8).map((d) => {
        const isPos = d.impactScore >= 0;
        const barPct = Math.min(100, Math.round((Math.abs(d.impactScore) / maxAbs) * 100));
        const active = selectedDriver === d.name;

        return (
          <button
            key={d.name}
            type="button"
            onClick={() => onSelectDriver(d.name)}
            className={`w-full text-right p-2.5 rounded-lg border transition-colors ${
              active
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">{d.name}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 font-mono-num">{d.mentions} اشاره</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 font-mono-num">اطمینان {d.avgConfidence}٪</span>
              </div>
              <span
                className={`font-semibold font-mono-num ${
                  isPos ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {d.impactScore > 0 ? `+${d.impactScore}` : d.impactScore}٪ اثر
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 items-center">
              <div className="h-2 bg-slate-100 rounded-r-sm flex justify-end overflow-hidden">
                {!isPos && (
                  <div className="h-full bg-rose-600" style={{ width: `${barPct}%` }} />
                )}
              </div>
              <div className="h-2 bg-slate-100 rounded-l-sm flex justify-start overflow-hidden">
                {isPos && (
                  <div className="h-full bg-emerald-600" style={{ width: `${barPct}%` }} />
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function ConfidenceHistogramChart({ buckets }: { buckets: ConfidenceBucket[] }) {
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-2 items-end h-28 pt-2 border-b border-slate-200">
        {buckets.map((b, idx) => {
          const hPct = Math.round((b.count / maxCount) * 100);
          const barColor =
            idx >= 3 ? 'bg-emerald-600' : idx >= 2 ? 'bg-blue-700' : 'bg-amber-600';
          return (
            <div key={b.rangeLabel} className="flex flex-col items-center justify-end h-full gap-1">
              <span className="text-[11px] font-mono-num text-slate-600">{b.count}</span>
              <div className="w-full max-w-[36px] bg-slate-100 rounded-t-sm flex items-end h-20 overflow-hidden">
                <div className={`w-full ${barColor} transition-all`} style={{ height: `${Math.max(4, hPct)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-5 gap-2 text-center text-[11px] font-mono-num text-slate-500">
        {buckets.map((b) => (
          <span key={b.rangeLabel}>{b.rangeLabel}</span>
        ))}
      </div>
    </div>
  );
}

export function TrendLineChart({
  trends,
}: {
  trends: Array<{
    date: string;
    total: number;
    positive: number;
    negative: number;
    netScore: number;
  }>;
}) {
  if (trends.length === 0) {
    return <p className="text-xs text-slate-500 py-8 text-center">روند زمانی ثبت نشده است.</p>;
  }

  return (
    <div className="space-y-2.5 max-h-64 overflow-y-auto pl-1">
      {trends.map((t) => {
        const posPct = t.total > 0 ? Math.round((t.positive / t.total) * 100) : 0;
        const negPct = t.total > 0 ? Math.round((t.negative / t.total) * 100) : 0;
        return (
          <div key={t.date} className="text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-700 font-mono-num font-medium">{t.date}</span>
              <div className="flex items-center gap-2 text-slate-500 font-mono-num">
                <span>{t.total} نظر</span>
                <span aria-hidden="true">·</span>
                <span className={t.netScore >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  NSI {t.netScore > 0 ? `+${t.netScore}` : t.netScore}
                </span>
              </div>
            </div>
            <div className="h-2 bg-slate-100 rounded-sm overflow-hidden flex">
              <div className="bg-emerald-600 h-full" style={{ width: `${posPct}%` }} />
              <div className="bg-rose-600 h-full" style={{ width: `${negPct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
