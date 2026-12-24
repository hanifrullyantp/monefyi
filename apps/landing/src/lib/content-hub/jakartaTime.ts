export function getJakartaNowParts(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
} {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const formatted = fmt.format(date); // YYYY-MM-DD HH:mm
  const [dateStr, timeStr] = formatted.split(" ");
  return { dateStr, timeStr };
}

export function getJakartaTodayStr(date: Date = new Date()): string {
  return getJakartaNowParts(date).dateStr;
}
