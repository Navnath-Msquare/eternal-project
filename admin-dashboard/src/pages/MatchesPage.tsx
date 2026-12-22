import { useEffect, useState } from 'react';
import { HeartHandshake, Loader2, Search } from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { useAuth } from '../context/AuthContext';
import { fetchAdminMatches, type AdminMatchRecord } from '../services/adminOperationsService';

export function MatchesPage() {
  const { isConfigured } = useAuth();
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<AdminMatchRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!isConfigured) return;
    setLoading(true);
    setError(null);
    try {
      setMatches(await fetchAdminMatches(query));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load matches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isConfigured]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Matches Management</h2>
          <p className="text-sm text-slate-600">
            Search match references by user ID or match ID. Private message bodies are never exposed.
          </p>
        </div>

        <div className="flex gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search user or match ID..."
              className="rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={load}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
          >
            Search
          </button>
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
      ) : matches.length === 0 ? (
        <EmptyStateCard
          icon={HeartHandshake}
          title="Match Insights Pending"
          description="Match records will appear here once members mutually like each other."
          badgeText="Matches • Directory"
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Match ID</th>
                <th className="px-4 py-3">Participants</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matches.map((m) => (
                <tr key={m.matchId}>
                  <td className="px-4 py-3 font-mono text-xs">{m.matchId}</td>
                  <td className="px-4 py-3 text-xs">{m.participantIds.join(' ↔ ')}</td>
                  <td className="px-4 py-3 capitalize">{m.status}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {m.createdAt ? new Date(m.createdAt).toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
