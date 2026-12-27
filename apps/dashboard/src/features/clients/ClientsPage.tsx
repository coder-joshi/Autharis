import { useCallback, useEffect, useState, type FormEvent } from "react";
import { FieldIssues } from "../../components/FieldIssues.tsx";
import { Modal } from "../../components/Modal.tsx";
import { SecretModal } from "../../components/SecretModal.tsx";
import { StatusBadge } from "../../components/StatusBadge.tsx";
import { ApiError, api, type ClientFormPayload } from "../../lib/api.ts";
import type { ClientSummary, ClientWithUris, ZodIssueLike } from "../../lib/types.ts";

const ALL_SCOPES = ["openid", "profile", "email", "offline_access"] as const;
const ALL_GRANTS = ["authorization_code", "refresh_token"] as const;

function parseLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

interface ClientFormModalProps {
  mode: "create" | "edit";
  initial?: ClientWithUris;
  onClose: () => void;
  onSaved: (createdSecret?: { clientId: string; secret: string }) => void;
}

function ClientFormModal({ mode, initial, onClose, onSaved }: ClientFormModalProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<"public" | "confidential">(initial?.type ?? "confidential");
  const [authMethod, setAuthMethod] = useState<
    "none" | "client_secret_basic" | "client_secret_post"
  >(initial?.tokenEndpointAuthMethod ?? "client_secret_basic");
  const [redirectUrisText, setRedirectUrisText] = useState(
    initial ? initial.redirectUris.join("\n") : "",
  );
  const [postLogoutText, setPostLogoutText] = useState(
    initial ? initial.postLogoutRedirectUris.join("\n") : "",
  );
  const [grantTypes, setGrantTypes] = useState<string[]>(
    initial?.grantTypes ?? ["authorization_code"],
  );
  const [allowedScopes, setAllowedScopes] = useState<string[]>(
    initial?.allowedScopes ?? ["openid", "profile", "email"],
  );
  const [requirePkce, setRequirePkce] = useState(initial?.requirePkce ?? true);
  const [requireConsent, setRequireConsent] = useState(initial?.requireConsent ?? true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ZodIssueLike[]>([]);

  function toggleItem(list: string[], item: string, setter: (next: string[]) => void) {
    setter(list.includes(item) ? list.filter((v) => v !== item) : [...list, item]);
  }

  function handleTypeChange(nextType: "public" | "confidential") {
    setType(nextType);
    if (nextType === "public") {
      setAuthMethod("none");
      setRequirePkce(true);
    } else if (authMethod === "none") {
      setAuthMethod("client_secret_basic");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setIssues([]);

    const basePayload: ClientFormPayload = {
      name,
      type,
      tokenEndpointAuthMethod: authMethod,
      redirectUris: parseLines(redirectUrisText),
      postLogoutRedirectUris: parseLines(postLogoutText),
      grantTypes,
      allowedScopes,
      requirePkce: type === "public" ? true : requirePkce,
      requireConsent,
    };

    try {
      if (mode === "create") {
        const res = await api.createClient(basePayload);
        onSaved(
          res.clientSecret
            ? { clientId: res.client.clientId, secret: res.clientSecret }
            : undefined,
        );
      } else if (initial) {
        await api.updateClient(initial.id, {
          name: basePayload.name,
          redirectUris: basePayload.redirectUris,
          postLogoutRedirectUris: basePayload.postLogoutRedirectUris,
          grantTypes: basePayload.grantTypes,
          allowedScopes: basePayload.allowedScopes,
          requirePkce: basePayload.requirePkce,
          requireConsent: basePayload.requireConsent,
        });
        onSaved();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setIssues(err.issues);
      } else {
        setError("Failed to save client");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={mode === "create" ? "Register OAuth Client" : `Edit Client · ${initial?.name ?? ""}`}
      onClose={onClose}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="client-name" className="block text-sm font-medium text-slate-700">
            Name
          </label>
          <input
            id="client-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={100}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
          <FieldIssues issues={issues} field="name" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="client-type" className="block text-sm font-medium text-slate-700">
              Client Type
            </label>
            <select
              id="client-type"
              value={type}
              disabled={mode === "edit"}
              onChange={(e) => handleTypeChange(e.target.value as "public" | "confidential")}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="confidential">confidential</option>
              <option value="public">public</option>
            </select>
            {mode === "edit" && (
              <p className="mt-1 text-xs text-slate-500">Type cannot be changed after creation.</p>
            )}
            <FieldIssues issues={issues} field="type" />
          </div>

          <div>
            <label htmlFor="client-auth" className="block text-sm font-medium text-slate-700">
              Token Auth Method
            </label>
            <select
              id="client-auth"
              value={authMethod}
              disabled={mode === "edit" || type === "public"}
              onChange={(e) =>
                setAuthMethod(
                  e.target.value as "none" | "client_secret_basic" | "client_secret_post",
                )
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            >
              {type === "public" ? (
                <option value="none">none</option>
              ) : (
                <>
                  <option value="client_secret_basic">client_secret_basic</option>
                  <option value="client_secret_post">client_secret_post</option>
                </>
              )}
            </select>
            <FieldIssues issues={issues} field="tokenEndpointAuthMethod" />
          </div>
        </div>

        <div>
          <label htmlFor="redirect-uris" className="block text-sm font-medium text-slate-700">
            Redirect URIs (one per line)
          </label>
          <textarea
            id="redirect-uris"
            rows={3}
            value={redirectUrisText}
            onChange={(e) => setRedirectUrisText(e.target.value)}
            placeholder="https://app.example.com/callback"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs focus:border-slate-500 focus:outline-none"
          />
          <FieldIssues issues={issues} field="redirectUris" />
        </div>

        <div>
          <label htmlFor="post-logout-uris" className="block text-sm font-medium text-slate-700">
            Post-Logout Redirect URIs (optional, one per line)
          </label>
          <textarea
            id="post-logout-uris"
            rows={2}
            value={postLogoutText}
            onChange={(e) => setPostLogoutText(e.target.value)}
            placeholder="https://app.example.com/"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs focus:border-slate-500 focus:outline-none"
          />
          <FieldIssues issues={issues} field="postLogoutRedirectUris" />
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Grant Types</p>
          <div className="flex flex-wrap gap-4">
            {ALL_GRANTS.map((grant) => (
              <label key={grant} className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={grantTypes.includes(grant)}
                  onChange={() => toggleItem(grantTypes, grant, setGrantTypes)}
                />
                <span>{grant}</span>
              </label>
            ))}
          </div>
          <FieldIssues issues={issues} field="grantTypes" />
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Allowed Scopes</p>
          <div className="flex flex-wrap gap-4">
            {ALL_SCOPES.map((scope) => (
              <label key={scope} className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={allowedScopes.includes(scope)}
                  onChange={() => toggleItem(allowedScopes, scope, setAllowedScopes)}
                />
                <span>{scope}</span>
              </label>
            ))}
          </div>
          <FieldIssues issues={issues} field="allowedScopes" />
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={type === "public" ? true : requirePkce}
              disabled={type === "public"}
              onChange={(e) => setRequirePkce(e.target.checked)}
            />
            <span>Require PKCE (S256)</span>
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={requireConsent}
              onChange={(e) => setRequireConsent(e.target.checked)}
            />
            <span>Require consent</span>
          </label>
        </div>
        <FieldIssues issues={issues} field="requirePkce" />

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : mode === "create" ? "Register client" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface RotateSecretModalProps {
  client: ClientSummary;
  onClose: () => void;
  onRotated: (secret: string) => void;
}

function RotateSecretModal({ client, onClose, onRotated }: RotateSecretModalProps) {
  const [overlapSeconds, setOverlapSeconds] = useState("0");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ZodIssueLike[]>([]);

  async function handleRotate(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setIssues([]);
    try {
      const res = await api.rotateClientSecret(client.id, Number(overlapSeconds));
      onRotated(res.clientSecret);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setIssues(err.issues);
      } else {
        setError("Failed to rotate secret");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`Rotate Secret · ${client.name}`} onClose={onClose}>
      <form onSubmit={handleRotate} className="space-y-4">
        {error && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <p className="text-sm text-slate-600">
          Issues a new secret for <code className="font-mono text-xs">{client.clientId}</code>. Set
          overlap seconds to keep the previous secret valid temporarily (0 revokes immediately).
        </p>
        <div>
          <label htmlFor="overlap-seconds" className="block text-sm font-medium text-slate-700">
            Overlap seconds (0 to 604800)
          </label>
          <input
            id="overlap-seconds"
            type="number"
            min={0}
            max={604800}
            value={overlapSeconds}
            onChange={(e) => setOverlapSeconds(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <FieldIssues issues={issues} field="overlapSeconds" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Rotating..." : "Rotate secret"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ClientsPage() {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ClientWithUris | null>(null);
  const [rotating, setRotating] = useState<ClientSummary | null>(null);
  const [secretView, setSecretView] = useState<{
    title: string;
    clientId: string;
    secret: string;
  } | null>(null);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listClients(50);
      setClients(res.clients);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load clients");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  async function openEdit(client: ClientSummary) {
    setError(null);
    try {
      const res = await api.getClient(client.id);
      setEditing(res.client);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load client details");
    }
  }

  async function toggleStatus(client: ClientSummary) {
    setError(null);
    try {
      if (client.status === "active") {
        await api.disableClient(client.id);
      } else {
        await api.enableClient(client.id);
      }
      await loadClients();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update client status");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Clients</h1>
          <p className="text-sm text-slate-600">Manage registered OAuth 2.0 / OIDC applications.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Register client
        </button>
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
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Client ID</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Scopes</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading clients...
                </td>
              </tr>
            )}
            {!loading && clients.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No clients registered yet.
                </td>
              </tr>
            )}
            {!loading &&
              clients.map((client) => (
                <tr key={client.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{client.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{client.clientId}</td>
                  <td className="px-4 py-3">
                    <StatusBadge value={client.type} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={client.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {client.allowedScopes.join(", ")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openEdit(client)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Edit
                      </button>
                      {client.type === "confidential" && (
                        <button
                          type="button"
                          onClick={() => setRotating(client)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Rotate secret
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void toggleStatus(client)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {client.status === "active" ? "Disable" : "Enable"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {creating && (
        <ClientFormModal
          mode="create"
          onClose={() => setCreating(false)}
          onSaved={(createdSecret) => {
            setCreating(false);
            if (createdSecret) {
              setSecretView({
                title: "Client registered",
                clientId: createdSecret.clientId,
                secret: createdSecret.secret,
              });
            }
            void loadClients();
          }}
        />
      )}

      {editing && (
        <ClientFormModal
          mode="edit"
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void loadClients();
          }}
        />
      )}

      {rotating && (
        <RotateSecretModal
          client={rotating}
          onClose={() => setRotating(null)}
          onRotated={(secret) => {
            const clientId = rotating.clientId;
            setRotating(null);
            setSecretView({
              title: "Client secret rotated",
              clientId,
              secret,
            });
          }}
        />
      )}

      {secretView && (
        <SecretModal
          title={secretView.title}
          clientId={secretView.clientId}
          secret={secretView.secret}
          onClose={() => setSecretView(null)}
        />
      )}
    </div>
  );
}
