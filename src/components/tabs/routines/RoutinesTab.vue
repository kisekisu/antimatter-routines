<script>
//kisekisu
import { awardRoutineHours } from "@/core/routine-time";

const STORAGE_KEY = "antimatter_routines_v2";
const LOG_STORAGE_KEY = "antimatter_routine_logs_v2";

function formatDateString(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const day = String(dateObj.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getTodayDateString() {
  return formatDateString(new Date());
}

const DEFAULT_ROUTINES = [
  { id: "thanks", name: "Thanks for using my fork, here's some antimatter!", minutes: 1440 },
];

function normalizeRoutines(rawRoutines) {
  if (!Array.isArray(rawRoutines)) return DEFAULT_ROUTINES;
  return rawRoutines.map(r => {
    if (typeof r.minutes === "number" && Number.isFinite(r.minutes)) {
      return r;
    }
    const legacyHours = Number(r.hours) || 0;
    return {
      id: r.id,
      name: r.name,
      minutes: Math.max(1, Math.round(legacyHours * 60)),
    };
  });
}

function normalizeLogs(rawLogs) {
  if (!rawLogs || typeof rawLogs !== "object") return {};
  const normalized = {};
  for (const [dateStr, dateMap] of Object.entries(rawLogs)) {
    if (!dateMap || typeof dateMap !== "object") continue;
    normalized[dateStr] = {};
    for (const [routineId, value] of Object.entries(dateMap)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        normalized[dateStr][routineId] = value > 1e9 ? 1 : Math.max(0, Math.floor(value));
      } else if (value) {
        normalized[dateStr][routineId] = 1;
      }
    }
  }
  return normalized;
}

export default {
  name: "RoutinesTab",
  data() {
    return {
      routines: [],
      logs: {}, // { [dateStr]: { [routineId]: count } }
      selectedDate: getTodayDateString(),
      todayDate: getTodayDateString(),
      expandedRoutineId: null,
      newName: "",
      newMinutes: 30,
      statusMessage: "",
      dayTimer: null,
    };
  },
  computed: {
    loggedForSelectedDate() {
      return this.logs[this.selectedDate] || {};
    },
    recentDates() {
      return Object.keys(this.logs)
        .filter(dateStr => this.totalCountForDate(dateStr) > 0)
        .sort((a, b) => b.localeCompare(a));
    },
  },
  created() {
    const savedRoutines = localStorage.getItem(STORAGE_KEY);
    const savedLogs = localStorage.getItem(LOG_STORAGE_KEY);

    this.routines = savedRoutines ? normalizeRoutines(JSON.parse(savedRoutines)) : DEFAULT_ROUTINES;
    this.logs = savedLogs ? normalizeLogs(JSON.parse(savedLogs)) : {};

    this.dayTimer = setInterval(() => {
      this.todayDate = getTodayDateString();
    }, 30000);
  },
  beforeDestroy() {
    clearInterval(this.dayTimer);
  },
  methods: {
    saveRoutines() {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.routines));
    },
    saveLogs() {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(this.logs));
    },
    addRoutine() {
      const trimmed = this.newName.trim();
      const minutes = Number(this.newMinutes);

      if (!trimmed || Number.isNaN(minutes) || minutes <= 0) {
        this.statusMessage = "Enter a routine name and a positive number of minutes.";
        return;
      }

      const id = `${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;
      this.routines.push({
        id,
        name: trimmed,
        minutes,
      });
      this.saveRoutines();

      this.newName = "";
      this.newMinutes = 30;
      this.statusMessage = `Added "${trimmed}".`;
    },
    removeRoutine(routineId) {
      this.routines = this.routines.filter(r => r.id !== routineId);
      if (this.expandedRoutineId === routineId) {
        this.expandedRoutineId = null;
      }
      this.saveRoutines();
    },
    toggleHeatmap(routineId) {
      this.expandedRoutineId = this.expandedRoutineId === routineId ? null : routineId;
    },
    getCountOnDate(routineId, dateStr) {
      const dateMap = this.logs[dateStr];
      if (!dateMap) return 0;
      return Number(dateMap[routineId]) || 0;
    },
    getCountOnSelectedDate(routineId) {
      return Number(this.loggedForSelectedDate[routineId]) || 0;
    },
    canClaim() {
      return Boolean(this.selectedDate && this.selectedDate <= this.todayDate);
    },
    claimForDate(routine) {
      if (!this.canClaim()) return;

      if (!this.logs[this.selectedDate]) {
        this.$set(this.logs, this.selectedDate, {});
      }
      const nextCount = this.getCountOnSelectedDate(routine.id) + 1;
      this.$set(this.logs[this.selectedDate], routine.id, nextCount);
      this.saveLogs();

      this.statusMessage =
        `Logged "${routine.name}" for ${this.selectedDate} ` +
        `(${nextCount}x today, +${routine.minutes}m).`;
      awardRoutineHours(routine.minutes / 60);
    },
    totalCountForDate(dateStr) {
      const dateMap = this.logs[dateStr] || {};
      return Object.values(dateMap).reduce((sum, count) => sum + (Number(count) || 0), 0);
    },
    totalMinutesForDate(dateStr) {
      const dateMap = this.logs[dateStr] || {};
      return Object.entries(dateMap).reduce((sum, [routineId, count]) => {
        const match = this.routines.find(r => r.id === routineId);
        const numericCount = Number(count) || 0;
        return sum + (match ? (Number(match.minutes) || 0) * numericCount : 0);
      }, 0);
    },
    totalLogsForRoutine(routineId) {
      return Object.values(this.logs).reduce((sum, dateMap) => {
        if (!dateMap) return sum;
        return sum + (Number(dateMap[routineId]) || 0);
      }, 0);
    },
    heatmapLevel(count) {
      if (count <= 0) return 0;
      if (count === 1) return 1;
      if (count === 2) return 2;
      if (count <= 4) return 3;
      return 4;
    },
    getHeatmapWeeks(routineId, numWeeks = 16) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const start = new Date(today);
      start.setDate(today.getDate() - today.getDay() - (numWeeks - 1) * 7);

      const weeks = [];
      const cursor = new Date(start);

      for (let w = 0; w < numWeeks; w++) {
        const days = [];
        for (let d = 0; d < 7; d++) {
          const dateStr = formatDateString(cursor);
          const count = this.getCountOnDate(routineId, dateStr);
          const isFuture = dateStr > this.todayDate;
          days.push({
            dateStr,
            count,
            level: this.heatmapLevel(count),
            isToday: dateStr === this.todayDate,
            isSelected: dateStr === this.selectedDate,
            isFuture,
          });
          cursor.setDate(cursor.getDate() + 1);
        }
        weeks.push(days);
      }

      return weeks;
    },
  },
};
</script>

<template>
  <div class="l-routines-tab">
    <h2>Daily Routines</h2>
    <p>Create routines, click one to view its activity heatmap, and log any past or current date.</p>

    <div class="c-routine-toolbar">
      <label class="c-date-picker">
        <span>Log Date:</span>
        <input
          v-model="selectedDate"
          type="date"
          :max="todayDate"
        >
      </label>
      <span class="c-date-summary">
        Logged on {{ selectedDate }}: <strong>+{{ totalMinutesForDate(selectedDate) }}m</strong>
      </span>
    </div>

    <form class="c-routine-form" @submit.prevent="addRoutine">
      <input
        v-model="newName"
        type="text"
        placeholder="Routine name (e.g., Reading)"
        class="c-routine-input"
      >
      <input
        v-model.number="newMinutes"
        type="number"
        step="5"
        min="1"
        placeholder="Minutes"
        class="c-routine-input c-routine-input--sm"
      >
      <button type="submit" class="o-primary-btn">
        Add Routine
      </button>
    </form>

    <p v-if="statusMessage" class="c-status-msg">
      {{ statusMessage }}
    </p>

    <div
      v-for="routine in routines"
      :key="routine.id"
      class="c-routine-card"
    >
      <div class="c-routine-row">
        <div
          class="c-routine-info c-routine-clickable"
          @click="toggleHeatmap(routine.id)"
        >
          <strong>
            {{ expandedRoutineId === routine.id ? "▾" : "▸" }} {{ routine.name }}
          </strong>
          <span>
            Reward: +{{ routine.minutes }}m · Click to {{ expandedRoutineId === routine.id ? "hide" : "view" }} heatmap
          </span>
        </div>

        <div class="c-routine-actions">
          <button
            class="o-primary-btn"
            :class="{ 'o-primary-btn--disabled': !canClaim() }"
            :disabled="!canClaim()"
            @click="claimForDate(routine)"
          >
            <span v-if="getCountOnSelectedDate(routine.id) > 0">
              Log {{ selectedDate }} ({{ getCountOnSelectedDate(routine.id) }}x · +{{ routine.minutes }}m)
            </span>
            <span v-else>
              Log {{ selectedDate }} (+{{ routine.minutes }}m)
            </span>
          </button>

          <button
            type="button"
            class="o-primary-btn c-delete-btn"
            @click="removeRoutine(routine.id)"
          >
            Remove
          </button>
        </div>
      </div>

      <div
        v-if="expandedRoutineId === routine.id"
        class="c-heatmap-panel"
      >
        <div class="c-heatmap-header">
          <span>
            <strong>{{ totalLogsForRoutine(routine.id) }}</strong> total log(s)
            ({{ totalLogsForRoutine(routine.id) * routine.minutes }}m total)
          </span>
          <span class="c-heatmap-hint">Last 16 weeks · hover for count · click to pick date</span>
        </div>

        <div class="c-heatmap-grid">
          <div
            v-for="(week, wIdx) in getHeatmapWeeks(routine.id)"
            :key="wIdx"
            class="c-heatmap-col"
          >
            <button
              v-for="day in week"
              :key="day.dateStr"
              type="button"
              class="c-heatmap-cell"
              :class="[
                `level-${day.level}`,
                {
                  'is-today': day.isToday,
                  'is-selected': day.isSelected,
                  'is-future': day.isFuture,
                },
              ]"
              :disabled="day.isFuture"
              :title="`${day.dateStr}: ${day.isFuture ? 'Future' : `${day.count} logged`}`"
              @click="selectedDate = day.dateStr"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-if="recentDates.length" class="c-history-box">
      <h3>Logged Dates</h3>
      <div class="c-history-list">
        <button
          v-for="dateStr in recentDates"
          :key="dateStr"
          type="button"
          class="c-history-chip"
          :class="{ 'is-selected': dateStr === selectedDate }"
          @click="selectedDate = dateStr"
        >
          {{ dateStr }} ({{ totalCountForDate(dateStr) }}x · +{{ totalMinutesForDate(dateStr) }}m)
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.l-routines-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  padding: 1rem;
}

.c-routine-toolbar,
.c-routine-form {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.6rem;
  width: min(680px, 95%);
}

.c-date-picker {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.c-routine-input {
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--color-text);
  border-radius: 4px;
  background: var(--color-base);
  color: var(--color-text);
}

.c-routine-input--sm {
  width: 110px;
}

.c-status-msg {
  margin: 0;
  font-size: 0.9rem;
  opacity: 0.9;
}

.c-routine-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: min(680px, 95%);
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-text);
  border-radius: 6px;
}

.c-routine-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
}

.c-routine-info,
.c-routine-actions {
  display: flex;
  gap: 0.5rem;
}

.c-routine-info {
  flex-direction: column;
  text-align: left;
  gap: 0.2rem;
}

.c-routine-clickable {
  cursor: pointer;
  flex: 1;
  user-select: none;
}

.c-delete-btn {
  opacity: 0.85;
}

.c-heatmap-panel {
  border-top: 1px dashed var(--color-text);
  padding-top: 0.65rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.c-heatmap-header {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.4rem;
  font-size: 0.85rem;
}

.c-heatmap-hint {
  opacity: 0.75;
}

.c-heatmap-grid {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding: 2px;
}

.c-heatmap-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.c-heatmap-cell {
  width: 14px;
  height: 14px;
  padding: 0;
  border-radius: 3px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  background: rgba(128, 128, 128, 0.15);
  cursor: pointer;
}

.c-heatmap-cell.level-1 {
  background: #0e4429;
  border-color: #0e4429;
}

.c-heatmap-cell.level-2 {
  background: #006d32;
  border-color: #006d32;
}

.c-heatmap-cell.level-3 {
  background: #26a641;
  border-color: #26a641;
}

.c-heatmap-cell.level-4 {
  background: #39d353;
  border-color: #39d353;
}

.c-heatmap-cell.is-selected {
  outline: 2px solid var(--color-text);
  outline-offset: 1px;
}

.c-heatmap-cell.is-today:not(.is-selected) {
  outline: 1px dashed var(--color-text);
}

.c-heatmap-cell.is-future {
  opacity: 0.25;
  cursor: default;
}

.c-history-box {
  width: min(680px, 95%);
  text-align: left;
  margin-top: 0.5rem;
}

.c-history-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.c-history-chip {
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--color-text);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
}

.c-history-chip.is-selected {
  font-weight: bold;
  outline: 2px solid currentColor;
}
</style>
