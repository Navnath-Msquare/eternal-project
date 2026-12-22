import { useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import {
  canModerateVerifications,
  fetchVerifications,
  resolvePrivateVerificationUrl,
  submitVerificationReview,
  type VerificationQueueItem,
} from '../services/adminProfileVerification';

const STATUS_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;

export function VerificationsPage() {
  const { user, isConfigured } = useAuth();
  const canModerate = canModerateVerifications(user?.role);

  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('pending');
  const [items, setItems] = useState<VerificationQueueItem[]>([]);
  const [selected, setSelected] = useState<VerificationQueueItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadQueue = async (filter: (typeof STATUS_FILTERS)[number]) => {
    if (!isConfigured || !canModerate) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchVerifications(filter);
      setItems(list);
      setSelected(list[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue(statusFilter);
  }, [statusFilter, isConfigured, canModerate]);

  useEffect(() => {
    let active = true;
    async function loadPreview() {
      if (selected?.url) {
        setPreviewUrl(selected.url);
        return;
      }
      if (!selected?.storagePath || !isConfigured) {
        setPreviewUrl(null);
        return;
      }
      try {
        const url = await resolvePrivateVerificationUrl(selected.storagePath);
        if (active) setPreviewUrl(url);
      } catch {
        if (active) setPreviewUrl(null);
      }
    }
    void loadPreview();
    return () => {
      active = false;
    };
  }, [selected?.verificationId, selected?.url, selected?.thumbnailUrl, selected?.storagePath, isConfigured]);

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selected || !canModerate) {
      return;
    }
    setError(null);
    setActionMessage(null);

    if (decision === 'rejected' && rejectionReason.trim().length < 5) {
      setError('Please enter a clear rejection reason (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      await submitVerificationReview({
        verificationId: selected.verificationId,
        decision,
        rejectionReason: decision === 'rejected' ? rejectionReason.trim() : undefined,
      });
      setRejectionReason('');
      setActionMessage(`Verification ${decision} successfully.`);
      await loadQueue(statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification review.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!canModerate) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h2 className="text-base font-semibold">Moderation Access Restricted</h2>
            <p className="mt-1 text-sm text-amber-800">
              Only authorized Moderators and Super Admins can view private verification photos and approve or reject identity requests.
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
          <h2 className="text-base font-semibold text-slate-900">Verification Queue</h2>
          <p className="text-sm text-slate-600">
            Review private member selfie submissions. Verification photos are never public.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setStatusFilter(filter)}
              className={[
                'rounded-xl px-3 py-1.5 text-xs font-semibold capitalize transition-colors',
                statusFilter === filter
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
              ].join(' ')}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {actionMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {actionMessage}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12">
          <Loader2 className="h-6 w-6 animate-spin text-rose-600" />
        </div>
      ) : items.length === 0 ? (
        <EmptyStateCard
          icon={BadgeCheck}
          title="Verification Queue Empty"
          description="No verification submissions match this filter. Private selfie submissions will appear here for moderator review."
          badgeText="Verifications • Queue Clear"
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            {items.map((item) => (
              <button
                key={item.verificationId}
                type="button"
                onClick={() => setSelected(item)}
                className={[
                  'w-full rounded-xl px-3 py-3 text-left transition-colors',
                  selected?.verificationId === item.verificationId
                    ? 'bg-rose-50 text-rose-900'
                    : 'hover:bg-slate-50',
                ].join(' ')}
              >
                <p className="text-sm font-semibold">
                  {item.userDisplayName || item.userId}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {item.type} • {item.status}
                </p>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
            {selected && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {selected.userDisplayName || selected.userId}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Verification ID: <code className="font-mono">{selected.verificationId}</code>
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">
                    {selected.status}
                  </span>
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
                  {previewUrl ? (
                    selected.mediaKind === 'video' ||
                    selected.type === 'selfie_video' ||
                    selected.contentType?.startsWith('video/') ? (
                      <video
                        src={previewUrl}
                        poster={selected.thumbnailUrl ?? undefined}
                        controls
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="max-h-96 w-full object-contain"
                      />
                    ) : (
                      <img
                        src={previewUrl}
                        alt="Private verification selfie"
                        className="max-h-96 w-full object-contain"
                      />
                    )
                  ) : (
                    <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                      Private verification preview loaded via authenticated Storage URL
                    </div>
                  )}
                </div>

                {selected.status === 'pending' && (
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    <div>
                      <label
                        htmlFor="verification-rejection-reason"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Rejection Reason (required if rejecting)
                      </label>
                      <textarea
                        id="verification-rejection-reason"
                        rows={3}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="e.g. Face is partially covered or lighting is too dark."
                        className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-rose-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDecision('approved')}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Approve Verification</span>
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleDecision('rejected')}
                        className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>Reject Verification</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
