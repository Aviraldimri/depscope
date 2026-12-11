import { useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api/client';

export default function Home() {
  const [status, setStatus] = useState('Checking API…');

  useEffect(() => {
    api
      .get('/health')
      .then((res) => setStatus(res.data.message))
      .catch((err) => setStatus(`API not reachable: ${getErrorMessage(err)}`));
  }, []);

  return (
    <main className="container">
      <h1>DepScope</h1>
      <p>Know how healthy your npm dependencies are, what to fix first, and whether it's getting better.</p>
      <p className="muted">Backend status: {status}</p>
    </main>
  );
}
