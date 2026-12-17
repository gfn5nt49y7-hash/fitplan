import type { ExerciseSummary, WorkoutSession, WorkoutSessionExercise } from "@fitplan/contracts";
import { exerciseKey } from "./exercise-progress";
import { buildWeeklyReviews } from "./weekly-review";

export interface AnalysisWeek {
  start: Date;
  volumeKgReps: number;
  workingSets: number;
}

export interface ProgressionInsight {
  exerciseName: string;
  message: string;
}

function workingSets(exercise: WorkoutSessionExercise) {
  return exercise.sets.filter((set) => !set.isWarmup);
}

function bestWeight(exercise: WorkoutSessionExercise) {
  return Math.max(0, ...workingSets(exercise).map((set) => set.weightKg ?? 0));
}

function bestReps(exercise: WorkoutSessionExercise) {
  return Math.max(0, ...workingSets(exercise).map((set) => set.reps ?? 0));
}

function meetsTarget(exercise: WorkoutSessionExercise) {
  const sets = workingSets(exercise);
  return !!exercise.targetReps && sets.length > 0
    && sets.every((set) => (set.reps ?? 0) >= exercise.targetReps!);
}

export function buildTrainingAnalysis(
  workouts: WorkoutSession[], exercises: ExerciseSummary[], today = new Date()
) {
  const weeks: AnalysisWeek[] = buildWeeklyReviews(workouts, today)
    .map((week) => ({ start: week.start, volumeKgReps: 0, workingSets: 0 }));
  const exerciseGroups = new Map(exercises.map((exercise) => [exercise.id, exercise.muscleGroup]));
  const muscleSets = new Map<string, number>();
  const history = new Map<string, Array<{ date: string; exercise: WorkoutSessionExercise }>>();
  const oldest = weeks.at(-1)?.start;
  for (const workout of workouts) {
    const date = new Date(workout.performedAt);
    if (!Number.isFinite(date.getTime()) || date > today) continue;
    const week = weeks.find((item, index) => date >= item.start
      && (index === 0 || date < weeks[index - 1]!.start));
    for (const exercise of workout.exercises) {
      const key = exerciseKey(exercise);
      const entries = history.get(key) ?? [];
      entries.push({ date: workout.performedAt, exercise });
      history.set(key, entries);
      if (!week || (oldest && date < oldest)) continue;
      const sets = workingSets(exercise);
      week.workingSets += sets.length;
      week.volumeKgReps += sets.reduce((sum, set) => sum +
        (set.setType === "weight_reps" && (set.weightKg ?? 0) > 0
          ? set.weightKg! * (set.reps ?? 0) : 0), 0);
      const group = exerciseGroups.get(exercise.exerciseId ?? "") ?? "其他动作";
      muscleSets.set(group, (muscleSets.get(group) ?? 0) + sets.length);
    }
  }
  const insights: ProgressionInsight[] = [];
  for (const entries of history.values()) {
    entries.sort((a, b) => b.date.localeCompare(a.date));
    if (entries.length < 2) continue;
    const latest = entries[0]!.exercise;
    const previous = entries[1]!.exercise;
    const latestWeight = bestWeight(latest);
    const previousWeight = bestWeight(previous);
    let message = "";
    if (latest.targetReps && !meetsTarget(latest)) {
      message = `上次有正式组未达到 ${latest.targetReps} 次；下次可先稳定完成当前目标。`;
    } else if (latest.targetReps && meetsTarget(latest) && meetsTarget(previous)
      && latestWeight > 0 && latestWeight <= previousWeight) {
      message = "连续两次达到计划次数。下次可自行考虑小幅增加重量，具体数值由你决定。";
    } else if (latestWeight > previousWeight && previousWeight > 0) {
      message = `最高工作重量由 ${previousWeight} kg 提升到 ${latestWeight} kg；继续按自己的节奏记录。`;
    } else if (bestReps(latest) > bestReps(previous) && latestWeight === previousWeight) {
      message = `最高正式组次数由 ${bestReps(previous)} 次提升到 ${bestReps(latest)} 次；可以继续观察是否稳定。`;
    }
    if (message) insights.push({ exerciseName: latest.exerciseName, message });
  }
  return {
    weeks,
    totalVolumeKgReps: Math.round(weeks.reduce((sum, week) => sum + week.volumeKgReps, 0) * 100) / 100,
    muscleGroups: [...muscleSets].map(([name, sets]) => ({ name, sets }))
      .sort((a, b) => b.sets - a.sets).slice(0, 6),
    insights: insights.slice(0, 3)
  };
}
