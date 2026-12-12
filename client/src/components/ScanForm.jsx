import { useState } from 'react';
import { getErrorMessage } from '../api/client';
import ErrorMessage from './ErrorMessage';

// The server rejects request bodies over 100 kb. The file text is sent inside JSON,
// where quotes and newlines get escaped and take more space, so we stop a bit earlier.
const MAX_FILE_BYTES = 90 * 1024;

// Textarea + file upload + Scan button. `onScan(text)` must return a promise.
export default function ScanForm({ onScan }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  function handleFileChange(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setError('That file is too big. A package.json should be well under 90 KB.');
      return;
    }

    // FileReader reads the file in the browser; nothing is uploaded until you press Scan.
    const reader = new FileReader();
    reader.onload = () => {
      setText(reader.result);
      setError('');
    };
    reader.onerror = () => setError('Could not read that file.');
    reader.readAsText(file);

    // Clear the input so choosing the same file again still triggers onChange.
    event.target.value = '';
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!text.trim()) {
      setError('Paste your package.json or upload the file first.');
      return;
    }
    // Quick check so a typo is reported straight away instead of after a server round trip.
    try {
      JSON.parse(text);
    } catch {
      setError('This is not valid JSON. Check for a missing comma or quote.');
      return;
    }

    setScanning(true);
    setError('');
    try {
      await onScan(text);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setScanning(false);
    }
  }

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="packageJson">package.json</label>
        <textarea
          id="packageJson"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'{\n  "dependencies": {\n    "express": "^4.18.0"\n  }\n}'}
          spellCheck={false}
        />
      </div>

      <div className="field">
        <label htmlFor="packageFile">Or upload the file</label>
        <input id="packageFile" type="file" accept=".json,application/json" onChange={handleFileChange} />
      </div>

      <ErrorMessage message={error} />

      <div>
        <button type="submit" className="btn btn-primary" disabled={scanning}>
          {scanning ? 'Scanning… (checking each package on npm)' : 'Scan'}
        </button>
      </div>
    </form>
  );
}
