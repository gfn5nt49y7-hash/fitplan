<script setup lang="ts">
import { computed, ref } from "vue";
import muscles from "./atlas-data.json";

const plates = [
  { id:"front", title:"正面", file:"Muscles_anterior.png", w:964,h:1632, offset:0, first:"pectoralis-major",
    note:"图左保留胸大肌，图右移开部分浅层肌，展示胸小肌和肋骨。" },
  { id:"back", title:"背面", file:"Muscles_posterior.png", w:978,h:1297, offset:0, first:"trapezius",
    note:"图左保留斜方肌，图右展示更深的肩胛肌群。臀部和小腿也移开了部分浅层肌。" },
  { id:"surface", title:"背面浅层", file:"muscles-front-back.webp", w:436,h:760, offset:436, first:"gluteus-maximus",
    note:"浅层位置对照图。切回背面可观察臀中肌、比目鱼肌等深层结构。" }
];
type Muscle = typeof muscles[number];
const selected = ref<Muscle>(muscles.find(m => m.id === "pectoralis-major")!);
const plate = computed(() => plates.find(p => p.id === selected.value.view)!);
const query = ref("");
const results = computed(() => muscles.filter(m => [m.name,m.group,m.englishName].join(" ").toLowerCase().includes(query.value.trim().toLowerCase())));
const zoom = ref(1);
const labels = ref(true);
const dialog = ref<HTMLDialogElement>();
const search = ref<HTMLDetailsElement>();
const width = computed(() => plate.value.w / plate.value.h * 1000);
const left = computed(() => (1000 - width.value) / 2);
const px = (m:Muscle) => left.value + m.x * 1000 / plate.value.h;
const py = (m:Muscle) => m.y * 1000 / plate.value.h;
const focusBox = computed(() => {
  const size = 1000 / zoom.value;
  const start = (value:number) => Math.max(0, Math.min(1000-size, value-size/2));
  return [start(px(selected.value)),start(py(selected.value)),size,size].join(" ");
});
const positions: Record<string,number> = {
      masseter:85, "anterior-deltoid":175, "pectoralis-major":256, "biceps-brachii":337,
      serratus:418, "external-oblique":499, sartorius:580, quadriceps:661, "tibialis-anterior":760,
      sternocleidomastoid:140,minor:245,"rectus-abdominis":340,"forearm-flexors":425,lateral:515,rectus:610,medial:704,
      trapezius:94,"posterior-deltoid":186,"latissimus-dorsi":277,glutmed:390,
      "erector-spinae":54,rhomboid:135,infra:216,"triceps-brachii":297,extensors:378
    };
const marks = computed(() => {
  const list = muscles.filter(m=>m.view===plate.value.id).sort((a,b)=>a.y-b.y);

  return list.map(m=>{
    const side = m.x > plate.value.w/2 ? 1 : 0;
    return {m, y:positions[m.id] ?? py(m), x:side ? 983 : 17, end:side ? 802 : 198, right:!!side};
  });
});
function choose(m:Muscle) {
  selected.value=m;
  if (search.value) search.value.open=false;
  query.value="";
}
function switchPlate(p:typeof plates[number]) {
  if (p.id!==plate.value.id) choose(muscles.find(m=>m.id===p.first)!);
}
function showZoom() {
  zoom.value=2;
  dialog.value?.showModal();
}
</script>

<template>
  <div class="atlas">
    <div class="tools">
      <div class="segments">
        <button v-for="p in plates" :key="p.id" :aria-pressed="p.id===plate.id" @click="switchPlate(p)">{{ p.title }}</button>
      </div>
      <button class="link" :aria-pressed="labels" @click="labels=!labels">{{labels ? '隐藏标注' : '显示标注'}}</button>
    </div>
    <div class="study">
      <div class="plate">
        <svg viewBox="0 0 1000 1000" :aria-label="plate.title+'肌肉图'">
          <svg :x="left" y="0" :width="width" height="1000" :viewBox="[plate.offset,0,plate.w,plate.h].join(' ')" overflow="hidden">
            <image :href="'/assets/'+plate.file" :width="plate.w+plate.offset" :height="plate.h" preserveAspectRatio="none"/>
          </svg>
          <g v-if="labels">
            <g v-for="mark in marks" :key="mark.m.id" role="button" tabindex="0" :aria-label="mark.m.name"
              :aria-pressed="mark.m.id===selected.id" class="point" @click="choose(mark.m)"
              @keydown.enter.prevent="choose(mark.m)" @keydown.space.prevent="choose(mark.m)">
              <path :d="'M'+px(mark.m)+' '+py(mark.m)+' L'+(mark.right?mark.end-40:mark.end+40)+' '+mark.y+' H'+mark.end"/>
              <circle :cx="px(mark.m)" :cy="py(mark.m)" r="7"/>
              <circle :cx="px(mark.m)" :cy="py(mark.m)" r="23" class="hit"/>
              <rect :x="mark.right?795:0" :y="mark.y-34" width="205" height="68" fill="transparent"/>
              <text :x="mark.x" :y="mark.y+10" :text-anchor="mark.right?'end':'start'">{{ mark.m.name }}</text>
            </g>
          </g>
        </svg>
        <p>{{plate.note}}</p>
      </div>
      <aside>
        <details ref="search" class="index">
          <summary>查找肌肉 · {{muscles.length}} 项</summary>
          <input v-model="query" type="search" placeholder="中文、英文或部位" aria-label="查找肌肉" />
          <div class="matches">
            <button v-for="m in results" :key="m.id" @click="choose(m)">{{m.name}}</button>
            <p v-if="!results.length">未找到匹配的肌肉</p>
          </div>
        </details>
        <div class="detail" aria-live="polite">
          <div class="detail-top">
            <div><small>{{selected.group}}</small><h2>{{selected.name}}</h2><span lang="en">{{selected.englishName}}</span></div>
            <button class="link" @click="showZoom">放大查看</button>
          </div>
          <button class="closeup" aria-label="放大当前肌肉" @click="showZoom">
            <svg :viewBox="[selected.x+plate.offset-plate.h*.22,selected.y-plate.h*.104,plate.h*.44,plate.h*.208].join(' ')" preserveAspectRatio="xMidYMid slice">
              <image :href="'/assets/'+plate.file" :width="plate.w+plate.offset" :height="plate.h" preserveAspectRatio="none"/>
              <circle :cx="selected.x+plate.offset" :cy="selected.y" :r="plate.h*.012" fill="none" stroke="white" stroke-width="3"/>
            </svg>
          </button>
          <h3>位置与辨认</h3><p>{{selected.location}}</p>
          <h3>主要功能</h3><p>{{selected.function}}</p>
          <div class="tags"><span v-for="a in selected.actions" :key="a">{{a}}</span></div>
          <template v-if="selected.exercises.length"><h3>相关动作</h3><p>{{selected.exercises.join('、')}}</p></template>
        </div>
      </aside>
    </div>
    <p class="credit">图版为分层解剖示意，标点用于定位，不表示肌肉的完整边界。图源为《格雷氏解剖学》图版，Mikael Häggström 整理
      <a href="https://commons.wikimedia.org/wiki/File:Muscles_anterior.png" target="_blank" rel="noreferrer">正面</a> ·
      <a href="https://commons.wikimedia.org/wiki/File:Muscles_posterior.png" target="_blank" rel="noreferrer">背面</a>。
      <a href="https://commons.wikimedia.org/wiki/File:Muscles_front_and_back.svg" target="_blank" rel="noreferrer">浅层图</a>由 OpenStax、Tomáš Kebert 和 umimeto.org 提供，裁切并标注，遵循
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>。
    </p>
    <dialog ref="dialog" aria-label="肌肉局部放大">
      <div class="tools"><strong>{{selected.name}}</strong><button class="link" @click="dialog?.close()">完成</button></div>
      <svg :viewBox="focusBox" class="zoom-image">
        <svg :x="left" y="0" :width="width" height="1000" :viewBox="[plate.offset,0,plate.w,plate.h].join(' ')" overflow="hidden">
          <image :href="'/assets/'+plate.file" :width="plate.w+plate.offset" :height="plate.h" preserveAspectRatio="none"/>
        </svg>
        <circle :cx="px(selected)" :cy="py(selected)" :r="14/zoom" fill="none" stroke="#0066cc" :stroke-width="2/zoom"/>
      </svg>
      <div class="segments"><button v-for="n in [1,2,3,4]" :key="n" @click="zoom=n" :aria-pressed="zoom===n">{{n}}×</button></div>
    </dialog>
  </div>
</template>
<style scoped>
.atlas {color:var(--ink);font-size:14px}
button,summary {cursor:pointer;background:none;border:0;color:inherit;font:inherit}
.tools,.detail-top {display:flex;align-items:center;justify-content:space-between;gap:8px}
.tools {margin-bottom:14px}
.segments {display:flex;background:#e6e6eb;border-radius:11px;padding:3px}
.segments button {padding:7px 16px;border-radius:8px;flex:1;white-space:nowrap}
.segments button[aria-pressed=true] {background:white;box-shadow:0 1px 4px #0001;font-weight:600}
.link,summary {color:var(--blue);white-space:nowrap;padding:8px 0}
.study {display:grid;grid-template-columns:minmax(0,1.55fr) minmax(315px,1fr);gap:18px;align-items:start}
.plate,aside {background:white;border-radius:22px;padding:20px;min-width:0}
.plate>svg {display:block;width:100%;max-width:660px;margin:auto}
.point {cursor:pointer;fill:#34343a;font-size:29px;font-weight:500}
.point path {fill:none;stroke:#8e929a;stroke-width:1.6;pointer-events:none}
.point circle:not(.hit) {stroke:white;stroke-width:2}
.point .hit {fill:transparent}
.point:is(:hover,:focus-visible,[aria-pressed=true]) {fill:#0066cc;font-weight:bold}
.point:is(:hover,:focus-visible,[aria-pressed=true]) path {stroke:#0066cc;stroke-width:3}
.plate p,.credit {font-size:12px;color:var(--muted);margin:14px 0 0;line-height:1.65}
.credit {margin-bottom:18px}
.credit a {color:var(--blue)}
.index {border-bottom:1px solid var(--line);padding-bottom:8px}
.index input {padding:10px;border:1px solid var(--line);border-radius:10px;font-size:16px;width:100%}
.matches {display:flex;flex-wrap:wrap;overflow:auto;max-height:180px;gap:6px;padding:10px 0}
.matches button,.tags span {background:#eff5ff;color:#18528c;border-radius:8px;padding:6px 9px;font-size:13px}
.detail-top {margin:16px 0}
.detail-top small {color:var(--blue)}
h2 {font-size:24px;margin:2px 0;line-height:1.3}
.detail-top span {color:var(--muted);font-size:13px}
.closeup {display:block;width:100%;padding:0;overflow:hidden;border-radius:14px;border:1px solid var(--line);cursor:zoom-in}
.closeup svg {display:block;width:100%;aspect-ratio:2.12}
h3 {font-size:15px;margin:16px 0 4px}
.detail p {margin:0;color:#4d4d53;line-height:1.7}
.tags {display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
dialog {width:min(94vw,76dvh,900px);padding:18px;border-radius:20px;border:0;color:var(--ink)}
dialog::backdrop {background:#14171d80;backdrop-filter:blur(5px)}
.zoom-image {display:block;width:100%;margin-bottom:12px}
@media(max-width:820px){
.study {grid-template-columns:100%;gap:12px}
.plate {padding:10px}
.plate>svg {max-width:480px}
.point {font-size:35px}
.segments button {padding:7px 10px}
.tools {font-size:13px}
aside {padding:14px}
}
</style>
