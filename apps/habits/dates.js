// Days are the person's local calendar days.

export const dayKey = (date) =>
  `d-${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function lastDays(count, today = new Date()) {
  return Array.from({ length: count }, (_, i) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - i)));
}

/** Days in a row that met the goal. Today only counts once it is met. */
export function streak(habit, today = new Date()) {
  const met = (offset) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    return (habit[dayKey(day)] ?? 0) >= (habit.goal || 1);
  };
  let n = met(0) ? 1 : 0;
  for (let offset = 1; met(offset); offset++) n++;
  return n;
}
