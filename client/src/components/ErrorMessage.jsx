// A red error box. Pass onRetry to show a "Try again" button.
export default function ErrorMessage({ message, onRetry }) {
  if (!message) return null;

  return (
    <div className="alert-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn-small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
