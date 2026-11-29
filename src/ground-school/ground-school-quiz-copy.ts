const HOUR = 3_600;
const DAY = 86_400;

/** Correct answers needed to reach the pass mark, matching the server's percentage rounding. */
export function correctAnswersToPass(total: number, passMark: number) {
  if (total <= 0) return 0;
  for (let correct = 0; correct <= total; correct += 1) {
    if (Math.floor(correct / total * 100) >= passMark) return correct;
  }
  return total;
}

/** "24 hours" or "14 days": the length of a retry wait. */
export function waitLength(seconds: number) {
  if (seconds >= 2 * DAY) return `${Math.round(seconds / DAY)} days`;
  const hours = Math.round(seconds / HOUR);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** Time left on a lock: days past 48 hours, then hours and minutes. */
export function remainingLabel(seconds: number) {
  const value = Math.max(0, seconds);
  if (value >= 2 * DAY) return `${Math.ceil(value / DAY)} days`;
  const totalMinutes = Math.ceil(value / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${Math.max(1, minutes)} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** Short form for a button: "23 h" or "13 days". */
export function remainingShortLabel(seconds: number) {
  const value = Math.max(0, seconds);
  if (value >= 2 * DAY) return `${Math.ceil(value / DAY)} days`;
  if (value >= HOUR) return `${Math.ceil(value / HOUR)} h`;
  return `${Math.max(1, Math.ceil(value / 60))} min`;
}
