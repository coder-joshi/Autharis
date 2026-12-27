import { useState } from "react";
import { Modal } from "./Modal.tsx";

interface SecretModalProps {
  title: string;
  clientId: string;
  secret: string;
  onClose: () => void;
}

export function SecretModal({ title, clientId, secret, onClose }: SecretModalProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Copy this client secret now. It is stored as a hash and cannot be shown again.
        </div>

        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
            Client ID
          </p>
          <code className="block break-all rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800">
            {clientId}
          </code>
        </div>

        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
            Client Secret (shown once)
          </p>
          <code className="block break-all rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900">
            {secret}
          </code>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? "Copied" : "Copy secret"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
