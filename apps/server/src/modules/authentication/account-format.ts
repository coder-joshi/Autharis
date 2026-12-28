const DAY_MS = 86_400_000;

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function detectBrowser(ua: string): string | null {
  if (/\bEdg(?:A|iOS)?\//i.test(ua)) return "Edge";
  if (/\b(?:OPR|Opera)\//i.test(ua)) return "Opera";
  if (/\bSamsungBrowser\//i.test(ua)) return "Samsung Internet";
  if (/\b(?:CriOS|Chrome)\//i.test(ua)) return "Chrome";
  if (/\b(?:FxiOS|Firefox)\//i.test(ua)) return "Firefox";
  if (/\bSafari\//i.test(ua)) return "Safari";
  return null;
}

function detectOs(ua: string): string | null {
  if (/\biPhone\b/i.test(ua)) return "iPhone";
  if (/\biPad\b/i.test(ua)) return "iPad";
  if (/\bAndroid\b/i.test(ua)) return "Android";
  if (/\bWindows\b/i.test(ua)) return "Windows";
  if (/\bCrOS\b/i.test(ua)) return "Chromebook";
  if (/\b(?:Mac OS X|Macintosh)\b/i.test(ua)) return "Mac";
  if (/\bLinux\b/i.test(ua)) return "Linux";
  return null;
}

export function describeDevice(userAgent: string | null | undefined): string {
  const ua = userAgent?.trim();
  if (!ua) return "Unknown device";
  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? "Unknown device";
}

function utcDayNumber(date: Date): number {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS,
  );
}

export function formatRelativeDate(date: Date, now: Date = new Date()): string {
  const diffDays = utcDayNumber(now) - utcDayNumber(date);
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  return dateFormatter.format(date);
}
