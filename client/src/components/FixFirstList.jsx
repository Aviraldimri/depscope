import CopyButton from './CopyButton';
import EmptyState from './EmptyState';

// How risky an upgrade is, by how big the version jump is.
const RISK_TEXT = {
  patch: 'Safe: bug fixes only',
  minor: 'Low risk: new features, should be compatible',
  major: 'Breaking changes possible: read the changelog',
  none: 'Already on the latest version',
  unknown: 'Unknown',
};

export default function FixFirstList({ items }) {
  if (items.length === 0) {
    return <EmptyState title="Nothing to fix" text="Every checked dependency has a perfect score. Nice!" />;
  }

  return (
    <ol className="fix-list">
      {items.map((item) => (
        <li className="card fix-item" key={item.name}>
          <div>
            <strong>{item.name}</strong>{' '}
            <span className="muted small">
              {item.resolvedVersion} → {item.latestVersion}
            </span>
            <div className="small">
              <span className={`tag tag-${item.updateType}`}>{item.updateType}</span>{' '}
              {RISK_TEXT[item.updateType]}
            </div>
            {item.deprecationMessage && (
              <div className="small field-error">Deprecated: {item.deprecationMessage}</div>
            )}
          </div>
          <div className="btn-row" style={{ alignItems: 'center' }}>
            <code className="command">{item.command}</code>
            <CopyButton text={item.command} />
          </div>
        </li>
      ))}
    </ol>
  );
}
