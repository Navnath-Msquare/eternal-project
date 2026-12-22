import { useEffect, useState } from 'react';
import { Activity, Loader2 } from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import {
  fetchAdminAuditLogs,
  type AdminAuditLogRecord,
} from '../services/adminOperationsService';

export function ActivityLogsPage() {
  const { isConfigured } = useAuth();
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function load() {
      if (!isConfigured) return;
      setLoading(true);
      try {
        setLogs(await fetchAdminAuditLogs());
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [isConfigured]);

  if (loading) {
    return (
      <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-12">
        <Loader2 className="h-6 w-6 animate-spin text-rose-600" />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <EmptyStateCard
        icon={Activity}
        title="No Audit Events Recorded"
        description="Every moderation decision, role change, and settings update logged to adminLogs will appear here."
        badgeText="Activity Logs • Immutable"
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
          <tr>
            <th className="px-4 py-3">Action</th>
            <th className="px-4 py-3">Admin ID</th>
            <th className="px-4 py-3">Target</th>
            <th className="px-4 py-3">Timestamp</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {logs.map((log) => (
            <tr key={log.logId}>
              <td className="px-4 py-3 font-semibold">{log.action}</td>
              <td className="px-4 py-3 font-mono text-xs">{log.adminId}</td>
              <td className="px-4 py-3 font-mono text-xs">
                {log.targetCollection}/{log.targetId}
              </td>
              <td className="px-4 py-3 text-xs text-slate-500">
                {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
