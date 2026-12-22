import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ChevronRight,
  Crown,
  DollarSign,
  Flag,
  Heart,
  HeartHandshake,
  MessageSquare,
  RefreshCw,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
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

export function DashboardPage() {
  const { user, isConfigured } = useAuth();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedMetric, setSelectedMetric] = useState<DashboardMetricKey | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [details, setDetails] = useState<DashboardMetricDetailsResult | null>(null);

  const loadAnalytics = async (isCancelled?: () => boolean) => {
    if (!isConfigured || !user) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchDashboardAnalytics();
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
    void loadAnalytics(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [isConfigured, user?.uid]);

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
    icon: typeof Users;
  }> = [
    { key: 'total_users', label: 'Total Users', value: String(analytics?.totalUsers ?? 0), icon: Users },
    { key: 'new_users', label: 'New Users (7d)', value: String(analytics?.newUsers ?? 0), icon: UserPlus },
    { key: 'active_users', label: 'Active Users', value: String(analytics?.activeUsers ?? 0), icon: Activity },
    { key: 'total_likes', label: 'Total Likes', value: String(analytics?.totalLikes ?? 0), icon: Heart },
    { key: 'total_matches', label: 'Total Matches', value: String(analytics?.totalMatches ?? 0), icon: HeartHandshake },
    { key: 'total_messages', label: 'Total Messages', value: String(analytics?.totalMessages ?? 0), icon: MessageSquare },
    { key: 'premium_users', label: 'Premium Users', value: String(analytics?.premiumSubscribers ?? 0), icon: Crown },
    { key: 'pending_reports', label: 'Pending Reports', value: String(analytics?.pendingReports ?? 0), icon: Flag },
    {
      key: 'revenue_summary',
      label: 'Revenue Summary',
      value: analytics?.revenueAvailable
        ? `$${(analytics.verifiedRevenueCents / 100).toFixed(2)}`
        : '$0.00',
      subtitle: analytics?.revenueAvailable
        ? 'Verified store purchases'
        : 'No verified payment events yet',
      icon: DollarSign,
    },
  ];

  const genderBreakdown = analytics?.genderBreakdown ?? DEFAULT_GENDER_BREAKDOWN;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Welcome, {user?.displayName || user?.email || 'Administrator'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Trusted server-side platform metrics, moderation queues, and operational controls. Click any card to inspect live details.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={[
              'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold',
              isConfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700',
            ].join(' ')}
          >
            {isConfigured ? 'Firebase Connected' : 'Firebase Config Pending'}
          </span>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((slot) => {
          const Icon = slot.icon;
          const isSelected = selectedMetric === slot.key;
          return (
            <button
              key={slot.key}
              type="button"
              onClick={() => void handleOpenMetricDetails(slot.key)}
              className={[
                'group cursor-pointer rounded-2xl border bg-white p-5 text-left shadow-xs transition hover:border-rose-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-rose-500/40',
                isSelected ? 'border-rose-400 ring-2 ring-rose-500/25' : 'border-slate-200',
              ].join(' ')}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-600 group-hover:text-slate-900">{slot.label}</p>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition group-hover:bg-rose-50 group-hover:text-rose-700">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <p className="text-2xl font-bold text-slate-900">{slot.value}</p>
                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-400 transition group-hover:text-rose-600">
                  Details
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              {slot.subtitle && <p className="mt-1 text-xs text-slate-500">{slot.subtitle}</p>}
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h3 className="text-base font-semibold text-slate-900">Gender Breakdown</h3>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Object.entries(genderBreakdown).map(([gender, count]) => {
            const metricKey = `gender_${gender}` as DashboardMetricKey;
            const isSelected = selectedMetric === metricKey;
            return (
              <button
                key={gender}
                type="button"
                onClick={() => void handleOpenMetricDetails(metricKey)}
                className={[
                  'group cursor-pointer rounded-xl border bg-slate-50 p-4 text-left transition hover:border-rose-300 hover:bg-white hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40',
                  isSelected ? 'border-rose-400 bg-white ring-2 ring-rose-500/25' : 'border-slate-100',
                ].join(' ')}
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase text-slate-500 group-hover:text-slate-800">
                    {gender.replace('_', ' ')}
                  </p>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-rose-600" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xl font-bold text-slate-900">{count ?? 0}</p>
              </button>
            );
          })}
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
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {details?.title || 'Loading Details...'}
                </h3>
                {details?.subtitle && (
                  <p className="mt-0.5 text-xs text-slate-500">{details.subtitle}</p>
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
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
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
                  <RefreshCw className="h-6 w-6 animate-spin text-rose-600" />
                  <p className="text-sm text-slate-500">Fetching live records...</p>
                </div>
              ) : detailsError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  {detailsError}
                </div>
              ) : !details || details.rows.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
                  <p className="text-sm font-semibold text-slate-800">No records found yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Live items for this category will appear here as users interact with the app.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {details.rows.map((row) => (
                    <div key={row.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{row.primary}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{row.secondary}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{row.meta}</p>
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
