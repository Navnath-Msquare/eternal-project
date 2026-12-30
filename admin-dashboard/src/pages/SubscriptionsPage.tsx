import { useEffect, useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminSubscriptions,
  type AdminOrderRecord,
  type AdminSubscriptionRecord,
  type PaymentEventRecord,
} from '../services/adminOperationsService';

const SUB_FILTERS = ['all', 'active', 'canceled', 'expired', 'revoked'] as const;

export function SubscriptionsPage() {
  const { isConfigured } = useAuth();
  const [filter, setFilter] = useState<(typeof SUB_FILTERS)[number]>('all');
  const [subscriptions, setSubscriptions] = useState<AdminSubscriptionRecord[]>([]);
  const [paymentEvents, setPaymentEvents] = useState<PaymentEventRecord[]>([]);
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!isConfigured) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAdminSubscriptions(filter);
        setSubscriptions(res.subscriptions);
        setPaymentEvents(res.paymentEvents);
        setOrders(res.orders ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load subscriptions.');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [filter, isConfigured]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Subscriptions & Verified Payment Events
          </h2>
          <p className="text-sm text-slate-600">
            Displays verified Razorpay, Google Play, and Apple IAP records only. Unverified revenue is never fabricated.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUB_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={[
                'rounded-xl px-3 py-1.5 text-xs font-semibold capitalize',
                filter === f ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700',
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

      {loading ? (
        <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-12">
          <Loader2 className="h-6 w-6 animate-spin text-rose-600" />
        </div>
      ) : subscriptions.length === 0 && paymentEvents.length === 0 && orders.length === 0 ? (
        <EmptyStateCard
          icon={CreditCard}
          title="Subscription Ledger Empty"
          description="Verified Play Store and Apple IAP subscriptions, orders, and payment events will populate here once live store credentials and sandbox/production purchases are processed."
          badgeText="Subscriptions • Verified Ledger"
        />
      ) : (
        <div className="space-y-6">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">User ID / Code</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Period End</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptions.map((s) => (
                  <tr key={s.subscriptionId}>
                    <td className="px-4 py-3 font-mono text-xs">{s.latestOrderId || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {s.userCode ? `${s.userCode} (${s.userId})` : s.userId}
                    </td>
                    <td className="px-4 py-3">{s.planId}</td>
                    <td className="px-4 py-3">{s.provider}</td>
                    <td className="px-4 py-3 capitalize">{s.status}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {orders.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-200 px-4 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Orders Ledger</h3>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((o) => (
                    <tr key={o.orderId}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{o.orderId}</td>
                      <td className="px-4 py-3 text-xs">
                        {o.userName || o.userCode || o.userId}
                      </td>
                      <td className="px-4 py-3">{o.planId}</td>
                      <td className="px-4 py-3">
                        {o.currency === 'USD' ? '$' : '₹'}
                        {(o.amountCents / 100).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 capitalize">{o.status}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {o.createdAt ? new Date(o.createdAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
