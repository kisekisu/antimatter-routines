//kisekisu
import { simulateTime } from "@/game";

export function awardRoutineHours(hours) {
  const seconds = Math.max(0, hours) * 3600;
  if (seconds === 0) return;
  window.isPayout = true;
  simulateTime(seconds, true, true);
}
//kisekisu