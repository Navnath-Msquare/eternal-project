import { useEffect, useState, type FormEvent } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  assignAdminRoleRemote,
  fetchAdminRoles,
  isSuperAdmin,
  type AdminRoleRecord,
} from '../services/adminOperationsService';
import type { AdminRole } from '../types/admin';

export function AdminRolesPage() {
  const { user, isConfigured } = useAuth();
  const canManageRoles = isSuperAdmin(user?.role);

  const [admins, setAdmins] = useState<AdminRoleRecord[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [role, setRole] = useState<AdminRole>('moderator');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRoles = async () => {
    if (!isConfigured || !canManageRoles) return;
    try {
      setAdmins(await fetchAdminRoles());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin roles.');
    }
  };

  useEffect(() => {
    void loadRoles();
  }, [isConfigured, canManageRoles]);

  if (!canManageRoles) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-600" />
          <div>
            <h2 className="text-base font-semibold">Super Admin Access Required</h2>
            <p className="mt-1 text-sm text-amber-800">
              Only active Super Admins can view and assign administrator roles.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!targetUid.trim()) {
      setError('Target Firebase Auth UID is required.');
      return;
    }

    setBusy(true);
    try {
      await assignAdminRoleRemote({ targetUid: targetUid.trim(), role, isActive });
      setTargetUid('');
      setNotice('Administrator role updated via server-controlled custom claims.');
      await loadRoles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign role.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleAssign} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Assign Administrator Role</h2>
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input
            type="text"
            value={targetUid}
            onChange={(e) => setTargetUid(e.target.value)}
            placeholder="Target Firebase Auth UID"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="super_admin">Super Admin</option>
            <option value="moderator">Moderator</option>
            <option value="support">Support Staff</option>
            <option value="analyst">Analyst</option>
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Active</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>{busy ? 'Updating...' : 'Save Role Assignment'}</span>
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">UID</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {admins.map((a) => (
              <tr key={a.uid}>
                <td className="px-4 py-3 font-mono text-xs">{a.uid}</td>
                <td className="px-4 py-3">{a.email || '—'}</td>
                <td className="px-4 py-3 capitalize">{a.role.replace('_', ' ')}</td>
                <td className="px-4 py-3">{a.isActive ? 'Active' : 'Inactive'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
