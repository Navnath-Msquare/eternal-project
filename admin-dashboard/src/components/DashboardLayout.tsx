import { useEffect, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { isUsingFirebaseEmulator } from '../config/firebase';
import { ADMIN_NAV_ITEMS } from '../constants/navigation';
import { useAuth } from '../context/AuthContext';
import { AppLogo } from './AppLogo';

function formatRoleLabel(role: string): string {
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getInitials(displayName: string, email: string): string {
  const source = displayName.trim() || email.trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || 'AD';
}

function formatDailyDate(date: Date): { shortDate: string; fullDate: string; timeText: string } {
  const shortDate = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const fullDate = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timeText = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return { shortDate, fullDate, timeText };
}

export function DashboardLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const { user, signOut, isConfigured } = useAuth();
  const location = useLocation();

  useEffect(() => {
    const syncDate = () => setCurrentDate(new Date());
    const timer = window.setInterval(syncDate, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDate();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const { shortDate, fullDate, timeText } = formatDailyDate(currentDate);

  const currentNav =
    ADMIN_NAV_ITEMS.find((item) => location.pathname.startsWith(item.path)) ?? ADMIN_NAV_ITEMS[0];

  const handleCloseMobileNav = () => {
    setMobileNavOpen(false);
  };

  const handleSignOut = async () => {
    await signOut();
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Admin navigation">
      {ADMIN_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.id}
            to={item.path}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-rose-50 text-rose-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={[
                    'h-4 w-4 shrink-0',
                    isActive ? 'text-rose-600' : 'text-slate-400 group-hover:text-slate-600',
                  ].join(' ')}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <AppLogo />
        </div>
        {renderNavLinks()}
        <div className="border-t border-slate-200 p-4">
          <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
            <p className="font-semibold text-slate-700">Platform Status</p>
            <p className="mt-0.5">
              Firebase:{' '}
              {!isConfigured
                ? 'Not configured'
                : isUsingFirebaseEmulator()
                  ? 'Local Emulator'
                  : 'Live'}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={handleCloseMobileNav}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
              <AppLogo />
              <button
                type="button"
                onClick={handleCloseMobileNav}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(handleCloseMobileNav)}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                {currentNav.description}
              </p>
            </div>
          </div>

          {/* Automatic Daily Date & Admin Profile Section */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div
              data-testid="dashboard-daily-date"
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700 sm:px-3"
              title={`Auto-updated daily date: ${fullDate} (${timeText})`}
            >
              <div className="text-left leading-tight">
                <p className="text-xs font-semibold text-slate-900 sm:hidden">{shortDate}</p>
                <p className="hidden text-xs font-semibold text-slate-900 sm:block">{fullDate}</p>
                <p className="hidden text-[10px] font-medium text-slate-500 md:block">{timeText}</p>
              </div>
            </div>

            {user && (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-xs font-bold text-white">
                  {getInitials(user.displayName, user.email)}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-[11px] font-medium text-rose-600">
                    {formatRoleLabel(user.role)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden md:inline">Sign out</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
