import type { WarmupFocus } from "./warmup";

export type WarmupMotion = "circle" | "swing" | "wallPush" | "press" | "externalRotation" | "wallSlide" | "torso" | "scapula" | "row" | "ankle" | "hip" | "squat";

export interface WarmupStepDetail {
  target: string;
  setup: string;
  action: string;
  check: string;
  motion: WarmupMotion;
}

export interface WarmupRoutineDetail {
  muscles: { name: string; role: string }[];
  steps: WarmupStepDetail[];
}

export const warmupDetails: Record<WarmupFocus, WarmupRoutineDetail> = {
  chest: {
    muscles: [
      { name: "胸大肌", role: "主导推举和手臂向身体前方靠拢" },
      { name: "前三角肌、肱三头肌", role: "协助推举与伸肘" },
      { name: "肩袖、肩胛稳定肌", role: "帮助肩关节和肩胛骨保持可控" }
    ],
    steps: [
      { target: "肩关节与肩胛周围", setup: "站直，双臂自然下垂。", action: "双肩缓慢向前、向上、向后画小圈，再反向。", check: "先小后大，不要耸肩或追求速度。", motion: "circle" },
      { target: "胸大肌与前三角肌", setup: "双臂抬到舒适高度，肘微屈。", action: "向两侧打开，再轻轻合拢到胸前。", check: "保持动作轻缓，不要甩到疼痛位置。", motion: "swing" },
      { target: "胸大肌、肱三头肌与肩胛控制", setup: "面向墙站立，双手略宽于肩扶墙，双脚后退半步。", action: "屈肘让胸口靠近墙面，再缓慢推回。", check: "身体保持一条线，肘部自然向斜后方移动。", motion: "wallPush" },
      { target: "今天要用的推举动作模式", setup: "选择明显轻于正式组的重量。", action: "按今天第一个卧推或器械推胸动作完成完整轨迹。", check: "逐渐加到正式组重量；热身组可在记录中标记。", motion: "press" }
    ]
  },
  shoulders: {
    muscles: [
      { name: "三角肌", role: "参与抬臂和肩推，是训练的主要发力肌" },
      { name: "肩袖肌群", role: "控制肱骨在肩关节中的位置" },
      { name: "前锯肌、斜方肌", role: "帮助肩胛骨上转，为抬臂提供稳定基础" }
    ],
    steps: [
      { target: "三角肌与肩关节活动", setup: "站直，双臂向两侧伸出，肘部放松。", action: "从小圈开始缓慢画圈，逐渐扩大到舒适范围，再反向。", check: "肩膀远离耳朵，不要快速甩臂。", motion: "circle" },
      { target: "肩袖，尤其是外旋肌", setup: "弹力带固定在肘部高度；肘贴近身体，屈肘约 90°。", action: "上臂不动，缓慢把前臂向身体外侧转开，再控制返回。", check: "用很轻的阻力；没有弹力带可先空手练习轨迹。", motion: "externalRotation" },
      { target: "前锯肌、斜方肌与肩胛上转", setup: "背靠墙，手臂弯曲，手背朝向墙面。", action: "在舒适范围内将手臂沿墙缓慢向上滑，再降回。", check: "不必强求手臂全程贴墙；避免耸肩或拱腰。", motion: "wallSlide" },
      { target: "肩推或今天首个肩部动作模式", setup: "选择非常轻的哑铃或器械重量。", action: "按正式训练的动作轨迹缓慢完成一组。", check: "确认抬臂顺畅、躯干稳定，再逐渐加重。", motion: "press" }
    ]
  },
  back: {
    muscles: [
      { name: "背阔肌", role: "参与下拉和把手臂带向身体" },
      { name: "菱形肌、斜方肌", role: "控制肩胛骨，在划船时协助后收" },
      { name: "竖脊肌与躯干稳定肌", role: "在俯身拉类动作中维持姿势" }
    ],
    steps: [
      { target: "胸椎与躯干活动", setup: "双脚与髋同宽，双臂在胸前交叉。", action: "骨盆尽量稳定，上半身轻缓转向一侧，再回正换边。", check: "不要靠惯性猛扭腰部。", motion: "torso" },
      { target: "菱形肌与斜方肌中部", setup: "站直，双臂自然放在身侧。", action: "轻轻把两侧肩胛骨向脊柱靠近，再放松。", check: "不要耸肩或用腰向后仰。", motion: "scapula" },
      { target: "背阔肌与肩胛后收", setup: "手臂向前伸，掌心相对。", action: "把肘部沿身体两侧向后带，再慢慢伸回。", check: "先让肩胛骨轻微移动，避免只用手臂拉。", motion: "row" },
      { target: "今天要用的划船或下拉模式", setup: "把器械或哑铃调到明显轻于正式组的重量。", action: "按今天第一个拉类动作完成完整、可控的轨迹。", check: "保持躯干稳定，再逐渐增加重量。", motion: "row" }
    ]
  },
  legs: {
    muscles: [
      { name: "股四头肌、臀肌", role: "主导下蹲与站起" },
      { name: "腘绳肌", role: "参与髋伸和髋铰链动作" },
      { name: "小腿肌群与踝关节", role: "配合下肢活动和站姿稳定" }
    ],
    steps: [
      { target: "踝关节与小腿周围", setup: "扶稳站立或坐下，抬起一只脚。", action: "脚尖缓慢画圈，换方向后再换脚。", check: "动作来自脚踝，不要甩整条腿。", motion: "ankle" },
      { target: "臀肌与髋关节活动", setup: "站稳，双手扶髋，双脚与髋同宽。", action: "让髋部缓慢画小圈，逐渐扩大到舒适范围。", check: "上身尽量稳定，注意平衡。", motion: "hip" },
      { target: "股四头肌、臀肌与下蹲轨迹", setup: "双脚约与肩同宽，脚尖自然向外。", action: "屈髋屈膝慢慢下蹲到舒适深度，再踩稳地面站起。", check: "膝盖朝脚尖方向移动，不必强求蹲得很深。", motion: "squat" },
      { target: "今天要用的深蹲或髋铰链模式", setup: "选择明显轻于正式组的重量。", action: "用今天第一个下肢动作排练完整动作轨迹。", check: "如果首个动作是硬拉，优先排练髋铰链而非深蹲。", motion: "squat" }
    ]
  }
};
