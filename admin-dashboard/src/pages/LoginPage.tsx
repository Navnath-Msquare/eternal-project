import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Info, Loader2, Lock, Mail } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppLogo } from '../components/AppLogo';
import { isUsingFirebaseEmulator } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { DEV_ADMIN_CREDENTIALS, validateLoginForm } from '../services/adminAuth';
import type { LoginValidationErrors } from '../types/admin';

export function LoginPage() {
  const { user, loading, error, isConfigured, signIn, clearError } = useAuth();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);

  if (user && user.isActive) {
    const redirectTo =
      (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();

    const validation = validateLoginForm({ email, password });
    setFieldErrors(validation);
    if (validation.email || validation.password) {
      return;
    }

    setSubmitting(true);
    try {
      await signIn({ email, password, rememberMe });
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = loading || submitting;

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#240a0e] px-4 py-12 sm:px-6 lg:px-8">
      {/* Full-bleed Eternal brand logo background with readable dark overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-45"
        style={{ backgroundImage: "url('/eternallogo.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1a070a]/75 via-[#240a0e]/65 to-[#140508]/85 backdrop-blur-[2px]"
      />

      <div className="relative z-10 mx-auto w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <AppLogo subtitle="Administrator Portal" tone="light" />
        </div>

        <div className="rounded-2xl border border-white/15 bg-white/95 p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-slate-900">Sign in to Admin Console</h1>
            <p className="mt-1 text-sm text-slate-600">
              Restricted to authorized Eternal platform administrators.
            </p>
          </div>

          {!isConfigured && (
            <div
              className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900"
              role="status"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">Firebase not configured</p>
                <p className="mt-0.5 leading-relaxed text-amber-800">
                  Add your <code className="font-mono">VITE_FIREBASE_*</code> variables in{' '}
                  <code className="font-mono">.env</code> to connect Firebase Authentication.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700">
                Email address
              </label>
              <div className="relative mt-1.5">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="admin@yourdomain.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'admin-email-error' : undefined}
                  className={[
                    'block w-full rounded-xl border bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:outline-none',
                    fieldErrors.email
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                      : 'border-slate-300 focus:border-rose-500 focus:ring-rose-100',
                  ].join(' ')}
                />
              </div>
              {fieldErrors.email && (
                <p id="admin-email-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'admin-password-error' : undefined}
                  className={[
                    'block w-full rounded-xl border bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:outline-none',
                    fieldErrors.password
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                      : 'border-slate-300 focus:border-rose-500 focus:ring-rose-100',
                  ].join(' ')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="admin-password-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Remember me</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isBusy ? 'Signing in...' : 'Sign in'}</span>
            </button>

            {isConfigured && isUsingFirebaseEmulator() && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <p className="font-semibold text-slate-800">Local Emulator Hardcoded Admin</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                  {DEV_ADMIN_CREDENTIALS.email} / {DEV_ADMIN_CREDENTIALS.password}
                </p>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    clearError();
                    setFieldErrors({});
                    setEmail(DEV_ADMIN_CREDENTIALS.email);
                    setPassword(DEV_ADMIN_CREDENTIALS.password);
                    setSubmitting(true);
                    void signIn({
                      email: DEV_ADMIN_CREDENTIALS.email,
                      password: DEV_ADMIN_CREDENTIALS.password,
                      rememberMe,
                    }).finally(() => setSubmitting(false));
                  }}
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  Use Hardcoded Admin Account
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
