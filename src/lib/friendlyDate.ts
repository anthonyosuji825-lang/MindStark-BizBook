/** "Today", "Yesterday" or "Mon, 14 Dec" for a YYYY-MM-DD day. `today` is the shop's own today. */
export function friendlyDate(day: string, today: string): string {
  if (day === today) return 'Today';
  const before = new Date(`${today}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  if (day === before.toISOString().slice(0, 10)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-NG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`));
}
