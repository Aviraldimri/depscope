import { useState } from 'react';
import { getErrorMessage } from '../api/client';
import FormField from './FormField';
import ErrorMessage from './ErrorMessage';

// Used for both "New project" and "Edit project".
// `onSave(fields)` must return a promise; if it fails, the error is shown in the form.
export default function ProjectForm({ initialValues, submitLabel, onSave, onCancel }) {
  const [form, setForm] = useState({
    name: initialValues?.name || '',
    description: initialValues?.description || '',
    repoUrl: initialValues?.repoUrl || '',
  });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  function validate() {
    const newErrors = {};
    if (!form.name.trim()) newErrors.name = 'Project name is required';
    // Same rule as the server: the link must start with http:// or https://
    if (form.repoUrl.trim() && !/^https?:\/\/\S+$/i.test(form.repoUrl.trim())) {
      newErrors.repoUrl = 'Must start with http:// or https://';
    }
    return newErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const newErrors = validate();
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setSaving(true);
    setServerError('');
    try {
      await onSave({
        name: form.name.trim(),
        description: form.description.trim(),
        repoUrl: form.repoUrl.trim(),
      });
      // No need to reset `saving`: the parent closes this form after a successful save.
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <ErrorMessage message={serverError} />
      <FormField label="Project name" name="name" value={form.name} onChange={handleChange} error={errors.name} maxLength={100} />

      <div className="field">
        <label htmlFor="description">Description (optional)</label>
        <textarea
          id="description"
          name="description"
          value={form.description}
          onChange={handleChange}
          maxLength={1000}
          style={{ minHeight: 70, fontFamily: 'inherit' }}
        />
      </div>

      <FormField
        label="Repository URL (optional)"
        name="repoUrl"
        type="url"
        placeholder="https://github.com/you/your-app"
        value={form.repoUrl}
        onChange={handleChange}
        error={errors.repoUrl}
      />

      <div className="btn-row">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}
