import type { PlanSummary } from "@fitplan/contracts";

export type WarmupFocus = "chest" | "shoulders" | "back" | "legs";

export interface WarmupStep {
  name: string;
  amount: string;
  cue: string;
}

export interface WarmupRoutine {
  focus: WarmupFocus;
  label: string;
  steps: WarmupStep[];
}

export const warmupRoutines: WarmupRoutine[] = [
  { focus: "chest", label: "练胸", steps: [
    { name: "肩部绕环", amount: "每方向 8 次", cue: "小幅度开始，逐渐扩大活动范围，不要耸肩。" },
    { name: "手臂前后摆", amount: "8–10 次", cue: "自然打开胸前，再轻松合拢；不要用力甩动。" },
    { name: "墙面俯卧撑", amount: "6–10 次", cue: "双手扶墙，身体保持一条直线，缓慢完成。" },
    { name: "首个推举动作的轻负重组", amount: "1–2 组，每组 5–8 次", cue: "用明显轻于正式组的重量熟悉动作轨迹；可在训练记录中标为热身组。" }
  ] },
  { focus: "shoulders", label: "练肩", steps: [
    { name: "手臂绕环", amount: "每方向 8 次", cue: "从小圈开始，只做到舒适的活动范围。" },
    { name: "弹力带肩外旋", amount: "每侧 8–10 次", cue: "肘贴近身体，用很轻的阻力缓慢向外旋转前臂。" },
    { name: "墙面滑手", amount: "6–8 次", cue: "背部靠墙，手臂沿墙面缓慢上滑，不要耸肩或拱腰。" },
    { name: "首个肩部动作的轻负重组", amount: "1–2 组，每组 5–8 次", cue: "先用轻重量确认动作稳定，再进入正式组。" }
  ] },
  { focus: "back", label: "练背", steps: [
    { name: "站姿躯干旋转", amount: "每侧 6–8 次", cue: "双脚站稳，轻缓转动上半身，不要突然扭转。" },
    { name: "肩胛后缩", amount: "8–10 次", cue: "将肩胛骨轻轻向后收，再放松；不要抬肩。" },
    { name: "空手划船轨迹", amount: "8–10 次", cue: "手臂向前伸，再把肘部向后带，模拟今天的划船动作。" },
    { name: "首个拉类动作的轻负重组", amount: "1–2 组，每组 5–8 次", cue: "用轻重量练习划船或下拉路径，再进入正式组。" }
  ] },
  { focus: "legs", label: "练腿", steps: [
    { name: "踝关节绕环", amount: "每脚每方向 8 次", cue: "扶稳站立或坐姿完成，缓慢活动脚踝。" },
    { name: "髋关节绕环", amount: "每方向 8 次", cue: "双手扶髋，小范围开始，保持身体平衡。" },
    { name: "徒手深蹲", amount: "8–10 次", cue: "按自己舒适的深度下蹲，膝盖与脚尖方向一致。" },
    { name: "首个下肢动作的轻负重组", amount: "1–2 组，每组 5–8 次", cue: "用轻重量排练今天的深蹲或髋铰链动作，再进入正式组。" }
  ] }
];

export function warmupFocusForPlan(plan: Pick<PlanSummary, "slug" | "focus">, day: number): WarmupFocus | null {
  if (plan.slug === "split-3") return (["chest", "back", "legs"] as const)[day - 1] ?? null;
  if (plan.slug === "split-4") return (["chest", "back", "legs", "shoulders"] as const)[day - 1] ?? null;
  if (plan.slug === "split-5") return (["chest", "back", "legs", "shoulders"] as const)[day - 1] ?? null;
  if (plan.slug === "upper-lower") return day === 2 || day === 4 ? "legs" : null;
  if (["chest", "shoulders", "back", "legs"].includes(plan.focus)) return plan.focus as WarmupFocus;
  return null;
}

export function warmupFocusForMuscleGroup(group: string | undefined): WarmupFocus | null {
  if (!group) return null;
  if (group.includes("胸")) return "chest";
  if (group.includes("肩")) return "shoulders";
  if (group.includes("背")) return "back";
  if (group.includes("腿") || group.includes("臀")) return "legs";
  return null;
}
