import { useEffect, useState } from 'react';
import { Flag, Loader2, MessageSquare, ShieldAlert } from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminAppeals,
  fetchAdminReports,
  fetchReportedChatMessages,
  isModeratorOrSuper,
  moderateAdminReport,
  reviewBanAppeal,
  type AdminAppealRecord,
  type AdminReportRecord,
} from '../services/adminOperationsService';

const FILTERS = ['pending', 'reviewing', 'resolved', 'all'] as const;
const APPEAL_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;

export function ReportsPage() {
  const { user, isConfigured } = useAuth();
  const canModerate = isModeratorOrSuper(user?.role);

  const [activeTab, setActiveTab] = useState<'reports' | 'appeals'>('reports');
  const [statusFilter, setStatusFilter] = useState<(typeof FILTERS)[number]>('pending');
  const [reports, setReports] = useState<AdminReportRecord[]>([]);
  const [selected, setSelected] = useState<AdminReportRecord | null>(null);
  const [appealFilter, setAppealFilter] = useState<(typeof APPEAL_FILTERS)[number]>('pending');
  const [appeals, setAppeals] = useState<AdminAppealRecord[]>([]);
  const [selectedAppeal, setSelectedAppeal] = useState<AdminAppealRecord | null>(null);
  const [appealNotes, setAppealNotes] = useState('');
  const [notes, setNotes] = useState('');
  const [reportedMessages, setReportedMessages] = useState<
    Array<{ messageId: string; senderId: string; body: string; createdAt: string | null }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReports = async (filter: string) => {
    if (!isConfigured || !canModerate) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminReports(filter);
      setReports(list);
      setSelected(list[0] ?? null);
      setReportedMessages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  const loadAppeals = async (filter: string) => {
    if (!isConfigured || !canModerate) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminAppeals(filter);
      setAppeals(list);
      setSelectedAppeal(list[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load appeals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'reports') {
      void loadReports(statusFilter);
    } else {
      void loadAppeals(appealFilter);
    }
  }, [activeTab, statusFilter, appealFilter, isConfigured, canModerate]);

  const handleReviewAppeal = async (decision: 'approve' | 'reject') => {
    if (!selectedAppeal) return;
    if (appealNotes.trim().length < 3) {
      setError('Please enter written moderator notes explaining this appeal decision.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await reviewBanAppeal({
        appealId: selectedAppeal.appealId,
        decision,
        moderatorNotes: appealNotes.trim(),
      });
      setAppealNotes('');
      setNotice(`Appeal ${selectedAppeal.appealId} marked "${decision}".`);
      await loadAppeals(appealFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Appeal review failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: 'reviewing' | 'warn' | 'suspend' | 'ban' | 'resolve') => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await moderateAdminReport({
        reportId: selected.reportId,
        action,
        moderatorNotes: notes.trim() || undefined,
      });
      setNotes('');
      setNotice(`Report ${selected.reportId} updated with action "${action}".`);
      await loadReports(statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadReportedChat = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetchReportedChatMessages(selected.reportId);
      setReportedMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reported conversation.');
    } finally {
      setBusy(false);
    }
  };

  if (!canModerate) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-600" />
          <div>
            <h2 className="text-base font-semibold">Moderation Access Restricted</h2>
            <p className="mt-1 text-sm text-amber-800">
              Only Moderators and Super Admins can review safety reports and reported conversations.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Reports, Chat Moderation & Fair Appeals
          </h2>
          <p className="text-sm text-slate-600">
            Investigate safety reports, review reported conversations, and resolve ban appeals with explanations.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={[
                'rounded-xl px-3.5 py-1.5 text-xs font-semibold',
                activeTab === 'reports' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700',
              ].join(' ')}
            >
              Safety Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('appeals')}
              className={[
                'rounded-xl px-3.5 py-1.5 text-xs font-semibold',
                activeTab === 'appeals' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700',
              ].join(' ')}
            >
              Ban & Suspension Appeals
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeTab === 'reports'
            ? FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={[
                    'rounded-xl px-3 py-1.5 text-xs font-semibold capitalize',
                    statusFilter === f ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700',
                  ].join(' ')}
                >
                  {f}
                </button>
              ))
            : APPEAL_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setAppealFilter(f)}
                  className={[
                    'rounded-xl px-3 py-1.5 text-xs font-semibold capitalize',
                    appealFilter === f ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700',
                  ].join(' ')}
                >
                  {f}
                </button>
              ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-12">
          <Loader2 className="h-6 w-6 animate-spin text-rose-600" />
        </div>
      ) : activeTab === 'appeals' ? (
        appeals.length === 0 ? (
          <EmptyStateCard
            icon={Flag}
            title="No Appeals in Queue"
            description="No ban or suspension appeals match the selected filter."
            badgeText="Appeals • Queue Clear"
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              {appeals.map((ap) => (
                <button
                  key={ap.appealId}
                  type="button"
                  onClick={() => setSelectedAppeal(ap)}
                  className={[
                    'w-full rounded-xl px-3 py-3 text-left',
                    selectedAppeal?.appealId === ap.appealId ? 'bg-rose-50 text-rose-900' : 'hover:bg-slate-50',
                  ].join(' ')}
                >
                  <p className="text-sm font-semibold">User: {ap.userId}</p>
                  <p className="text-xs text-slate-500">
                    {ap.accountStatusAtAppeal} • {ap.status}
                    {ap.requestRefund ? ' • Refund requested' : ''}
                  </p>
                </button>
              ))}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
              {selectedAppeal && (
                <div className="space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-lg font-bold text-slate-900">
                      Appeal {selectedAppeal.appealId}
                    </h3>
                    <p className="text-xs text-slate-500">
                      User: {selectedAppeal.userId} • Status: {selectedAppeal.accountStatusAtAppeal}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <span className="font-semibold">Original Reason: </span>
                    {selectedAppeal.originalModerationReason || 'Not recorded'}
                  </div>
                  <p className="text-sm text-slate-800">{selectedAppeal.appealReason}</p>
                  <textarea
                    rows={3}
                    value={appealNotes}
                    onChange={(e) => setAppealNotes(e.target.value)}
                    placeholder="Written explanation for user (required)..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReviewAppeal('approve')}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approve & Restore Account
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReviewAppeal('reject')}
                      className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Reject with Notes
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : reports.length === 0 ? (
        <EmptyStateCard
          icon={Flag}
          title="No Safety Reports"
          description="No safety reports match the selected filter."
          badgeText="Reports • Queue Clear"
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            {reports.map((rep) => (
              <button
                key={rep.reportId}
                type="button"
                onClick={() => {
                  setSelected(rep);
                  setReportedMessages([]);
                }}
                className={[
                  'w-full rounded-xl px-3 py-3 text-left',
                  selected?.reportId === rep.reportId ? 'bg-rose-50 text-rose-900' : 'hover:bg-slate-50',
                ].join(' ')}
              >
                <p className="text-sm font-semibold capitalize">{rep.category.replace('_', ' ')}</p>
                <p className="text-xs text-slate-500">
                  Target: {rep.reportedUserId} • {rep.status}
                </p>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
            {selected && (
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-lg font-bold capitalize text-slate-900">
                    {selected.category.replace('_', ' ')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Report ID: {selected.reportId} • Reporter: {selected.reporterId} • Reported:{' '}
                    {selected.reportedUserId}
                  </p>
                </div>

                <p className="text-sm text-slate-700">{selected.details || 'No description provided.'}</p>

                {selected.matchId && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        Reported Match: {selected.matchId}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleLoadReportedChat}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-xs"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Inspect Reported Chat
                      </button>
                    </div>
                    {reportedMessages.length > 0 && (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pt-2">
                        {reportedMessages.map((m) => (
                          <div key={m.messageId} className="rounded-lg bg-white p-2 text-xs">
                            <span className="font-semibold">{m.senderId}: </span>
                            <span>{m.body}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Moderator notes..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />

                <div className="flex flex-wrap gap-2">
                  {(['reviewing', 'warn', 'suspend', 'ban', 'resolve'] as const).map((action) => (
                    <button
                      key={action}
                      type="button"
                      disabled={busy}
                      onClick={() => handleAction(action)}
                      className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold capitalize text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
