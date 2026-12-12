import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { formatDate } from '../utils/format';

// recharts draws SVG, which can't read our CSS variables reliably,
// so these repeat --color-primary, --color-border and --color-muted from index.css.
const LINE_COLOUR = '#2563eb';
const GRID_COLOUR = '#e2e8f0';
const AXIS_COLOUR = '#6b7280';

// The box shown when you hover over a point.
function HistoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="card small" style={{ padding: 'var(--space-2)' }}>
      <div>{point.date}</div>
      <strong>
        {point.score}/100 · Grade {point.grade}
      </strong>
    </div>
  );
}

// `history` comes from GET /api/projects/:id/scans, which is newest first.
export default function ScoreHistoryChart({ history }) {
  // Charts read left to right, so put the oldest scan first.
  const data = [...history].reverse().map((scan) => ({
    date: formatDate(scan.createdAt),
    score: scan.score,
    grade: scan.grade,
  }));

  return (
    <div className="card">
      <div className="chart-box">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 20, bottom: 0, left: -10 }}>
            <CartesianGrid stroke={GRID_COLOUR} vertical={false} />
            <XAxis dataKey="date" stroke={AXIS_COLOUR} fontSize={12} />
            <YAxis domain={[0, 100]} stroke={AXIS_COLOUR} fontSize={12} />
            <Tooltip content={<HistoryTooltip />} />
            <Line
              type="monotone"
              dataKey="score"
              stroke={LINE_COLOUR}
              strokeWidth={2}
              dot={{ r: 4, fill: LINE_COLOUR }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {history.length === 1 && (
        <p className="muted small">Only one scan so far. Scan again later to see the trend.</p>
      )}
    </div>
  );
}
