interface StatusBadgeProps {
  value: "active" | "disabled" | "admin" | "user" | "public" | "confidential";
}

const STYLES: Record<StatusBadgeProps["value"], string> = {
  active: "bg-emerald-100 text-emerald-800",
  disabled: "bg-red-100 text-red-800",
  admin: "bg-indigo-100 text-indigo-800",
  user: "bg-slate-100 text-slate-700",
  public: "bg-sky-100 text-sky-800",
  confidential: "bg-amber-100 text-amber-800",
};

export function StatusBadge({ value }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[value]}`}
    >
      {value}
    </span>
  );
}
