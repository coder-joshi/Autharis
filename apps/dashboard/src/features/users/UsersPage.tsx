import { useCallback, useEffect, useState, type FormEvent } from "react";
import { StatusBadge } from "../../components/StatusBadge.tsx";
import { ApiError, api } from "../../lib/api.ts";
import type { SafeUser } from "../../lib/types.ts";
import { SessionsPanel } from "../sessions/SessionsPanel.tsx";

export function UsersPage() {
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessionsUser, setSessionsUser] = useState<SafeUser | null>(null);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listUsers({ limit: 50, q: q || undefined });
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers(activeQuery);
  }, [activeQuery, loadUsers]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    setActiveQuery(queryInput.trim());
  }

  async function toggleStatus(user: SafeUser) {
    setError(null);
    setNotice(null);
    try {
      if (user.status === "active") {
        await api.disableUser(user.id);
        setNotice(`Disabled ${user.email} and revoked their sessions and tokens.`);
      } else {
        await api.enableUser(user.id);
        setNotice(`Enabled ${user.email}.`);
      }
      await loadUsers(activeQuery);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user");
    }
  }

  async function handleRevoke(user: SafeUser) {
    setError(null);
    setNotice(null);
    try {
      await api.revokeUserSessions(user.id);
      setNotice(`Revoked all sessions and tokens for ${user.email}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke sessions");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Users</h1>
          <p className="text-sm text-slate-600">
            Search accounts, manage status, and inspect sessions.
          </p>
        </div>
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Search by email..."
            className="w-60 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Search
          </button>
        </form>
      </div>

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Verified</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading users...
                </td>
              </tr>
            )}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No users found.
                </td>
              </tr>
            )}
            {!loading &&
              users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{user.email}</td>
                  <td className="px-4 py-3 text-slate-600">{user.displayName ?? "—"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={user.role} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={user.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {user.emailVerified ? "Yes" : "No"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSessionsUser(user)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Sessions
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevoke(user)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Revoke access
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleStatus(user)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {user.status === "active" ? "Disable" : "Enable"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {sessionsUser && <SessionsPanel user={sessionsUser} onClose={() => setSessionsUser(null)} />}
    </div>
  );
}
