// A coloured circle with the grade letter (A = green ... F = red).
// Shows "–" in grey when there is no grade yet (project never scanned).
export default function GradeBadge({ grade, large = false }) {
  const colourClass = grade ? `grade-${grade}` : 'grade-none';
  const sizeClass = large ? 'large' : '';

  return (
    <span className={`grade-badge ${colourClass} ${sizeClass}`} title={grade ? `Grade ${grade}` : 'Not scanned'}>
      {grade || '–'}
    </span>
  );
}
