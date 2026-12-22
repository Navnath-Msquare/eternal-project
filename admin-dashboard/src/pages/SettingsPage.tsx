import { useEffect, useState, type FormEvent } from 'react';
import { Save, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchDiscoverySettingsDoc,
  isSuperAdmin,
  saveDiscoverySettings,
} from '../services/adminOperationsService';

export function SettingsPage() {
  const { user, isConfigured } = useAuth();
  const canEdit = isSuperAdmin(user?.role);

  const [freeDailyLikeLimit, setFreeDailyLikeLimit] = useState(20);
  const [premiumDailyLikeLimit, setPremiumDailyLikeLimit] = useState(200);
  const [minAllowedAge, setMinAllowedAge] = useState(18);
  const [maxAllowedAge, setMaxAllowedAge] = useState(100);
  const [maxDistanceKm, setMaxDistanceKm] = useState(500);
  const [requireFaceVerification, setRequireFaceVerification] = useState(false);
  const [waitlistEnabled, setWaitlistEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!isConfigured) return;
      try {
        const d = await fetchDiscoverySettingsDoc();
        if (typeof d.freeDailyLikeLimit === 'number') setFreeDailyLikeLimit(d.freeDailyLikeLimit);
        if (typeof d.premiumDailyLikeLimit === 'number')
          setPremiumDailyLikeLimit(d.premiumDailyLikeLimit);
        if (typeof d.minAllowedAge === 'number') setMinAllowedAge(d.minAllowedAge);
        if (typeof d.maxAllowedAge === 'number') setMaxAllowedAge(d.maxAllowedAge);
        if (typeof d.maxDistanceKm === 'number') setMaxDistanceKm(d.maxDistanceKm);
        if (typeof d.requireFaceVerification === 'boolean')
          setRequireFaceVerification(d.requireFaceVerification);
        if (typeof d.waitlistEnabled === 'boolean') setWaitlistEnabled(d.waitlistEnabled);
      } catch {
        // Keep defaults
      }
    }
    void load();
  }, [isConfigured]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveDiscoverySettings({
        freeDailyLikeLimit,
        premiumDailyLikeLimit,
        minAllowedAge,
        maxAllowedAge,
        maxDistanceKm,
        requireFaceVerification,
        waitlistEnabled,
      });
      setNotice('Discovery and daily like limits saved and audited.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!canEdit && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Only Super Admins can modify discovery settings and daily like quotas.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">
          Discovery Filter Bounds & Daily Like Limits
        </h2>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Free Daily Like Limit</label>
            <input
              type="number"
              disabled={!canEdit}
              value={freeDailyLikeLimit}
              onChange={(e) => setFreeDailyLikeLimit(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Premium Daily Like Limit</label>
            <input
              type="number"
              disabled={!canEdit}
              value={premiumDailyLikeLimit}
              onChange={(e) => setPremiumDailyLikeLimit(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Minimum Allowed Age</label>
            <input
              type="number"
              disabled={!canEdit}
              value={minAllowedAge}
              onChange={(e) => setMinAllowedAge(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Maximum Allowed Age</label>
            <input
              type="number"
              disabled={!canEdit}
              value={maxAllowedAge}
              onChange={(e) => setMaxAllowedAge(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Max Discovery Distance (km)</label>
            <input
              type="number"
              disabled={!canEdit}
              value={maxDistanceKm}
              onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Trust & Rollout Controls
          </p>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={requireFaceVerification}
              onChange={(e) => setRequireFaceVerification(e.target.checked)}
            />
            <span>Require Mandatory Face Check Verification before Discovery</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={waitlistEnabled}
              onChange={(e) => setWaitlistEnabled(e.target.checked)}
            />
            <span>Enable Phased Waitlist for New Sign-Ups</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={!canEdit || saving}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? 'Saving...' : 'Save Discovery Settings'}</span>
        </button>
      </form>
    </div>
  );
}
