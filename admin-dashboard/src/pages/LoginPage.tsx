import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Heart,
  Info,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Monitor,
  ShieldCheck,
} from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { AppLogo } from '../components/AppLogo';
import { CoupleHeartArt, SilkRibbonsOverlay } from '../components/EternalHeroArt';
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
  const [forgotNotice, setForgotNotice] = useState(false);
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
    setForgotNotice(false);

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
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-gradient-to-br from-[#520818] via-[#7A1026] to-[#34050F]">
      {/* Flowing Gold & Silk Waves Background */}
      <SilkRibbonsOverlay className="pointer-events-none absolute right-0 bottom-0 left-0 h-72 w-full opacity-90" />

      {/* Main Split Hero + Sign-In Card */}
      <div className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-6 py-6 lg:grid-cols-12">
        {/* Left Romantic Eternal Brand Column */}
        <div className="hidden flex-col items-center text-center lg:col-span-6 lg:flex">
          <div className="mb-3 h-20 w-20 overflow-hidden rounded-2xl border-2 border-[#E2BA78]/70 bg-[#2E050E] shadow-xl">
            <img
              src="/eternallogo.jpg"
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover"
            />
          </div>
          <p className="font-serif text-5xl font-bold tracking-tight text-white">Eternal</p>
          <div className="mt-1.5 flex items-center gap-3 text-sm font-medium tracking-wide text-[#E9C484]">
            <span className="h-px w-10 bg-[#E9C484]/60" />
            <span>Dating Platform</span>
            <span className="h-px w-10 bg-[#E9C484]/60" />
          </div>

          <p className="mt-5 font-serif text-2xl italic tracking-wide text-[#FFF4E0]">
            Find &nbsp;•&nbsp; Connect &nbsp;•&nbsp; Belong
          </p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#F5D7DF]/90">
            Trusted platform to build meaningful connections and lasting relationships.
          </p>

          <CoupleHeartArt className="mt-3 h-64 w-80 drop-shadow-2xl" />
        </div>

        {/* Right Warm Cream Sign-In Card */}
        <div className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="rounded-[28px] border-2 border-[#E2BA78] bg-[#FFF9F2] p-6 shadow-2xl sm:p-8">
            <div className="mb-5 flex justify-center">
              <AppLogo size="md" subtitle="Admin Portal" tone="dark" />
            </div>

            <div className="mb-6 text-center">
              <h1 className="text-2xl font-bold text-[#241316]">Sign in to Admin Console</h1>
              <p className="mt-1 text-xs text-[#7B5D5A]">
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

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="block text-sm font-semibold text-[#2E1A1E]">
                  Email address
                </label>
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C6A6E]"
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
                    placeholder="admin@eternal.local"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'admin-email-error' : undefined}
                    className={[
                      'block w-full rounded-xl border bg-white py-2.5 pr-3.5 pl-10 text-sm text-[#241316] placeholder:text-slate-400 focus:ring-2 focus:outline-none',
                      fieldErrors.email
                        ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-200'
                        : 'border-[#E6D6C5] focus:border-[#7B0E24] focus:ring-[#7B0E24]/15',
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
                <label htmlFor="admin-password" className="block text-sm font-semibold text-[#2E1A1E]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C6A6E]"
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
                      'block w-full rounded-xl border bg-white py-2.5 pr-11 pl-10 text-sm text-[#241316] placeholder:text-slate-400 focus:ring-2 focus:outline-none',
                      fieldErrors.password
                        ? 'border-rose-400 focus:border-rose-600 focus:ring-rose-200'
                        : 'border-[#E6D6C5] focus:border-[#7B0E24] focus:ring-[#7B0E24]/15',
                    ].join(' ')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#7B5D5A] hover:bg-[#F5E9DA] hover:text-[#4B0815]"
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

              <div className="flex items-center justify-between text-sm">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[#4D3438]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#D6C1AF] text-[#7B0E24] focus:ring-[#7B0E24]"
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setForgotNotice((prev) => !prev)}
                  className="text-xs font-semibold text-[#7B0E24] hover:underline"
                >
                  Forgot Password?
                </button>
              </div>

              {forgotNotice && (
                <p className="rounded-xl border border-[#E6D6C5] bg-[#FAF1E4] px-3 py-2 text-xs text-[#5E3A3F]">
                  Password resets are managed by your Super Admin in Admin Roles or Firebase Authentication.
                </p>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B0E24] to-[#560717] px-4 py-3 text-sm font-semibold text-white shadow-md transition hover:from-[#8C122B] hover:to-[#66091C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isBusy ? 'Signing in...' : 'Sign in'}</span>
              </button>

              {isConfigured && isUsingFirebaseEmulator() && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-[#8C6A6E]">
                    <span className="h-px flex-1 bg-[#E6D6C5]" />
                    <span>OR</span>
                    <span className="h-px flex-1 bg-[#E6D6C5]" />
                  </div>

                  <div className="rounded-xl border border-[#E6D6C5] bg-[#FAF2E8] p-3 text-center text-xs text-[#4D3438]">
                    <div className="flex items-center justify-center gap-1.5 font-semibold text-[#2E1A1E]">
                      <Monitor className="h-3.5 w-3.5 text-[#7B0E24]" />
                      <span>Local Emulator Hardcoded Admin</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#7B5D5A]">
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
                      className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full border border-[#D8B994] bg-white px-3 py-2 text-xs font-semibold text-[#4B0815] transition hover:bg-[#FFF5E8] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#7B0E24]" />
                      <span>Use Hardcoded Admin Account</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Footer Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-6 pb-4 text-xs text-[#F5D7DF]/80">
        <span className="inline-flex items-center gap-1.5 font-serif italic text-[#E9C484]">
          More Than a Dating App <Heart className="h-3.5 w-3.5" />
        </span>
        <span>© 2026 Eternal. All rights reserved. &nbsp;|&nbsp; Powered by Eternal</span>
      </div>
    </div>
  );
}
