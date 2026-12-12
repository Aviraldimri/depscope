import { useState } from 'react';
import { isStale } from '../utils/format';

// Each filter is a name and a test that a dependency must pass to be shown.
const FILTERS = {
  All: () => true,
  Major: (dep) => dep.updateType === 'major',
  Deprecated: (dep) => dep.deprecated,
  Stale: (dep) => dep.status === 'ok' && isStale(dep),
  Skipped: (dep) => dep.status === 'skipped',
};

// The text in the "Notes" column: why something is a problem, or why it wasn't checked.
function getNote(dep) {
  if (dep.deprecated && dep.deprecationMessage) return `Deprecated: ${dep.deprecationMessage}`;
  if (dep.deprecated) return 'Deprecated';
  if (dep.error) return dep.error; // skip reason or registry error
  if (isStale(dep)) return 'No release in over a year';
  return '';
}

export default function DependencyTable({ dependencies }) {
  const [activeFilter, setActiveFilter] = useState('All');
  const visible = dependencies.filter(FILTERS[activeFilter]);

  return (
    <div>
      <div className="filters">
        {Object.keys(FILTERS).map((name) => (
          <button
            key={name}
            className={`btn btn-small ${activeFilter === name ? 'active' : ''}`}
            onClick={() => setActiveFilter(name)}
          >
            {name} ({dependencies.filter(FILTERS[name]).length})
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Type</th>
              <th>Declared</th>
              <th>Resolved</th>
              <th>Latest</th>
              <th>Update</th>
              <th>Score</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className="muted center">
                  No dependencies match this filter.
                </td>
              </tr>
            )}
            {visible.map((dep) => (
              // A package can be in both dependencies and devDependencies, so name + type is the key.
              <tr key={`${dep.name}-${dep.type}`}>
                <td><strong>{dep.name}</strong></td>
                <td>{dep.type}</td>
                <td><code>{dep.declaredRange}</code></td>
                <td>{dep.resolvedVersion || '–'}</td>
                <td>{dep.latestVersion || '–'}</td>
                <td>
                  {dep.status === 'skipped' ? (
                    <span className="tag">skipped</span>
                  ) : (
                    <span className={`tag tag-${dep.updateType}`}>{dep.updateType}</span>
                  )}
                </td>
                <td>{dep.score ?? '–'}</td>
                <td className="small">{getNote(dep)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
