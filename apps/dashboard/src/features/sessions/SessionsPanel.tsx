import { useEffect, useState } from "react";
import { Modal } from "../../components/Modal.tsx";
import { ApiError, api } from "../../lib/api.ts";
import type { SafeSession, SafeUser } from "../../lib/types.ts";

interface SessionsPanelProps {
  user: SafeUser;
  onClose: () => void;
}

export function SessionsPanel({ user, onClose }: SessionsPanelProps) {
  const [sessions, setSessions] = useState<SafeSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.listUserSessions(user.id);
        if (!ignore) setSessions(res.sessions);
      } catch (err) {
        if (!ignore) {
          setError(err instanceof ApiError ? err.message : "Failed to load sessions");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    void load();
    return () => {
      ignore = true;
    };
  }, [user.id]);

  return (
    <Modal title={`Active sessions · ${user.email}`} onClose={onClose} maxWidthClass="max-w-2xl">
      {loading && <p className="text-sm text-slate-600">Loading sessions...</p>}
      {error && (
        <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {!loading && !error && sessions.length === 0 && (
        <p className="text-sm text-slate-600">No active sessions.</p>
      )}
      {!loading && !error && sessions.length > 0 && (
        <ul className="divide-y divide-slate-200">
          {sessions.map((s) => (
            <li key={s.id} className="space-y-1 py-3 text-sm">
              <div className="font-medium text-slate-900">
                {s.userAgent || "Unknown user agent"}
              </div>
              <div className="text-xs text-slate-600">
                IP: {s.ip || "—"} · Auth time: {new Date(s.authTime).toLocaleString()}
              </div>
              <div className="text-xs text-slate-500">
                Last seen: {new Date(s.lastSeenAt).toLocaleString()} · Expires:{" "}
                {new Date(s.expiresAt).toLocaleString()}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
