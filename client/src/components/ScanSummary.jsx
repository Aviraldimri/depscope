import GradeBadge from './GradeBadge';
import { formatDate } from '../utils/format';

// Labels for the numbers in scan.summary, in the order they are shown.
const COUNT_LABELS = [
  ['total', 'Total'],
  ['upToDate', 'Up to date'],
  ['patch', 'Patch behind'],
  ['minor', 'Minor behind'],
  ['major', 'Major behind'],
  ['deprecated', 'Deprecated'],
  ['stale', 'Stale'],
  ['skipped', 'Skipped'],
];

export default function ScanSummary({ scan }) {
  return (
    <div className="card summary">
      <GradeBadge grade={scan.grade} large />
      <div>
        <div className="summary-score">{scan.score}/100</div>
        <div className="muted small">Scanned {formatDate(scan.createdAt)}</div>
      </div>
      <div className="counts">
        {COUNT_LABELS.map(([key, label]) => (
          <div className="count" key={key}>
            <strong>{scan.summary?.[key] ?? 0}</strong>
            <span className="muted small">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
