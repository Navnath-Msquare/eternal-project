import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Calendar,
  ChevronRight,
  Clock,
  Crown,
  FileText,
  Flag,
  Heart,
  HeartHandshake,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { CardWaveAccent, CoupleHeartArt, SilkRibbonsOverlay } from '../components/EternalHeroArt';
import { useAuth } from '../context/AuthContext';
import {
  fetchDashboardAnalytics,
  fetchDashboardMetricDetails,
  type DashboardAnalytics,
  type DashboardMetricDetailsResult,
  type DashboardMetricKey,
} from '../services/adminOperationsService';

const DEFAULT_GENDER_BREAKDOWN: Record<string, number> = {
  woman: 0,
  man: 0,
  non_binary: 0,
  other: 0,
};

function formatDashboardError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw || /\binternal\b/i.test(raw) || raw.includes('[0]')) {
    return 'Unable to reach analytics service right now. Please click Refresh.';
  }
  return raw;
}

const BADGE_CLASSES: Record<'emerald' | 'amber' | 'rose' | 'slate', string> = {
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  slate: 'bg-slate-100 text-slate-700',
};

function getLocalDateKey(daysOffset = 0): string {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateLabel(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDbTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? iso : dt.toLocaleString();
}

const GENDER_COLORS: Record<string, { label: string; color: string }> = {
  woman: { label: 'Women', color: '#E11D48' },
  man: { label: 'Man', color: '#D97706' },
  non_binary: { label: 'Non Binary', color: '#8B5CF6' },
  other: { label: 'Other', color: '#E2C49A' },
};

export function DashboardPage() {
  const { user, isConfigured } = useAuth();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey(0));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedMetric, setSelectedMetric] = useState<DashboardMetricKey | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [details, setDetails] = useState<DashboardMetricDetailsResult | null>(null);

  const loadAnalytics = async (targetDate = selectedDate, isCancelled?: () => boolean) => {
    if (!isConfigured || !user) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchDashboardAnalytics({ date: targetDate });
      if (!isCancelled?.()) {
        setAnalytics(next);
      }
    } catch (err) {
      if (!isCancelled?.()) {
        setError(formatDashboardError(err));
      }
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    void loadAnalytics(selectedDate, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [isConfigured, user?.uid]);

  const handleSelectDate = (nextDate: string) => {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    void loadAnalytics(nextDate);
  };

  const handleOpenMetricDetails = async (metricKey: DashboardMetricKey) => {
    setSelectedMetric(metricKey);
    setDetailsError(null);
    setDetailsLoading(true);
    setDetails(null);
    try {
      const result = await fetchDashboardMetricDetails(metricKey);
      setDetails(result);
    } catch (err) {
      setDetailsError(formatDashboardError(err));
    } finally {
      setDetailsLoading(false);
    }
  };

  const cards: Array<{
    key: DashboardMetricKey;
    label: string;
    value: string;
    subtitle?: string;
    trendText?: string;
    waveTone: 'rose' | 'gold';
    iconBg: string;
    icon: typeof Users;
    isRevenue?: boolean;
  }> = [
    {
      key: 'total_users',
      label: 'Total Users',
      value: String(analytics?.totalUsers ?? 0),
      trendText: `Today: ${analytics?.todayUsers ?? 0}`,
      waveTone: 'rose',
      iconBg: 'bg-[#7B0E24] text-white',
      icon: Users,
    },
    {
      key: 'new_users',
      label: 'New Users (7d)',
      value: String(analytics?.newUsers ?? 0),
      trendText: 'Last 7 days',
      waveTone: 'gold',
      iconBg: 'bg-[#9E471E] text-white',
      icon: UserPlus,
    },
    {
      key: 'active_users',
      label: 'Active Users',
      value: String(analytics?.activeUsers ?? 0),
      trendText: 'Active',
      waveTone: 'rose',
      iconBg: 'bg-[#630C1E] text-white',
      icon: Activity,
    },
    {
      key: 'total_likes',
      label: 'Total Likes',
      value: String(analytics?.totalLikes ?? 0),
      trendText: 'Swipes',
      waveTone: 'gold',
      iconBg: 'bg-[#8F1532] text-white',
      icon: Heart,
    },
    {
      key: 'total_matches',
      label: 'Total Matches',
      value: String(analytics?.totalMatches ?? 0),
      trendText: 'Mutual',
      waveTone: 'rose',
      iconBg: 'bg-[#7B0E24] text-white',
      icon: HeartHandshake,
    },
    {
      key: 'total_messages',
      label: 'Total Messages',
      value: String(analytics?.totalMessages ?? 0),
      trendText: 'Chats',
      waveTone: 'gold',
      iconBg: 'bg-[#5E0A1B] text-white',
      icon: MessageSquare,
    },
    {
      key: 'premium_users',
      label: 'Premium Users',
      value: String(analytics?.premiumSubscribers ?? 0),
      trendText: 'Paid plans',
      waveTone: 'rose',
      iconBg: 'bg-[#9E6A2A] text-white',
      icon: Crown,
    },
    {
      key: 'pending_reports',
      label: 'Pending Reports',
      value: String(analytics?.pendingReports ?? 0),
      trendText: 'Queue',
      waveTone: 'gold',
      iconBg: 'bg-[#8B1A2B] text-white',
      icon: Flag,
    },
    {
      key: 'revenue_summary',
      label: 'Revenue Summary',
      value: analytics?.revenueAvailable
        ? `₹${(analytics.verifiedRevenueCents / 100).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`
        : '₹0.00',
      subtitle: analytics?.revenueAvailable
        ? 'Verified payment revenue'
        : 'No verified payment events yet',
      waveTone: 'rose',
      iconBg: 'bg-[#6B0D20] text-white',
      icon: Wallet,
      isRevenue: true,
    },
  ];

  const genderBreakdown = analytics?.genderBreakdown ?? DEFAULT_GENDER_BREAKDOWN;
  const genderEntries = Object.entries(genderBreakdown);
  const totalGenderCount = genderEntries.reduce((acc, [, v]) => acc + (v ?? 0), 0);

  // Build SVG donut chart stroke offsets
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  return (
    <div className="space-y-5">
      {/* Top Crimson & Gold Welcome Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#4A0714] via-[#7A1025] to-[#560A19] px-6 py-6 text-white shadow-md">
        <SilkRibbonsOverlay className="pointer-events-none absolute right-0 bottom-0 left-0 h-44 w-full opacity-75" />

        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold tracking-tight text-[#FFF4E0] sm:text-[26px]">
              {`Welcome, ${user?.displayName || user?.email || 'Super Admin'} `}{' '}
              <span aria-hidden="true"></span>
            </h2>
            <p className="mt-1.5 text-sm text-[#F5D7DF]/90">
              Trusted server-side platform metrics, moderation queues, and operational controls. Click any card to inspect live details.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-[#2A040B]/75 px-3.5 py-1.5 text-xs font-semibold text-[#FFF4E0]">
                <span
                  className={[
                    'h-2 w-2 rounded-full',
                    isConfigured ? 'bg-emerald-400' : 'bg-amber-400',
                  ].join(' ')}
                />
                {isConfigured ? 'Firebase Connected' : 'Firebase Config Pending'}
              </span>

              <button
                type="button"
                onClick={() => void loadAnalytics(selectedDate)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E2BA78]/45 bg-[#2A040B]/75 px-4 py-1.5 text-xs font-semibold text-[#FFF4E0] transition hover:bg-[#3E0813] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Right Couple Heart Illustration + Eternal Script */}
          <div className="hidden items-center gap-5 pr-2 md:flex">
            <CoupleHeartArt className="h-36 w-48 shrink-0 drop-shadow-xl" />
            <div className="text-center">
              <p className="font-serif text-4xl font-bold italic text-[#F8DB9E]">Eternal</p>
              <p className="mt-1 text-xs font-medium tracking-wider text-[#F5D7DF]">
                Find &nbsp;•&nbsp; Connect &nbsp;•&nbsp; Belong
              </p>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Middle 9 KPI Cards + Quick Actions Column */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:col-span-3">
          {cards.map((slot) => {
            const Icon = slot.icon;
            const isSelected = selectedMetric === slot.key;
            return (
              <button
                key={slot.key}
                type="button"
                onClick={() => void handleOpenMetricDetails(slot.key)}
                className={[
                  'group relative cursor-pointer overflow-hidden rounded-2xl border bg-white p-4 pb-7 text-left shadow-xs transition hover:border-[#D99B66] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#7B0E24]/30',
                  isSelected ? 'border-[#7B0E24] ring-2 ring-[#7B0E24]/25' : 'border-[#EFE3D3]',
                ].join(' ')}
              >
                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-xs ${slot.iconBg}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#5E4549]">{slot.label}</p>
                      <p className="mt-0.5 text-2xl font-bold text-[#241316]">{slot.value}</p>
                    </div>
                  </div>

                  {slot.isRevenue ? (
                    <div className="flex flex-col items-end gap-1">
                      <ChevronRight className="h-4 w-4 text-[#8C6A6E] group-hover:text-[#7B0E24]" />
                      <div className="flex items-end gap-1 pt-1" aria-hidden="true">
                        <span className="h-3 w-1.5 rounded-t bg-[#F4C2CF]" />
                        <span className="h-5 w-1.5 rounded-t bg-[#EE9CB1]" />
                        <span className="h-7 w-1.5 rounded-t bg-[#E57491]" />
                      </div>
                    </div>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {slot.trendText}
                    </span>
                  )}
                </div>

                {slot.subtitle && (
                  <p className="relative z-10 mt-1 text-[11px] text-[#7B5D5A]">{slot.subtitle}</p>
                )}

                <CardWaveAccent tone={slot.waveTone} />
              </button>
            );
          })}
        </div>

        {/* Right Quick Actions Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#EFE3D3] bg-white p-5 shadow-xs">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#241316]">
              <Zap className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              <span>Quick Actions</span>
            </h3>
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => navigate('/users')}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7B0E24] to-[#560717] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:from-[#8F1532] hover:to-[#66091C]"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>View All Users</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/reports')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E8D9C8] bg-[#FCF7F1] px-4 py-2.5 text-xs font-semibold text-[#3A1B20] transition hover:bg-[#F5EADC]"
              >
                <Flag className="h-4 w-4 text-[#7B0E24]" aria-hidden="true" />
                <span>Generate Report</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/content-management')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E8D9C8] bg-[#FCF7F1] px-4 py-2.5 text-xs font-semibold text-[#3A1B20] transition hover:bg-[#F5EADC]"
              >
                <FileText className="h-4 w-4 text-[#7B0E24]" aria-hidden="true" />
                <span>Manage Content</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/activity-logs')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E8D9C8] bg-[#FCF7F1] px-4 py-2.5 text-xs font-semibold text-[#3A1B20] transition hover:bg-[#F5EADC]"
              >
                <Clock className="h-4 w-4 text-[#7B0E24]" aria-hidden="true" />
                <span>Check Logs</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleOpenMetricDetails('today_users')}
            className="mt-4 flex items-center justify-between rounded-xl border border-[#E8D9C8] bg-[#FAF2E8] px-3.5 py-2.5 text-left text-xs transition hover:border-[#D99B66]"
          >
            <span className="font-semibold text-[#4B0815]">Today&apos;s Joined Users</span>
            <span className="rounded-full bg-[#7B0E24] px-2.5 py-0.5 text-[11px] font-bold text-[#FFF4E0]">
              {analytics?.todayUsers ?? 0}
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Gender Breakdown (Donut Chart) + Secure & Trusted Banner */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl border border-[#EFE3D3] bg-white p-6 shadow-xs lg:col-span-2">
          <div className="relative z-10 flex items-center justify-between">
            <h3 className="text-base font-bold text-[#241316]">Gender Breakdown</h3>
            <button
              type="button"
              onClick={() => void handleOpenMetricDetails('total_users')}
              className="inline-flex items-center gap-1 rounded-full border border-[#E8D9C8] bg-[#FCF7F1] px-3 py-1 text-xs font-semibold text-[#4B0815] hover:bg-[#F5EADC]"
            >
              <span>View Details</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative z-10 mt-5 flex flex-col items-center gap-6 sm:flex-row">
            {/* SVG Donut Ring Chart */}
            <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="#F5EADC"
                  strokeWidth="14"
                />
                {totalGenderCount > 0 &&
                  genderEntries.map(([gender, count]) => {
                    const value = count ?? 0;
                    if (value <= 0) return null;
                    const dash = (value / totalGenderCount) * circumference;
                    const offset = runningOffset;
                    runningOffset += dash;
                    const color = GENDER_COLORS[gender]?.color ?? '#94A3B8';
                    return (
                      <circle
                        key={gender}
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="none"
                        stroke={color}
                        strokeWidth="14"
                        strokeDasharray={`${dash} ${circumference - dash}`}
                        strokeDashoffset={-offset}
                        strokeLinecap="round"
                      />
                    );
                  })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <Heart className="h-4 w-4 text-[#7B0E24]" aria-hidden="true" />
                <span className="text-[10px] font-semibold uppercase text-[#7B5D5A]">Total</span>
                <span className="text-xl font-bold text-[#241316]">{totalGenderCount}</span>
              </div>
            </div>

            {/* Gender Rows (Interactive) */}
            <div className="w-full flex-1 space-y-2">
              {genderEntries.map(([gender, count]) => {
                const value = count ?? 0;
                const pct =
                  totalGenderCount > 0 ? Math.round((value / totalGenderCount) * 100) : 0;
                const meta = GENDER_COLORS[gender] ?? {
                  label: gender.replace('_', ' '),
                  color: '#94A3B8',
                };
                const metricKey = `gender_${gender}` as DashboardMetricKey;
                const isSelected = selectedMetric === metricKey;
                return (
                  <button
                    key={gender}
                    type="button"
                    onClick={() => void handleOpenMetricDetails(metricKey)}
                    className={[
                      'flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition hover:bg-[#FAF2E8]',
                      isSelected ? 'bg-[#FAF2E8] ring-1 ring-[#7B0E24]/30' : '',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="font-medium text-[#3A1B20]">{meta.label}</span>
                    </div>
                    <div className="flex items-center gap-6">
                      <span className="font-bold text-[#241316]">{value}</span>
                      <span className="w-10 text-right text-xs font-medium text-[#7B5D5A]">
                        {pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <CardWaveAccent tone="rose" />
        </div>

        {/* Right Secure & Trusted Platform Card */}
        <div className="relative flex flex-col justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#520818] via-[#7A1026] to-[#3B0611] p-6 text-white shadow-md">
          <SilkRibbonsOverlay className="pointer-events-none absolute right-0 bottom-0 left-0 h-32 w-full opacity-80" />
          <Heart
            className="pointer-events-none absolute top-4 right-5 h-7 w-7 text-[#E9C484]/45"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#E2BA78]/60 bg-gradient-to-br from-[#F6D99F]/25 to-[#C98A32]/20 shadow-inner">
              <ShieldCheck className="h-8 w-8 text-[#F6D99F]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#FFF4E0]">
                Secure &amp; Trusted Platform
              </h3>
              <p className="mt-0.5 text-xs text-[#F5D7DF]/90">
                Your data is safe with Eternal
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Daily Users by Date (Today & Past Dates History) */}
      <div className="space-y-4 rounded-2xl border border-[#EFE3D3] bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#241316]">
              <Calendar className="h-4 w-4 text-[#7B0E24]" />
              <span>Daily Users by Date (Today &amp; Past Dates)</span>
            </h3>
            <p className="mt-0.5 text-xs text-[#7B5D5A]">
              Check how many users registered today or on any previous date, with exact DB timestamps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectDate(getLocalDateKey(0))}
              className={[
                'rounded-xl px-3 py-1.5 text-xs font-semibold',
                selectedDate === getLocalDateKey(0)
                  ? 'bg-[#7B0E24] text-white'
                  : 'border border-[#E8D9C8] bg-[#FCF7F1] text-[#3A1B20] hover:bg-[#F5EADC]',
              ].join(' ')}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleSelectDate(getLocalDateKey(-1))}
              className={[
                'rounded-xl px-3 py-1.5 text-xs font-semibold',
                selectedDate === getLocalDateKey(-1)
                  ? 'bg-[#7B0E24] text-white'
                  : 'border border-[#E8D9C8] bg-[#FCF7F1] text-[#3A1B20] hover:bg-[#F5EADC]',
              ].join(' ')}
            >
              Yesterday
            </button>
            <input
              type="date"
              aria-label="Select date for daily users"
              value={selectedDate}
              max={getLocalDateKey(0)}
              onChange={(e) => handleSelectDate(e.target.value)}
              className="rounded-xl border border-[#E6D6C5] bg-white px-3 py-1.5 text-xs font-medium text-[#241316] focus:border-[#7B0E24] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Date-wise Summary History */}
          <div className="rounded-xl border border-[#EFE3D3] bg-[#FCF7F1] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#7B5D5A]">
              Date-wise User Counts
            </p>
            {!analytics?.dailyUserCounts || analytics.dailyUserCounts.length === 0 ? (
              <p className="mt-3 text-xs text-[#7B5D5A]">
                No daily user records available yet.
              </p>
            ) : (
              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {analytics.dailyUserCounts.map((item) => {
                  const isActiveDate = item.date === selectedDate;
                  const isToday = item.date === (analytics.todayDate ?? getLocalDateKey(0));
                  return (
                    <button
                      key={item.date}
                      type="button"
                      onClick={() => handleSelectDate(item.date)}
                      className={[
                        'flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition',
                        isActiveDate
                          ? 'bg-[#7B0E24] font-semibold text-white'
                          : 'bg-white text-[#3A1B20] hover:bg-[#F5EADC]',
                      ].join(' ')}
                    >
                      <span>
                        {formatDateLabel(item.date)}
                        {isToday ? ' (Today)' : ''}
                      </span>
                      <span
                        className={[
                          'rounded-full px-2 py-0.5 text-[11px] font-bold',
                          isActiveDate
                            ? 'bg-white/20 text-white'
                            : 'bg-[#FAF1E4] text-[#4B0815]',
                        ].join(' ')}
                      >
                        {item.count} {item.count === 1 ? 'user' : 'users'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Users Registered on Selected Date */}
          <div className="rounded-xl border border-[#EFE3D3] bg-white p-4 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3D3] pb-3">
              <div>
                <p className="text-sm font-semibold text-[#241316]">
                  Users Joined on {formatDateLabel(selectedDate)}
                </p>
                <p className="text-xs text-[#7B5D5A]">
                  Total on {selectedDate}:{' '}
                  <span className="font-bold text-[#7B0E24]">
                    {analytics?.selectedDateUsersCount ?? analytics?.selectedDateUsers?.length ?? 0}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/users?joinedDate=${encodeURIComponent(selectedDate)}`)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E8D9C8] bg-[#FCF7F1] px-3 py-1.5 text-xs font-semibold text-[#4B0815] hover:bg-[#F5EADC]"
              >
                <span>Open in Users</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {!analytics?.selectedDateUsers || analytics.selectedDateUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#7B5D5A]">
                No users registered on {formatDateLabel(selectedDate)}. Select another date on the left or via the calendar picker.
              </div>
            ) : (
              <div className="mt-3 max-h-64 divide-y divide-[#F5EAE0] overflow-y-auto">
                {analytics.selectedDateUsers.map((member) => (
                  <div
                    key={member.uid}
                    className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#241316]">
                        {member.fullName || member.displayName || member.uid}
                        {member.userCode ? (
                          <span className="ml-2 font-mono text-xs font-normal text-[#7B5D5A]">
                            {member.userCode}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-[#7B5D5A]">
                        {member.gender || '—'}
                        {member.city ? ` • ${member.city}` : ''} • DB Created:{' '}
                        <span className="font-medium text-[#3A1B20]">
                          {formatDbTimestamp(member.createdAt)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-[#FAF1E4] px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#4B0815]">
                        {member.accountStatus}
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-700">
                        {member.subscriptionStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Metric Details Drawer / Modal */}
      {selectedMetric && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={details?.title || 'Metric Details'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#EFE3D3] bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-[#EFE3D3] px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-[#241316]">
                  {details?.title || 'Loading Details...'}
                </h3>
                {details?.subtitle && (
                  <p className="mt-0.5 text-xs text-[#7B5D5A]">{details.subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {details?.targetRoute && details?.targetLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      const dest = details.targetRoute!;
                      setSelectedMetric(null);
                      navigate(dest);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#7B0E24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5E0A1B]"
                  >
                    <span>{details.targetLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMetric(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Close details"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {detailsLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-10">
                  <RefreshCw className="h-6 w-6 animate-spin text-[#7B0E24]" />
                  <p className="text-sm text-[#7B5D5A]">Fetching live records...</p>
                </div>
              ) : detailsError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  {detailsError}
                </div>
              ) : !details || details.rows.length === 0 ? (
                <div className="rounded-xl border border-[#EFE3D3] bg-[#FCF7F1] p-8 text-center">
                  <p className="text-sm font-semibold text-[#241316]">No records found yet</p>
                  <p className="mt-1 text-xs text-[#7B5D5A]">
                    Live items for this category will appear here as users interact with the app.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F5EAE0] rounded-xl border border-[#EFE3D3]">
                  {details.rows.map((row) => (
                    <div key={row.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#241316]">{row.primary}</p>
                        <p className="mt-0.5 text-xs text-[#5E4549]">{row.secondary}</p>
                        <p className="mt-0.5 text-[11px] text-[#8C6A6E]">{row.meta}</p>
                      </div>
                      {row.badge && (
                        <span
                          className={[
                            'mt-2 inline-flex self-start rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase sm:mt-0 sm:self-center',
                            BADGE_CLASSES[row.badgeTone ?? 'slate'],
                          ].join(' ')}
                        >
                          {row.badge}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
