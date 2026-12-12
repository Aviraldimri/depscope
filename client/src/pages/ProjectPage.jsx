import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { getErrorMessage } from '../api/client';
import { buildFixFirst } from '../utils/fixFirst';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import ScanForm from '../components/ScanForm';
import ScanSummary from '../components/ScanSummary';
import FixFirstList from '../components/FixFirstList';
import DependencyTable from '../components/DependencyTable';
import ScoreHistoryChart from '../components/ScoreHistoryChart';

export default function ProjectPage() {
  const { id } = useParams();

  const [project, setProject] = useState(null);
  const [history, setHistory] = useState([]); // all scans, newest first, without dependency lists
  const [scan, setScan] = useState(null); // the scan whose results are shown (full, with dependencies)
  const [fixFirst, setFixFirst] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Loads the project, its score history, and the newest scan in full,
  // so the last results are still there when you come back to the page.
  async function loadPage() {
    setLoading(true);
    setError('');
    try {
      const [projectRes, historyRes] = await Promise.all([
        api.get(`/projects/${id}`),
        api.get(`/projects/${id}/scans`),
      ]);
      setProject(projectRes.data.project);
      setHistory(historyRes.data.scans);

      const newest = historyRes.data.scans[0];
      if (newest) {
        const scanRes = await api.get(`/scans/${newest._id}`);
        setScan(scanRes.data.scan);
        setFixFirst(buildFixFirst(scanRes.data.scan.dependencies));
      } else {
        setScan(null);
        setFixFirst([]);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPage();
    // Run again if the URL changes to a different project.
  }, [id]);

  // Called by ScanForm. Errors are thrown back so the form can show them.
  async function runScan(packageJsonText) {
    const res = await api.post(`/projects/${id}/scans`, { packageJson: packageJsonText });
    const newScan = res.data.scan;
    setScan(newScan);
    setFixFirst(res.data.fixFirst); // the server already worked this out for a new scan
    // Add the new scan to the start of the history so the chart updates without another request.
    setHistory((current) => [newScan, ...current]);
  }

  if (loading) {
    return (
      <div className="container">
        <Loading text="Loading project…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="container">
        <ErrorMessage message={error} onRetry={loadPage} />
        <p>
          <Link to="/dashboard">← Back to dashboard</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="container">
      <p className="small">
        <Link to="/dashboard">← Back to dashboard</Link>
      </p>
      <div className="page-header">
        <div>
          <h1>{project.name}</h1>
          {project.description && <p className="muted">{project.description}</p>}
          {project.repoUrl && (
            // rel="noreferrer" stops the new tab from reaching back into this page.
            <a href={project.repoUrl} target="_blank" rel="noreferrer" className="small">
              {project.repoUrl}
            </a>
          )}
        </div>
      </div>

      <section>
        <h2>New scan</h2>
        <ScanForm onScan={runScan} />
      </section>

      {!scan && (
        <section className="section">
          <EmptyState
            title="No scans yet"
            text="Paste or upload your package.json above and press Scan to get your first health score."
          />
        </section>
      )}

      {scan && (
        <>
          <section className="section">
            <h2>Results</h2>
            <ScanSummary scan={scan} />
          </section>

          <section className="section">
            <h2>Fix first</h2>
            <FixFirstList items={fixFirst} />
          </section>

          <section className="section">
            <h2>Dependencies</h2>
            <DependencyTable dependencies={scan.dependencies} />
          </section>

          <section className="section">
            <h2>Score history</h2>
            <ScoreHistoryChart history={history} />
          </section>
        </>
      )}
    </div>
  );
}
