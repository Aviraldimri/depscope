import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../api/client';
import { validateEmail, validatePassword, hasNoErrors } from '../utils/validation';
import FormField from '../components/FormField';
import ErrorMessage from '../components/ErrorMessage';

export default function Register() {
  const { register, isLoggedIn } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isLoggedIn) return <Navigate to="/dashboard" replace />;

  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const newErrors = {
      name: form.name.trim() ? '' : 'Name is required',
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      confirmPassword: form.password === form.confirmPassword ? '' : 'Passwords do not match',
    };
    setErrors(newErrors);
    if (!hasNoErrors(newErrors)) return;

    setSubmitting(true);
    setServerError('');
    try {
      await register(form.name, form.email, form.password);
      navigate('/dashboard');
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <form className="card form form-narrow" onSubmit={handleSubmit} noValidate>
        <h1>Create an account</h1>
        <ErrorMessage message={serverError} />

        <FormField label="Name" name="name" value={form.name} onChange={handleChange} error={errors.name} autoComplete="name" />
        <FormField label="Email" name="email" type="email" value={form.email} onChange={handleChange} error={errors.email} autoComplete="email" />
        <FormField label="Password" name="password" type="password" value={form.password} onChange={handleChange} error={errors.password} autoComplete="new-password" />
        <FormField label="Confirm password" name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} error={errors.confirmPassword} autoComplete="new-password" />

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Register'}
        </button>
        <p className="muted small">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </form>
    </div>
  );
}
