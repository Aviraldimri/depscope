import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Wrap a page in this to make it logged-in only.
export default function ProtectedRoute({ children }) {
  const { isLoggedIn } = useAuth();

  if (!isLoggedIn) {
    // replace: so the Back button doesn't bounce the user back to the protected page.
    return <Navigate to="/login" replace />;
  }
  return children;
}
