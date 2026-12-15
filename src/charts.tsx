import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatScore } from './engine';
import type { Evaluation } from './engine';
import { critical, graphValue } from './review';
import type { Finding } from './review';

export function EvaluationChart({ positions, findings, cursor, select, onlyCritical = false }: {
  positions: Evaluation[]; findings: Finding[]; cursor: number; select: (ply: number) => void; onlyCritical?: boolean;
}) {
  const data = positions.map((position, ply) => ({
    ply, value: graphValue(position.lines[0].score), score: formatScore(position.lines[0].score),
    name: findings[ply - 1]?.san ?? 'Start', critical: Boolean(findings[ply - 1] && critical(findings[ply - 1].label)),
  })).filter((point) => !onlyCritical || point.critical || point.ply === cursor);
  const axisWidth = 26;
  const rightMargin = 9;
  return <div className="graph" aria-label="Evaluation by half-move" onClick={(event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left - axisWidth) / Math.max(1, bounds.width - axisWidth - rightMargin);
    const nearest = Math.round(Math.max(0, Math.min(1, fraction)) * (data.length - 1));
    if (data[nearest]) select(data[nearest].ply);
  }}>
    <ResponsiveContainer width="100%" height={146} minWidth={0}>
      <AreaChart data={data} margin={{ top: 10, right: rightMargin, left: 0, bottom: 0 }}>
        <defs><linearGradient id="evaluation-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#57e9b5" stopOpacity={.32} /><stop offset="100%" stopColor="#57e9b5" stopOpacity={.02} /></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="ply" tickFormatter={(value) => value === 0 ? '0' : String(Math.ceil(value / 2))} tickLine={false} axisLine={false} stroke="var(--subtle)" fontSize={10} />
        <YAxis domain={[-10, 10]} ticks={[-10, 0, 10]} width={axisWidth} axisLine={false} tickLine={false} stroke="var(--subtle)" fontSize={10} />
        <ReferenceLine y={0} stroke="var(--subtle)" strokeDasharray="3 4" />
        <ReferenceLine x={cursor} stroke="#eeba69" strokeDasharray="3 3" />
        <Tooltip contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6 }} labelFormatter={(ply) => `Ply ${ply}`}
          formatter={(_value, _name, item) => [item.payload.score, item.payload.name]} />
        <Area type="linear" dataKey="value" stroke="#55d7ab" strokeWidth={2} fill="url(#evaluation-fill)" activeDot={false} isAnimationActive={false}
          dot={({ cx, cy, payload }) => {
            const point = payload as typeof data[number];
            return <g key={point.ply} className="graph-point" role="button" tabIndex={0} aria-label={`Select ply ${point.ply}`}
              onClick={(event) => { event.stopPropagation(); select(point.ply); }}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(point.ply); } }}>
              <circle cx={cx} cy={cy} r={8} fill="transparent" />
              {(point.critical || point.ply === cursor) && <circle cx={cx} cy={cy} r={3.5} fill={point.critical ? '#f28b85' : '#55d7ab'} />}
            </g>;
          }} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

export function AccuracyChart({ data }: { data: { date: string; accuracy: number }[] }) {
  return <ResponsiveContainer width="100%" height={245} minWidth={0}>
    <AreaChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" stroke="var(--subtle)" fontSize={11} />
      <YAxis domain={[0, 100]} unit="%" stroke="var(--subtle)" fontSize={11} width={42} />
      <Tooltip contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6 }} formatter={(value) => [Number(value).toFixed(1) + '%', 'Estimated accuracy']} />
      <Area type="monotone" dataKey="accuracy" stroke="#55d7ab" fill="#55d7ab33" strokeWidth={2} isAnimationActive={false} />
    </AreaChart>
  </ResponsiveContainer>;
}
