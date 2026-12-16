import type { PrismaClient } from "@prisma/client";

// Reuse the existing movement prescriptions, keeping a separate plan ID for each split.
const templates = [
  { name: "三分化", slug: "split-3", days: ["推", "拉", "腿"], minutes: 45,
    sources: ["push-pull-legs:1", "push-pull-legs:2", "push-pull-legs:3"] },
  { name: "四分化", slug: "split-4", days: ["胸＋三头", "背＋二头", "腿", "肩＋核心"], minutes: 45,
    sources: ["chest-workout", "back-workout", "leg-workout", "shoulder-workout"] },
  { name: "五分化", slug: "split-5", days: ["胸", "背", "腿", "肩", "手臂"], minutes: 40,
    sources: ["chest-workout", "back-workout", "leg-workout", "shoulder-workout", "arm-workout"] }
];

export async function installSplits(db: PrismaClient) {
  await db.$transaction(async tx => {
    for (const template of templates) {
      if (await tx.plan.findUnique({ where: { slug: template.slug } })) continue;
      const rows = [];
      for (const [i, source] of template.sources.entries()) {
        const [slug, day = "1"] = source.split(":");
        if (!slug) throw new Error("Missing source plan");
        const original = await tx.plan.findUniqueOrThrow({
          where: { slug }, include: { exercises: { where: { dayNumber: Number(day) }, orderBy: { position: "asc" } } }
        });
        // The five-day version gives direct arm work its own day.
        const items = template.slug === "split-5" && i < 2 ? original.exercises.slice(0, -1) : original.exercises;
        if (!items.length) throw new Error("Missing exercises: " + source);
        for (const item of items) {
          rows.push({ dayNumber: i + 1, exerciseId: item.exerciseId, position: item.position,
            targetSets: item.targetSets, targetReps: item.targetReps, targetSeconds: item.targetSeconds });
        }
      }
      await tx.plan.create({data: {
        name: template.name, slug: template.slug, description: template.days.join(" / "),
        difficulty: "intermediate", focus: "split", estimatedMinutes: template.minutes,
        daysPerWeek: template.days.length, isPublished: true, exercises: { create: rows }
      }});
    }
  }, { maxWait: 20_000, timeout: 120_000 });
}
