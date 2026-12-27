import { useEffect, useState } from "react";
import { ApiError, api } from "../../lib/api.ts";
import type { DiscoveryDocument } from "../../lib/types.ts";

const DEFAULT_LIFETIMES = [
  { label: "Authorization code TTL", value: "60 seconds (default)" },
  { label: "Access token TTL", value: "600 seconds / 10 minutes (default)" },
  { label: "ID token TTL", value: "600 seconds / 10 minutes (default)" },
  { label: "Refresh token TTL", value: "14 days from last use (default)" },
  { label: "Refresh family absolute limit", value: "30 days (default)" },
  { label: "Session idle timeout", value: "2 hours (default)" },
  { label: "Session absolute limit", value: "12 hours (default)" },
];

export function SettingsPage() {
  const [discovery, setDiscovery] = useState<DiscoveryDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const doc = await api.getDiscovery();
        if (!ignore) setDiscovery(doc);
      } catch (err) {
        if (!ignore) {
          setError(err instanceof ApiError ? err.message : "Failed to load discovery metadata");
        }
      }
    }
    void load();
    return () => {
      ignore = true;
    };
  }, []);

  const discoveryUrl = discovery
    ? `${discovery.issuer}/.well-known/openid-configuration`
    : `${window.location.origin}/.well-known/openid-configuration`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-600">
          Read-only provider metadata and configured token lifetime defaults.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Provider Identity</h2>
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Issuer</dt>
            <dd className="mt-1 break-all font-mono text-slate-900">
              {discovery?.issuer ?? "Loading..."}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Discovery URL
            </dt>
            <dd className="mt-1 break-all font-mono text-slate-900">{discoveryUrl}</dd>
          </div>
          {discovery && (
            <>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  JWKS URI
                </dt>
                <dd className="mt-1 break-all font-mono text-slate-900">{discovery.jwks_uri}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Signing Algorithms
                </dt>
                <dd className="mt-1 text-slate-900">
                  {discovery.id_token_signing_alg_values_supported.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Supported Grants
                </dt>
                <dd className="mt-1 text-slate-900">
                  {discovery.grant_types_supported.join(", ")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Supported Scopes
                </dt>
                <dd className="mt-1 text-slate-900">{discovery.scopes_supported.join(", ")}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  PKCE Methods
                </dt>
                <dd className="mt-1 text-slate-900">
                  {discovery.code_challenge_methods_supported.join(", ")}
                </dd>
              </div>
            </>
          )}
        </dl>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="mb-1 text-base font-semibold text-slate-900">Token Lifetimes</h2>
        <p className="mb-4 text-xs text-slate-500">
          Configured via server environment variables; shown here as policy defaults.
        </p>
        <dl className="divide-y divide-slate-200 text-sm">
          {DEFAULT_LIFETIMES.map((item) => (
            <div key={item.label} className="flex flex-wrap justify-between gap-2 py-2.5">
              <dt className="font-medium text-slate-700">{item.label}</dt>
              <dd className="font-mono text-xs text-slate-900">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
