// A label + input + error message, used by the login, register and project forms.
export default function FormField({ label, name, type = 'text', value, onChange, error, ...rest }) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        className={error ? 'input-invalid' : ''}
        {...rest}
      />
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}
