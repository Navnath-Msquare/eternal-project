import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  Ban,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import {
  deleteAdminUser,
  isModeratorOrSuper,
  isSuperAdmin,
  moderateProfilePhoto,
  searchAdminUsers,
  updateAdminUserStatus,
  type AdminUserRecord,
} from '../services/adminOperationsService';
import {
  resolvePrivateVerificationUrl,
  submitVerificationReview,
} from '../services/adminProfileVerification';

export function UsersPage() {
  const { user, isConfigured } = useAuth();
  const [searchParams] = useSearchParams();
  const canModerate = isModeratorOrSuper(user?.role);
  const canDelete = isSuperAdmin(user?.role);

  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [joinedDateFilter, setJoinedDateFilter] = useState(
    () => searchParams.get('joinedDate') ?? ''
  );
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUserRecord | null>(null);
  const [selfieImageUrl, setSelfieImageUrl] = useState<string | null>(null);
  const [selfieVideoUrl, setSelfieVideoUrl] = useState<string | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadUsers = async (targetPage = page) => {
    if (!isConfigured) return;
    setLoading(true);
    setError(null);
    try {
      const res = await searchAdminUsers({
        query,
        status: statusFilter,
        gender: genderFilter,
        joinedDate: joinedDateFilter || undefined,
        page: targetPage,
        pageSize: 20,
      });
      setUsers(res.users);
      setTotal(res.total);
      setSelectedUser((prev) =>
        prev ? res.users.find((u) => u.uid === prev.uid) ?? res.users[0] ?? null : res.users[0] ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const qParam = searchParams.get('q');
    const dateParam = searchParams.get('joinedDate');
    if (qParam !== null) setQuery(qParam);
    if (dateParam !== null) setJoinedDateFilter(dateParam);
  }, [searchParams]);

  useEffect(() => {
    void loadUsers(1);
  }, [isConfigured, statusFilter, genderFilter, joinedDateFilter]);

  useEffect(() => {
    let active = true;
    async function loadSelfie() {
      const sv = selectedUser?.selfieVerification;
      if (!sv) {
        setSelfieImageUrl(null);
        setSelfieVideoUrl(null);
        return;
      }

      const isVideo =
        sv.mediaKind === 'video' ||
        sv.contentType?.startsWith('video/') ||
        Boolean(sv.videoUrl);

      let resolvedImage = sv.thumbnailUrl || (!isVideo ? sv.url : null) || null;
      if (!resolvedImage && isConfigured) {
        const imgPath = sv.thumbnailStoragePath || (!isVideo ? sv.storagePath : null);
        if (imgPath) {
          resolvedImage = await resolvePrivateVerificationUrl(imgPath).catch(() => null);
        }
      }

      let resolvedVideo = isVideo ? sv.videoUrl || sv.url || null : null;
      if (isVideo && !resolvedVideo && sv.storagePath && isConfigured) {
        resolvedVideo = await resolvePrivateVerificationUrl(sv.storagePath).catch(() => null);
      }

      if (active) {
        setSelfieImageUrl(resolvedImage);
        setSelfieVideoUrl(resolvedVideo);
      }
    }
    void loadSelfie();
    return () => {
      active = false;
    };
  }, [
    selectedUser?.uid,
    selectedUser?.selfieVerification?.storagePath,
    selectedUser?.selfieVerification?.thumbnailStoragePath,
    selectedUser?.selfieVerification?.thumbnailUrl,
    selectedUser?.selfieVerification?.videoUrl,
    selectedUser?.selfieVerification?.url,
    isConfigured,
  ]);

  const handleSelfieDecision = async (decision: 'approved' | 'rejected') => {
    const verId = selectedUser?.selfieVerification?.verificationId;
    if (!verId || !canModerate) return;
    setError(null);
    setNotice(null);
    if (decision === 'rejected' && actionReason.trim().length < 5) {
      setError('Enter a clear rejection reason (at least 5 characters) in the reason field below before rejecting selfie.');
      return;
    }
    setBusy(true);
    try {
      await submitVerificationReview({
        verificationId: verId,
        decision,
        rejectionReason: decision === 'rejected' ? actionReason.trim() : undefined,
      });
      setActionReason('');
      setNotice(`Live selfie ${decision} and saved to database.`);
      await loadUsers(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review selfie verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusAction = async (action: 'warn' | 'suspend' | 'ban' | 'activate') => {
    if (!selectedUser || !canModerate) return;
    setError(null);
    setNotice(null);
    setConfirmDeleteUid(null);
    setBusy(true);
    const defaultReasons: Record<'warn' | 'suspend' | 'ban' | 'activate', string> = {
      warn: 'Community guidelines warning issued by moderator.',
      suspend: 'Account temporarily suspended by administrator.',
      ban: 'Account permanently banned by administrator.',
      activate: 'Account reactivated by administrator.',
    };
    try {
      const trimmed = actionReason.trim();
      const reason = trimmed.length >= 3 ? trimmed : defaultReasons[action];
      await updateAdminUserStatus({
        targetUid: selectedUser.uid,
        action,
        reason,
      });
      setActionReason('');
      setNotice(`Applied "${action}" to ${selectedUser.displayName || selectedUser.uid}.`);
      await loadUsers(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser || !canDelete) return;
    if (confirmDeleteUid !== selectedUser.uid) {
      setConfirmDeleteUid(selectedUser.uid);
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    const deletedLabel = selectedUser.displayName || selectedUser.uid;
    try {
      await deleteAdminUser(selectedUser.uid, actionReason.trim() || 'Super admin deletion');
      setConfirmDeleteUid(null);
      setActionReason('');
      setSelectedUser(null);
      setNotice(`Deleted account ${deletedLabel}.`);
      await loadUsers(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    if (!selectedUser || !canModerate) return;
    setBusy(true);
    try {
      await moderateProfilePhoto({
        targetUid: selectedUser.uid,
        photoId,
        action: 'remove',
        reason: actionReason.trim() || 'Removed by moderator',
      });
      setNotice('Photo removed and user notified.');
      await loadUsers(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to moderate photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">User Profiles & Management</h2>
            <p className="text-sm text-slate-600">
              Search, filter, inspect profile completion, moderate photos, and manage account status.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500">Total matching: {total}</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadUsers(1);
              }}
              placeholder="Search by name, UID, user code, order ID, email, or phone..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="banned">Banned</option>
          </select>
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value)}
            aria-label="Filter by gender"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="all">All Genders</option>
            <option value="woman">Woman</option>
            <option value="man">Man</option>
            <option value="non_binary">Non-binary</option>
            <option value="other">Other</option>
          </select>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={joinedDateFilter}
              onChange={(e) => setJoinedDateFilter(e.target.value)}
              aria-label="Filter by joined date"
              className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm"
            />
            {joinedDateFilter && (
              <button
                type="button"
                onClick={() => setJoinedDateFilter('')}
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadUsers(1)}
          className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        >
          Apply Search & Filters
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loading && users.length === 0 ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12">
          <Loader2 className="h-6 w-6 animate-spin text-rose-600" />
        </div>
      ) : users.length === 0 ? (
        <EmptyStateCard
          icon={Users}
          title="No Member Profiles Found"
          description="Registered member profiles will appear here with search, pagination, and moderation controls."
          badgeText="Users • Directory"
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            {users.map((member) => (
              <button
                key={member.uid}
                type="button"
                onClick={() => setSelectedUser(member)}
                className={[
                  'flex w-full items-center justify-between rounded-xl px-3 py-3 text-left transition-colors',
                  selectedUser?.uid === member.uid ? 'bg-rose-50 text-rose-900' : 'hover:bg-slate-50',
                ].join(' ')}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {member.fullName || member.displayName || member.firstName || member.uid}
                    {member.age ? `, ${member.age}` : ''}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {member.accountStatus} • {member.profileCompletion}% • {member.subscriptionStatus}
                  </p>
                  {member.createdAt && (
                    <p className="truncate text-[11px] text-slate-400">
                      Joined: {new Date(member.createdAt).toLocaleDateString()}
                    </p>
                  )}
                </div>
                {member.isVerified && <BadgeCheck className="h-4 w-4 shrink-0 text-blue-600" />}
              </button>
            ))}

            <div className="flex items-center justify-between pt-3 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  void loadUsers(prev);
                }}
                className="rounded-lg border px-2.5 py-1 disabled:opacity-40"
              >
                Prev
              </button>
              <span>Page {page}</span>
              <button
                type="button"
                disabled={page * 20 >= total}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadUsers(next);
                }}
                className="rounded-lg border px-2.5 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
            {selectedUser && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900">
                        {selectedUser.fullName || selectedUser.displayName || selectedUser.firstName}
                        {selectedUser.age ? `, ${selectedUser.age}` : ''}
                      </h3>
                      {selectedUser.isVerified && (
                        <BadgeCheck className="h-5 w-5 text-blue-600" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      UID: <code className="font-mono">{selectedUser.uid}</code>
                      {selectedUser.userCode ? (
                        <>
                          {' '}• Code: <code className="font-mono font-semibold text-slate-700">{selectedUser.userCode}</code>
                        </>
                      ) : null}{' '}
                      • Gender:{' '}
                      <span className="font-semibold capitalize">
                        {selectedUser.gender || '—'}
                      </span>{' '}
                      • Status:{' '}
                      <span className="font-semibold uppercase">{selectedUser.accountStatus}</span>
                    </p>
                    {selectedUser.createdAt && (
                      <p className="mt-1 text-xs text-slate-600">
                        Created Date: {new Date(selectedUser.createdAt).toLocaleString()}
                      </p>
                    )}
                    {selectedUser.dobIso && (
                      <p className="mt-1 text-xs text-slate-600">DOB: {selectedUser.dobIso}</p>
                    )}
                    {selectedUser.phoneNumber && (
                      <p className="mt-1 text-xs text-slate-600">Phone: {selectedUser.phoneNumber}</p>
                    )}
                    {(selectedUser.jobTitle || selectedUser.education || selectedUser.heightCm) && (
                      <p className="mt-1 text-xs text-slate-600">
                        {[
                          selectedUser.jobTitle,
                          selectedUser.education,
                          selectedUser.heightCm ? `${selectedUser.heightCm} cm` : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-600">
                      Plan:{' '}
                      <span className="font-semibold uppercase">
                        {selectedUser.subscriptionStatus || 'free'}
                      </span>
                      {selectedUser.latestOrderId ? (
                        <>
                          {' '}• Latest Order:{' '}
                          <code className="font-mono font-semibold text-slate-800">
                            {selectedUser.latestOrderId}
                          </code>
                        </>
                      ) : null}
                      {selectedUser.orderIds && selectedUser.orderIds.length > 1
                        ? ` (${selectedUser.orderIds.length} orders)`
                        : ''}
                    </p>
                    {selectedUser.location?.city && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {selectedUser.location.city}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
                    {selectedUser.profileCompletion}% Complete
                  </span>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-500">Bio</h4>
                  <p className="mt-1 text-sm text-slate-700">{selectedUser.bio || 'No bio added.'}</p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase text-slate-500">
                    Profile Photos ({selectedUser.photos.length}/6)
                  </h4>
                  {selectedUser.photos.length === 0 ? (
                    <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                      No profile photos uploaded yet.
                    </p>
                  ) : (
                    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {selectedUser.photos.map((photo, index) => (
                        <div key={photo.id} className="space-y-1">
                          <div className="relative overflow-hidden rounded-xl border border-slate-200">
                            <img src={photo.url} alt={`Member ${index + 1}`} className="h-28 w-full object-cover" />
                            <span className="absolute top-1.5 left-1.5 rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white">
                              #{index + 1}
                            </span>
                          </div>
                          {canModerate && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRemovePhoto(photo.id)}
                              className="w-full rounded-lg bg-rose-50 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Remove Photo
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-rose-600" />
                      <h4 className="text-xs font-semibold uppercase text-slate-700">
                        Live Selfie Verification
                      </h4>
                    </div>
                    <span
                      className={[
                        'rounded-full px-2.5 py-0.5 text-xs font-bold uppercase',
                        selectedUser.verificationStatus === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : selectedUser.verificationStatus === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : selectedUser.verificationStatus === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700',
                      ].join(' ')}
                    >
                      {selectedUser.verificationStatus || 'unsubmitted'}
                    </span>
                  </div>

                  {selectedUser.selfieVerification ? (
                    <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="flex shrink-0 flex-wrap gap-3">
                        <div className="relative h-48 w-44 overflow-hidden rounded-2xl border-2 border-emerald-500 bg-slate-900">
                          {selfieImageUrl ? (
                            <img
                              src={selfieImageUrl}
                              alt="User verification selfie"
                              className="h-full w-full object-cover"
                            />
                          ) : selfieVideoUrl ? (
                            <video
                              src={selfieVideoUrl}
                              controls
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-2 text-center text-xs text-slate-300">
                              Loading selfie image...
                            </div>
                          )}
                          {selfieImageUrl && (
                            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                              Selfie Image
                            </span>
                          )}
                        </div>

                        {selfieImageUrl && selfieVideoUrl && (
                          <div className="relative h-48 w-44 overflow-hidden rounded-2xl border-2 border-slate-300 bg-black">
                            <video
                              src={selfieVideoUrl}
                              poster={selfieImageUrl}
                              controls
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                              5s Video
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex-1 space-y-2 text-xs text-slate-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            {selectedUser.selfieVerification.mediaKind === 'video' ||
                            Boolean(selectedUser.selfieVerification.videoUrl)
                              ? `${selectedUser.selfieVerification.durationSeconds ?? 5}s Live Video Selfie`
                              : 'Live Selfie'}
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {selectedUser.selfieVerification.livenessPassed
                              ? 'Real Person Verified'
                              : selectedUser.selfieVerification.faceDetected
                                ? 'Face Detected'
                                : 'Uploaded'}
                          </span>
                        </div>
                        {selectedUser.selfieVerification.detectedGender && (
                          <p>
                            Detected Subject:{' '}
                            <span className="font-semibold capitalize">
                              {selectedUser.selfieVerification.detectedGender}
                            </span>{' '}
                            (Confidence:{' '}
                            {Math.round((selectedUser.selfieVerification.confidence ?? 0) * 100)}%)
                          </p>
                        )}
                        {selectedUser.selfieVerification.capturedAt && (
                          <p className="text-slate-500">
                            Captured: {new Date(selectedUser.selfieVerification.capturedAt).toLocaleString()}
                          </p>
                        )}

                        {canModerate &&
                          selectedUser.selfieVerification.status === 'pending' &&
                          selectedUser.selfieVerification.verificationId && (
                            <div className="flex flex-wrap gap-2 pt-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSelfieDecision('approved')}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Save Verified
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSelfieDecision('rejected')}
                                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject Selfie
                              </button>
                            </div>
                          )}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      No live verification selfie submitted yet.
                    </p>
                  )}
                </div>

                {canModerate && (
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <input
                      type="text"
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      placeholder="Moderation reason / note..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusAction('warn')}
                        className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-45"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" /> Warn
                      </button>
                      <button
                        type="button"
                        disabled={busy || selectedUser.accountStatus === 'suspended'}
                        onClick={() => handleStatusAction('suspend')}
                        className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-45"
                      >
                        Suspend
                      </button>
                      <button
                        type="button"
                        disabled={busy || selectedUser.accountStatus === 'banned'}
                        onClick={() => handleStatusAction('ban')}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45"
                      >
                        <Ban className="h-3.5 w-3.5" /> Ban
                      </button>
                      <button
                        type="button"
                        disabled={busy || selectedUser.accountStatus === 'active'}
                        onClick={() => handleStatusAction('activate')}
                        className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
                      >
                        Activate
                      </button>
                      {canDelete && (
                        confirmDeleteUid === selectedUser.uid ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={handleDeleteUser}
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Confirm Delete
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteUid(null)}
                              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleDeleteUser}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-45"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete User
                          </button>
                        )
                      )}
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
