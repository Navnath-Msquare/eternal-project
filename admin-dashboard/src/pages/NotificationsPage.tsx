import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchNotificationCampaigns,
  isModeratorOrSuper,
  sendAdminNotificationCampaign,
  type NotificationCampaignRecord,
} from '../services/adminOperationsService';

export function NotificationsPage() {
  const { user, isConfigured } = useAuth();
  const canSend = isModeratorOrSuper(user?.role);

  const [targetType, setTargetType] = useState<'all' | 'user'>('all');
  const [targetUserId, setTargetUserId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [campaigns, setCampaigns] = useState<NotificationCampaignRecord[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHistory = async () => {
    if (!isConfigured) return;
    try {
      setCampaigns(await fetchNotificationCampaigns());
    } catch {
      // Keep page resilient when unconfigured
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [isConfigured]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!title.trim() || !body.trim()) {
      setError('Notification title and message body are required.');
      return;
    }
    if (targetType === 'user' && !targetUserId.trim()) {
      setError('Target user ID is required.');
      return;
    }

    setSending(true);
    try {
      const res = await sendAdminNotificationCampaign({
        targetType,
        targetUserId: targetType === 'user' ? targetUserId.trim() : undefined,
        title: title.trim(),
        body: body.trim(),
      });
      setTitle('');
      setBody('');
      setTargetUserId('');
      setNotice(`Notification queued/sent to ${res.recipientCount} recipient(s).`);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send notification.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleSend} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Send Push & In-App Notification</h2>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setTargetType('all')}
              className={[
                'flex-1 rounded-xl border py-2 text-xs font-semibold',
                targetType === 'all' ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-slate-200',
              ].join(' ')}
            >
              All Active Users
            </button>
            <button
              type="button"
              onClick={() => setTargetType('user')}
              className={[
                'flex-1 rounded-xl border py-2 text-xs font-semibold',
                targetType === 'user' ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-slate-200',
              ].join(' ')}
            >
              Specific User
            </button>
          </div>

          {targetType === 'user' && (
            <input
              type="text"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              placeholder="Target User UID"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notification Title"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />

          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Notification message body..."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm"
          />

          <button
            type="submit"
            disabled={!canSend || sending}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>{sending ? 'Sending...' : 'Send Notification'}</span>
          </button>
        </form>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Notification Preview</h2>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-600">
              <Bell className="h-4 w-4" /> Eternal • Now
            </div>
            <p className="mt-1.5 text-sm font-bold text-slate-900">
              {title || 'Notification Title Preview'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {body || 'Your message preview will appear here before sending.'}
            </p>
          </div>

          <h3 className="pt-2 text-sm font-semibold text-slate-900">Campaign History</h3>
          {campaigns.length === 0 ? (
            <p className="text-xs text-slate-500">No notification campaigns sent yet.</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {campaigns.map((c) => (
                <div key={c.campaignId} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                  <p className="font-semibold text-slate-900">{c.title}</p>
                  <p className="text-slate-600">{c.body}</p>
                  <p className="mt-1 text-slate-500">
                    Target: {c.targetType} • Recipients: {c.recipientCount} • Pushed: {c.pushDeliveredCount}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
