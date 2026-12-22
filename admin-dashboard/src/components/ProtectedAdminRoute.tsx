import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedAdminRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-rose-500 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">Verifying administrator session...</p>
        </div>
      </div>
    );
  }

  if (!user || !user.isActive) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
