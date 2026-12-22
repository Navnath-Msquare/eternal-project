import { useEffect, useState, type FormEvent } from 'react';
import { Save, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchPublicContentDoc,
  isSuperAdmin,
  saveAppContent,
} from '../services/adminOperationsService';

export function ContentManagementPage() {
  const { user, isConfigured } = useAuth();
  const canEdit = isSuperAdmin(user?.role);

  const [interestsCsv, setInterestsCsv] = useState('Travel, Coffee, Music, Fitness, Cooking, Movies');
  const [promptsText, setPromptsText] = useState(
    'Two truths and a lie\nMy ideal Sunday morning\nA topic I could talk about for hours'
  );
  const [terms, setTerms] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [supportInfo, setSupportInfo] = useState('');
  const [headlineTagline, setHeadlineTagline] = useState(
    'Designed to be deleted • Real connections offline'
  );
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!isConfigured) return;
      try {
        const d = await fetchPublicContentDoc();
        if (Array.isArray(d.interestCategories)) {
          setInterestsCsv(d.interestCategories.join(', '));
        }
        if (Array.isArray(d.profilePrompts)) {
          setPromptsText(d.profilePrompts.join('\n'));
        }
        if (typeof d.termsAndConditions === 'string') setTerms(d.termsAndConditions);
        if (typeof d.privacyPolicy === 'string') setPrivacy(d.privacyPolicy);
        if (typeof d.supportInfo === 'string') setSupportInfo(d.supportInfo);
        if (typeof d.headlineTagline === 'string') setHeadlineTagline(d.headlineTagline);
        if (typeof d.maintenanceMode === 'boolean') setMaintenanceMode(d.maintenanceMode);
      } catch {
        // Use defaults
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
      await saveAppContent({
        interestCategories: interestsCsv.split(',').map((s) => s.trim()).filter(Boolean),
        profilePrompts: promptsText.split('\n').map((s) => s.trim()).filter(Boolean),
        termsAndConditions: terms.trim(),
        privacyPolicy: privacy.trim(),
        supportInfo: supportInfo.trim(),
        headlineTagline: headlineTagline.trim(),
        maintenanceMode,
      });
      setNotice('App content updated and version incremented.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save content.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {!canEdit && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Only Super Admins can modify published application content.</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Content & Policy Management</h2>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Interest Categories (comma-separated)
          </label>
          <input
            type="text"
            disabled={!canEdit}
            value={interestsCsv}
            onChange={(e) => setInterestsCsv(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Profile Prompts (one per line)
          </label>
          <textarea
            rows={4}
            disabled={!canEdit}
            value={promptsText}
            onChange={(e) => setPromptsText(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Terms & Conditions</label>
          <textarea
            rows={3}
            disabled={!canEdit}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Privacy Policy</label>
          <textarea
            rows={3}
            disabled={!canEdit}
            value={privacy}
            onChange={(e) => setPrivacy(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Support Information</label>
          <input
            type="text"
            disabled={!canEdit}
            value={supportInfo}
            onChange={(e) => setSupportInfo(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Destination Headline Tagline
          </label>
          <input
            type="text"
            disabled={!canEdit}
            value={headlineTagline}
            onChange={(e) => setHeadlineTagline(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={maintenanceMode}
            onChange={(e) => setMaintenanceMode(e.target.checked)}
          />
          <span>Enable App Maintenance Mode</span>
        </label>

        <div>
          <button
            type="submit"
            disabled={!canEdit || saving}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Content'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
