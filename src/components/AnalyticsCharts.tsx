import React from 'react';
import type { DashboardPayload } from '../types';

interface AnalyticsChartsProps {
  data: DashboardPayload;
  compact?: boolean;
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({ data, compact = false }) => {
  const mathsPct = data.subjectPercentages.Maths;
  const sciencePct = data.subjectPercentages.Science;
  const overall = data.overallPercent;

  // Score trend SVG points
  const trend = data.scoreTrend;
  const chartW = 320;
  const chartH = 110;
  const pad = 16;
  const trendPoints =
    trend.length > 0
      ? trend.map((pt, idx) => {
          const x =
            trend.length === 1
              ? chartW / 2
              : pad + (idx / (trend.length - 1)) * (chartW - pad * 2);
          const y = chartH - pad - (Math.min(100, Math.max(0, pt.percentage)) / 100) * (chartH - pad * 2);
          return { x, y, pt };
        })
      : [];
  const polyline = trendPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  // Radar SVG (pentagon)
  const radar = data.radarMetrics;
  const cx = 90;
  const cy = 90;
  const rMax = 62;
  const radarVertices = radar.map((m, i) => {
    const angle = (i / radar.length) * Math.PI * 2 - Math.PI / 2;
    const r = (Math.max(8, m.value) / 100) * rMax;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * (rMax + 18),
      ly: cy + Math.sin(angle) * (rMax + 18),
      label: m.label,
      value: m.value,
    };
  });
  const radarPoly = radarVertices.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');

  const ringCircumference = 2 * Math.PI * 38;
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, overall)) / 100);

  return (
    <div className={`grid gap-4 ${compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1 lg:grid-cols-3'}`}>
      {/* Overall Ring & Subject Bars */}
      <div className="rounded-3xl border border-white/10 bg-[#12152e]/95 p-5">
        <div className="flex items-center gap-4">
          <svg width="92" height="92" viewBox="0 0 92 92" className="shrink-0">
            <circle cx="46" cy="46" r="38" stroke="rgba(255,255,255,0.1)" strokeWidth="8" fill="none" />
            <circle
              cx="46"
              cy="46"
              r="38"
              stroke="url(#piRingScore)"
              strokeWidth="8"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 46 46)"
              style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1)' }}
            />
            <defs>
              <linearGradient id="piRingScore" x1="0" y1="0" x2="92" y2="92">
                <stop offset="0%" stopColor="#5b5bff" />
                <stop offset="100%" stopColor="#aa88ff" />
              </linearGradient>
            </defs>
            <text
              x="46"
              y="51"
              textAnchor="middle"
              className="fill-white text-lg font-bold"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {overall}%
            </text>
          </svg>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-xs text-slate-300">
                <span>Maths</span>
                <span className="font-mono-ui tabular-nums">{mathsPct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#5b5bff] transition-all duration-700"
                  style={{ width: `${mathsPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs text-slate-300">
                <span>Science</span>
                <span className="font-mono-ui tabular-nums">{sciencePct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#aa88ff] transition-all duration-700"
                  style={{ width: `${sciencePct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>Chapters: {data.chaptersCompleted}/{data.chaptersTotal}</span>
          <span>Videos: {data.videosWatched} · Lab: {data.figuresExplored}/{data.figuresTotal}</span>
        </div>
      </div>

      {/* Score Trend Line Chart */}
      <div className="rounded-3xl border border-white/10 bg-[#12152e]/95 p-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Score Trend</span>
          <span className="font-mono-ui text-[11px] text-[#aa88ff]">Last {trend.length} tests</span>
        </div>
        {trend.length === 0 ? (
          <div className="flex h-[110px] items-center justify-center rounded-2xl border border-dashed border-white/10 text-center text-xs text-slate-400 px-3">
            Pehla Mock Test doge toh yahan live graph dikhega.
          </div>
        ) : (
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-[110px] w-full">
            {[25, 50, 75, 100].map((v) => {
              const y = chartH - pad - (v / 100) * (chartH - pad * 2);
              return (
                <line
                  key={v}
                  x1={pad}
                  y1={y}
                  x2={chartW - pad}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="3 3"
                />
              );
            })}
            {trendPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#aa88ff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polyline}
              />
            )}
            {trendPoints.map((p, idx) => (
              <g key={idx}>
                <circle cx={p.x} cy={p.y} r="4" fill="#5b5bff" stroke="#ffffff" strokeWidth="1.5" />
                <title>{`${p.pt.chapterTitle}: ${p.pt.percentage}%`}</title>
              </g>
            ))}
          </svg>
        )}
      </div>

      {/* Radar Chart */}
      {!compact && (
        <div className="rounded-3xl border border-white/10 bg-[#12152e]/95 p-5 flex flex-col items-center justify-center">
          <div className="mb-1 w-full text-left text-xs font-semibold text-white">Skill Radar</div>
          <svg width="180" height="180" viewBox="0 0 180 180">
            {[0.33, 0.66, 1].map((scale) => {
              const ringPts = radar
                .map((_, i) => {
                  const a = (i / radar.length) * Math.PI * 2 - Math.PI / 2;
                  return `${(cx + Math.cos(a) * rMax * scale).toFixed(1)},${(
                    cy +
                    Math.sin(a) * rMax * scale
                  ).toFixed(1)}`;
                })
                .join(' ');
              return (
                <polygon
                  key={scale}
                  points={ringPts}
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
              );
            })}
            <polygon
              points={radarPoly}
              fill="rgba(91, 91, 255, 0.32)"
              stroke="#aa88ff"
              strokeWidth="2"
            />
            {radarVertices.map((v) => (
              <g key={v.label}>
                <circle cx={v.x} cy={v.y} r="3" fill="#ffffff" />
                <text
                  x={v.lx}
                  y={v.ly}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-slate-300 text-[9px] font-medium"
                >
                  {v.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
};
