import { useEffect, useState } from "react";
import { AuditPage } from "../features/audit/AuditPage.tsx";
import { ClientsPage } from "../features/clients/ClientsPage.tsx";
import { SettingsPage } from "../features/settings/SettingsPage.tsx";
import { UsersPage } from "../features/users/UsersPage.tsx";
import { ApiError, api, redirectToLogin } from "../lib/api.ts";
import type { SafeUser } from "../lib/types.ts";

type RouteKey = "clients" | "users" | "audit" | "settings";

const NAV_ITEMS: { key: RouteKey; label: string; path: string }[] = [
  { key: "clients", label: "Clients", path: "/admin/clients" },
  { key: "users", label: "Users", path: "/admin/users" },
  { key: "audit", label: "Audit", path: "/admin/audit" },
  { key: "settings", label: "Settings", path: "/admin/settings" },
];

function routeFromPath(pathname: string): RouteKey {
  if (pathname.startsWith("/admin/users")) return "users";
  if (pathname.startsWith("/admin/audit")) return "audit";
  if (pathname.startsWith("/admin/settings")) return "settings";
  return "clients";
}

type AuthState =
  | { status: "loading" }
  | { status: "denied" }
  | { status: "error"; message: string }
  | { status: "ready"; user: SafeUser };

export function App() {
  const [auth, setAuth] = useState<AuthState>({ status: "loading" });
  const [route, setRoute] = useState<RouteKey>(() => routeFromPath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    let ignore = false;
    async function checkAuth() {
      try {
        const res = await api.me();
        if (!ignore) setAuth({ status: "ready", user: res.user });
      } catch (err) {
        if (ignore) return;
        if (err instanceof ApiError) {
          if (err.status === 401) {
            redirectToLogin();
            return;
          }
          if (err.status === 403) {
            setAuth({ status: "denied" });
            return;
          }
          setAuth({ status: "error", message: err.message });
          return;
        }
        setAuth({ status: "error", message: "Unable to verify session" });
      }
    }
    void checkAuth();
    return () => {
      ignore = true;
    };
  }, []);

  function navigate(key: RouteKey, path: string) {
    window.history.pushState(null, "", path);
    setRoute(key);
  }

  if (auth.status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <p className="text-sm text-slate-600">Checking session...</p>
      </div>
    );
  }

  if (auth.status === "denied") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">Access denied</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account does not have administrator privileges for this dashboard.
          </p>
          <a
            href="/account"
            className="mt-6 inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Go to account
          </a>
        </div>
      </div>
    );
  }

  if (auth.status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-lg border border-red-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">Something went wrong</h1>
          <p className="mt-2 text-sm text-red-700">{auth.message}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="flex flex-col border-b border-slate-200 bg-white md:min-h-screen md:w-60 md:border-b-0 md:border-r">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="text-lg font-semibold tracking-tight text-slate-900">Autharis</div>
          <div className="text-xs text-slate-500">Admin Dashboard</div>
        </div>
        <nav className="flex flex-1 gap-1 overflow-x-auto p-3 md:flex-col">
          {NAV_ITEMS.map((item) => {
            const active = route === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key, item.path)}
                className={`rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-600">
          <div className="truncate font-medium text-slate-900">{auth.user.email}</div>
          <a href="/account" className="mt-1 inline-block text-slate-500 hover:text-slate-900">
            Account settings
          </a>
        </div>
      </aside>

      <main className="flex-1 p-6 md:p-8">
        <div className="mx-auto max-w-6xl">
          {route === "clients" && <ClientsPage />}
          {route === "users" && <UsersPage />}
          {route === "audit" && <AuditPage />}
          {route === "settings" && <SettingsPage />}
        </div>
      </main>
    </div>
  );
}
