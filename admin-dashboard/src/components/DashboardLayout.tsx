import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Calendar, LogOut, Menu, Search, X } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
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
  const [globalSearch, setGlobalSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { user, signOut, isConfigured } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const syncDate = () => setCurrentDate(new Date());
    const timer = window.setInterval(syncDate, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDate();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown);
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

  const handleQuickSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim();
    if (!q) {
      navigate('/users');
      return;
    }
    navigate(`/users?q=${encodeURIComponent(q)}`);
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
                'group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-all',
                isActive
                  ? 'bg-gradient-to-r from-[#F6D99F] to-[#E6B86E] font-semibold text-[#3B0610] shadow-md'
                  : 'font-medium text-[#F5E4D3]/90 hover:bg-white/10 hover:text-white',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={[
                    'h-4 w-4 shrink-0',
                    isActive ? 'text-[#4B0815]' : 'text-[#E9C484]/80 group-hover:text-[#FFF4E0]',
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

  const renderSidebarFooter = () => (
    <div className="space-y-3 border-t border-white/10 p-4">
      <div className="rounded-xl border border-[#E2BA78]/30 bg-[#27030A]/80 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#FFF4E0]">
          <span
            className={[
              'h-2 w-2 rounded-full',
              isConfigured ? 'bg-emerald-400' : 'bg-amber-400',
            ].join(' ')}
          />
          <span>Platform Status</span>
        </div>
        <p className="mt-1 text-[11px] font-medium text-emerald-300">
          {!isConfigured
            ? 'Config Pending'
            : isUsingFirebaseEmulator()
              ? 'All Systems Online (Emulator)'
              : 'All Systems Online'}
        </p>
      </div>
      <p className="text-center text-[11px] text-[#E9C484]/60">
        © 2026 Eternal. All rights reserved.
      </p>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FDF7F0] text-[#241316]">
      {/* Desktop Deep Burgundy Sidebar */}
      <aside className="hidden bg-gradient-to-b from-[#490814] via-[#3A050F] to-[#240309] text-white lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex h-18 items-center border-b border-white/10 px-5">
          <AppLogo size="md" tone="light" />
        </div>
        {renderNavLinks()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={handleCloseMobileNav}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-gradient-to-b from-[#490814] via-[#3A050F] to-[#240309] text-white shadow-2xl">
            <div className="flex h-18 items-center justify-between border-b border-white/10 px-5">
              <AppLogo size="md" tone="light" decorative />
              <button
                type="button"
                onClick={handleCloseMobileNav}
                className="rounded-lg p-2 text-[#F5E4D3] hover:bg-white/10 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(handleCloseMobileNav)}
            {renderSidebarFooter()}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#EFE3D3] bg-[#FFFBF6]/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex items-center justify-center rounded-lg border border-[#E6D6C5] bg-white p-2 text-[#4B0815] hover:bg-[#FAF1E4] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <h1 className="truncate text-base font-bold text-[#2E1318] sm:text-lg">
              {currentNav.label}
            </h1>

            {/* Quick Global Search Bar (Ctrl + K) */}
            <form
              onSubmit={handleQuickSearchSubmit}
              className="relative ml-2 hidden max-w-xs flex-1 md:block"
            >
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8C6A6E]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search anything... (Ctrl + K)"
                className="w-full rounded-full border border-[#E8D9C8] bg-[#FAF3EB] py-1.5 pr-4 pl-9 text-xs text-[#241316] placeholder:text-[#8C6A6E] focus:border-[#7B0E24] focus:bg-white focus:outline-none"
              />
            </form>
          </div>

          {/* Daily Date & Admin Profile Section */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div
              data-testid="dashboard-daily-date"
              className="flex items-center gap-2 rounded-full border border-[#E8D9C8] bg-white px-3 py-1.5 text-[#3A1B20]"
              title={`Auto-updated daily date: ${fullDate} (${timeText})`}
            >
              <Calendar className="hidden h-4 w-4 text-[#7B0E24] sm:block" aria-hidden="true" />
              <div className="text-left leading-tight">
                <p className="text-xs font-semibold text-[#2E1318] sm:hidden">{shortDate}</p>
                <p className="hidden text-xs font-semibold text-[#2E1318] sm:block">{fullDate}</p>
                <p className="hidden text-[10px] font-medium text-[#7B5D5A] md:block">{timeText}</p>
              </div>
            </div>

            {user && (
              <div className="flex items-center gap-2.5 rounded-full border border-[#E8D9C8] bg-white py-1 pr-2 pl-1.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7B0E24] to-[#490814] text-xs font-bold text-[#FFF4E0]">
                  {getInitials(user.displayName, user.email)}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="max-w-[140px] truncate text-xs font-semibold text-[#241316]">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-[11px] font-medium text-[#7B0E24]">
                    {formatRoleLabel(user.role)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 rounded-full p-1.5 text-xs font-medium text-[#6B4A4F] hover:bg-[#FAF1E4] hover:text-[#4B0815]"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden xl:inline">Sign out</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
