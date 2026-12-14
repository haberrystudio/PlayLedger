// The calendar day in India, as the DATE value the database stores.
export function indiaDay(at: Date): Date {
  return new Date(new Date(at.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10));
}
