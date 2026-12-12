import { useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import ProjectCard from '../components/ProjectCard';
import ProjectForm from '../components/ProjectForm';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';

export default function Dashboard() {
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  async function loadProjects() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/projects');
      setProjects(res.data.projects);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProjects();
  }, []);

  async function createProject(fields) {
    // Leave out an empty repo URL rather than sending "".
    const body = fields.repoUrl ? fields : { name: fields.name, description: fields.description };
    const res = await api.post('/projects', body);
    // A new project has no scans yet; add it to the top of the list.
    // (current) => ... uses the latest list, even if it changed while we waited for the API.
    setProjects((current) => [{ ...res.data.project, latestScan: null }, ...current]);
    setShowNewForm(false);
  }

  async function updateProject(id, fields) {
    const res = await api.patch(`/projects/${id}`, fields);
    // The PATCH response has no latestScan, so keep the one we already have.
    setProjects((current) =>
      current.map((p) => (p._id === id ? { ...res.data.project, latestScan: p.latestScan } : p))
    );
  }

  async function deleteProject(id) {
    await api.delete(`/projects/${id}`);
    setProjects((current) => current.filter((p) => p._id !== id));
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Your projects</h1>
          {user && <p className="muted">Welcome back, {user.name}.</p>}
        </div>
        {!showNewForm && (
          <button className="btn btn-primary" onClick={() => setShowNewForm(true)}>
            + New project
          </button>
        )}
      </div>

      {showNewForm && (
        <div className="card" style={{ marginBottom: 'var(--space-4)' }}>
          <h3>New project</h3>
          <ProjectForm submitLabel="Create project" onSave={createProject} onCancel={() => setShowNewForm(false)} />
        </div>
      )}

      {loading && <Loading text="Loading projects…" />}

      {!loading && error && <ErrorMessage message={error} onRetry={loadProjects} />}

      {!loading && !error && projects.length === 0 && !showNewForm && (
        <EmptyState title="No projects yet" text="Create a project, then paste its package.json to get a health score.">
          <button className="btn btn-primary" onClick={() => setShowNewForm(true)}>
            Create your first project
          </button>
        </EmptyState>
      )}

      {!loading && !error && projects.length > 0 && (
        <div className="card-grid">
          {projects.map((project) => (
            <ProjectCard key={project._id} project={project} onUpdate={updateProject} onDelete={deleteProject} />
          ))}
        </div>
      )}
    </div>
  );
}
