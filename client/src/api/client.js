import axios from 'axios';

// One axios instance for the whole app.
const api = axios.create({ baseURL: '/api' });

// Attach the JWT (once auth is built) to every request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Turn server errors into a readable message for the UI.
export function getErrorMessage(err) {
  return err?.response?.data?.message || err?.message || 'Something went wrong';
}

export default api;
