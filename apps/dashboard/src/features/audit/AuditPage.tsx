import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api.ts";
import type { AuditEvent } from "../../lib/types.ts";

export function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [eventTypeInput, setEventTypeInput] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const loadEvents = useCallback(async (eventType: string, before?: string) => {
    setLoading(true);
    setError(null);
    try {
      const limit = 25;
      const res = await api.listAudit({
        limit,
        eventType: eventType || undefined,
        before,
      });
      setEvents((prev) => (before ? [...prev, ...res.events] : res.events));
      setHasMore(res.events.length === limit);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load audit events");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents(activeFilter);
  }, [activeFilter, loadEvents]);

  function handleFilter(e: FormEvent) {
    e.preventDefault();
    setActiveFilter(eventTypeInput.trim());
  }

  function handleLoadMore() {
    const last = events[events.length - 1];
    if (!last) return;
    void loadEvents(activeFilter, last.createdAt);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Audit Log</h1>
          <p className="text-sm text-slate-600">Review authentication and administrative events.</p>
        </div>
        <form onSubmit={handleFilter} className="flex items-center gap-2">
          <input
            type="text"
            value={eventTypeInput}
            onChange={(e) => setEventTypeInput(e.target.value)}
            placeholder="Filter by event type..."
            className="w-64 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Filter
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Event</th>
              <th className="px-4 py-3">Actor / Subject</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading && events.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Loading audit events...
                </td>
              </tr>
            )}
            {!loading && events.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No audit events found.
                </td>
              </tr>
            )}
            {events.map((ev) => (
              <tr key={ev.id} className="align-top hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                  {new Date(ev.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900">
                  {ev.eventType}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <div>Actor: {ev.actorUserId ?? "—"}</div>
                  <div>
                    Subject: {ev.subjectType ? `${ev.subjectType}: ` : ""}
                    {ev.subjectId ?? "—"}
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                  {ev.ip ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <pre className="max-w-xs overflow-x-auto rounded bg-slate-50 p-2 font-mono text-xs text-slate-700">
                    {JSON.stringify(ev.metadata, null, 2)}
                  </pre>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={handleLoadMore}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
