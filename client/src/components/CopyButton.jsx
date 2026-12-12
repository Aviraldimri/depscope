import { useState } from 'react';

// Copies `text` to the clipboard and says "Copied!" for 2 seconds.
export default function CopyButton({ text }) {
  const [label, setLabel] = useState('Copy');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('Copied!');
    } catch {
      // The clipboard can be blocked (e.g. a page not served over https or localhost).
      setLabel('Copy failed');
    }
    setTimeout(() => setLabel('Copy'), 2000);
  }

  return (
    <button className="btn btn-small" onClick={handleCopy}>
      {label}
    </button>
  );
}
