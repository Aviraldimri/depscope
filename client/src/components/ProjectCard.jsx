import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessage } from '../api/client';
import { formatDate } from '../utils/format';
import GradeBadge from './GradeBadge';
import ProjectForm from './ProjectForm';
import ErrorMessage from './ErrorMessage';

// One project on the dashboard. A card can be in one of three modes:
// "view" (normal), "edit" (shows the form) or "confirmDelete" (asks before deleting).
export default function ProjectCard({ project, onUpdate, onDelete }) {
  const [mode, setMode] = useState('view');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const scan = project.latestScan; // null if the project was never scanned

  async function handleSave(fields) {
    await onUpdate(project._id, fields);
    setMode('view');
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(project._id);
      // The card disappears from the list, so there is nothing more to do here.
    } catch (err) {
      setDeleteError(getErrorMessage(err));
      setDeleting(false);
    }
  }

  if (mode === 'edit') {
    return (
      <div className="card">
        <h3>Edit project</h3>
        <ProjectForm initialValues={project} submitLabel="Save" onSave={handleSave} onCancel={() => setMode('view')} />
      </div>
    );
  }

  return (
    <div className="card project-card">
      <div className="project-card-top">
        <h3>
          <Link to={`/projects/${project._id}`}>{project.name}</Link>
        </h3>
        <GradeBadge grade={scan?.grade} />
      </div>

      {project.description && <p className="muted small">{project.description}</p>}

      <p className="small">
        {scan ? (
          <>
            Score <strong>{scan.score}</strong>/100 · Last scan {formatDate(scan.createdAt)}
          </>
        ) : (
          <span className="muted">Not scanned yet</span>
        )}
      </p>

      <ErrorMessage message={deleteError} />

      {mode === 'confirmDelete' ? (
        <div className="confirm-box">
          <p className="small">Delete this project and all its scans?</p>
          <div className="btn-row">
            <button className="btn btn-danger btn-small" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Yes, delete'}
            </button>
            <button className="btn btn-small" onClick={() => setMode('view')} disabled={deleting}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="btn-row">
          <Link to={`/projects/${project._id}`} className="btn btn-primary btn-small">
            Open
          </Link>
          <button className="btn btn-small" onClick={() => setMode('edit')}>
            Edit
          </button>
          <button className="btn btn-small" onClick={() => setMode('confirmDelete')}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
