<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { AmbientLight, AnimationMixer, BoxGeometry, CanvasTexture, CircleGeometry, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type Bone, type SkinnedMesh } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { WarmupFocus } from "./warmup";
import type { WarmupMotion } from "./warmup-details";

const props = defineProps<{ motion: WarmupMotion; focus: WarmupFocus; paused: boolean; label: string }>();
const mount = ref<HTMLDivElement>();
const error = ref("");
const loaded = ref(false);
const view = ref<"front" | "side" | "back">("front");
const views = [{ id: "front", label: "正面" }, { id: "side", label: "侧面" }, { id: "back", label: "背面" }] as const;
let renderer: WebGLRenderer | undefined;
let controls: OrbitControls | undefined;
let observer: ResizeObserver | undefined;
let frame = 0;
let scene: Scene;
let camera: PerspectiveCamera;
let rig: Group | undefined;
let mixer: AnimationMixer | undefined;
let loadedClips: import("three").AnimationClip[] = [];
let skinned: SkinnedMesh | undefined;
let wall: Mesh | undefined;
let originalMap: import("three").Texture | null = null;
let coloredMap: CanvasTexture | undefined;
const bones = new Map<string, Bone>();
const bind = new Map<string, { rotation: import("three").Quaternion; position: Vector3 }>();
let elapsed = 0;
let lastFrame = 0;
let lastMotion = "";

const ranges = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const highlightCells: Record<WarmupFocus, number[]> = {
  chest: [...ranges(142, 149), ...ranges(180, 181), ...ranges(202, 209)],
  shoulders: [...ranges(180, 193), 140, 141, 150, 151, 152, 153, 178, 179],
  back: [138, 139, ...ranges(150, 159), 178, 179],
  legs: [...ranges(240, 245), ...ranges(258, 289)]
};

function colorMuscles(focus: WarmupFocus) {
  if (!skinned || !originalMap?.image) return;
  coloredMap?.dispose();
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 8;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(originalMap.image as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  for (const cell of highlightCells[focus]) {
    for (let row = 0; row < 8; row++) {
      const shade = row / 7;
      context.fillStyle = `rgb(${Math.round(55 + shade * 33)} ${Math.round(100 + shade * 41)} ${Math.round(174 + shade * 49)})`;
      context.fillRect(cell * 4, row, 4, 1);
    }
  }
  coloredMap = new CanvasTexture(canvas);
  coloredMap.colorSpace = SRGBColorSpace;
  coloredMap.flipY = false;
  const material = skinned.material as MeshStandardMaterial;
  material.map = coloredMap;
  material.needsUpdate = true;
}

function resetBones() {
  for (const [name, bone] of bones) {
    const rest = bind.get(name);
    if (rest) { bone.quaternion.copy(rest.rotation); bone.position.copy(rest.position); }
  }
}

function setBone(name: string, x = 0, y = 0, z = 0) { bones.get(name)?.rotation.set(x, y, z); }
function moveBone(name: string, x = 0, y = 0, z = 0) {
  const bone = bones.get(name);
  const rest = bind.get(name);
  if (bone && rest) bone.position.copy(rest.position).add(new Vector3(x, y, z));
}

function applyPose(motion: WarmupMotion, time: number) {
  resetBones();
  const beat = Math.sin(time * Math.PI * 2 / 2.4);
  const amount = (1 - Math.cos(time * Math.PI * 2 / 2.4)) / 2;
  const arms = (right: [number, number, number], left: [number, number, number]) => {
    setBone("upper_arm_r", ...right);
    setBone("upper_arm_l", ...left);
  };
  switch (motion) {
    case "circle":
      arms([-.18 + .45 * beat, 0, -.65 - .5 * amount], [-.18 - .45 * beat, 0, .65 + .5 * amount]);
      break;
    case "swing":
      arms([-.25 - 1.15 * amount, 0, -1.2 + .7 * amount], [-.25 - 1.15 * amount, 0, 1.2 - .7 * amount]);
      break;
    case "wallPush":
      arms([-1.35 + .3 * amount, 0, -.16], [-1.35 + .3 * amount, 0, .16]);
      setBone("forearm_r", -.1 - .95 * amount);
      setBone("forearm_l", -.1 - .95 * amount);
      setBone("spine_02", -.16 * amount);
      moveBone("pelvis", 0, 0, .13 * amount);
      break;
    case "press":
      arms([-.15, 0, -1.15 - 1.35 * amount], [-.15, 0, 1.15 + 1.35 * amount]);
      setBone("forearm_r", -.55 * (1 - amount));
      setBone("forearm_l", -.55 * (1 - amount));
      break;
    case "externalRotation":
      arms([-.06, 0, -.15], [-.06, 0, .15]);
      setBone("forearm_r", -1.3, 1.1 * amount, 0);
      setBone("forearm_l", -1.3, -1.1 * amount, 0);
      break;
    case "wallSlide":
      arms([-.15, 0, -1.05 - 1.3 * amount], [-.15, 0, 1.05 + 1.3 * amount]);
      setBone("forearm_r", 0, 0, -.7 * (1 - amount));
      setBone("forearm_l", 0, 0, .7 * (1 - amount));
      break;
    case "torso":
      setBone("spine_02", 0, .26 * beat);
      setBone("spine_04", 0, .14 * beat);
      arms([-.22, 0, -.4], [-.22, 0, .4]);
      break;
    case "scapula":
      setBone("scapula_r", 0, -.2 * amount, -.08 * amount);
      setBone("scapula_l", 0, .2 * amount, .08 * amount);
      break;
    case "row":
      arms([-1.4 + 1.9 * amount, 0, -.12], [-1.4 + 1.9 * amount, 0, .12]);
      setBone("forearm_r", -1.8 * amount);
      setBone("forearm_l", -1.8 * amount);
      break;
    case "ankle":
      setBone("foot_r", .38 * beat, .38 * Math.cos(time * Math.PI * 2 / 2.4));
      setBone("thigh_r", -.15);
      setBone("shin_r", .25);
      break;
    case "hip":
      moveBone("pelvis", .08 * Math.cos(time * Math.PI * 2 / 2.4), 0, .07 * beat);
      setBone("pelvis", 0, .2 * beat);
      break;
    case "squat":
      break;
  }
}

function resize() {
  if (!mount.value || !renderer || !camera) return;
  const width = Math.max(1, mount.value.clientWidth);
  const height = Math.max(1, mount.value.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function setView(next: "front" | "side" | "back") {
  view.value = next;
  const framing = props.motion === "ankle" ? { target: .45, distance: 2.15 }
    : props.motion === "hip" ? { target: .95, distance: 2.4 }
    : props.motion === "wallPush" || props.motion === "squat" ? { target: .83, distance: 3.2 }
    : props.motion === "wallSlide" || props.motion === "press" ? { target: 1.3, distance: 2.4 }
    : { target: 1.23, distance: 2.05 };
  const { target, distance } = framing;
  const points = {
    front: [distance * .52, target + .2, distance * .85],
    side: [distance, target + .2, 0],
    back: [0, target + .2, -distance]
  } as const;
  const point = points[next];
  camera?.position.set(point[0], point[1], point[2]);
  controls?.target.set(0, target, 0);
  controls?.update();
}

function tick(now: number) {
  frame = requestAnimationFrame(tick);
  const dt = Math.min((now - lastFrame) / 1000 || 0, .06);
  lastFrame = now;
  if (!props.paused) elapsed += dt;
  if (rig) {
    if (props.motion !== lastMotion) {
      mixer?.stopAllAction();
      resetBones();
      lastMotion = props.motion;
      elapsed = 0;
      setView(props.motion === "wallPush" || props.motion === "row" ? "side" : props.motion === "scapula" ? "back" : "front");
      const squat = loadedClips.find(clip => clip.name === "squat");
      if (props.motion === "squat" && squat) mixer?.clipAction(squat).reset().play();
    }
    if (props.motion === "squat" && mixer) {
      if (!props.paused) mixer.update(dt);
    } else applyPose(props.motion, elapsed);
    if (wall) {
      wall.visible = props.motion === "wallPush" || props.motion === "wallSlide";
      wall.position.z = props.motion === "wallSlide" ? -.2 : .67;
    }
  }
  controls?.update();
  if (!document.hidden) renderer?.render(scene, camera);
}

onMounted(async () => {
  if (!mount.value) return;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    mount.value.appendChild(renderer.domElement);
    scene = new Scene();
    scene.background = new Color("#f4f7fb");
    camera = new PerspectiveCamera(35, 1, .1, 100);
    camera.position.set(1.8, 1.5, 2.8);
    camera.lookAt(0, .83, 0);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, .83, 0);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minDistance = 1.5;
    controls.maxDistance = 5.5;
    controls.update();
    scene.add(new AmbientLight(0xffffff, 2.0));
    const light = new DirectionalLight(0xffffff, 2.5);
    light.position.set(2, 4, 3);
    scene.add(light);
    const floor = new Mesh(new CircleGeometry(.7, 64), new MeshStandardMaterial({ color: "#e6ebf4", roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -.035;
    scene.add(floor);
    wall = new Mesh(new BoxGeometry(1.3, 1.7, .045), new MeshStandardMaterial({ color: "#b7c9e5", transparent: true, opacity: .48 }));
    wall.position.set(0, .88, .67);
    wall.visible = false;
    scene.add(wall);
    observer = new ResizeObserver(resize);
    observer.observe(mount.value);
    resize();
    frame = requestAnimationFrame(tick);
    const gltf = await new GLTFLoader().loadAsync("/assets/human-muscle-rig.lite.glb");
    if (!renderer) return;
    rig = gltf.scene;
    scene.add(rig);
    rig.traverse(object => {
      if ((object as Bone).isBone) {
        const bone = object as Bone;
        bones.set(bone.name, bone);
        bind.set(bone.name, { rotation: bone.quaternion.clone(), position: bone.position.clone() });
      }
      if ((object as SkinnedMesh).isSkinnedMesh) {
        skinned = object as SkinnedMesh;
        const material = skinned.material as MeshStandardMaterial;
        originalMap = material.map;
        skinned.material = material.clone();
      }
    });
    loadedClips = gltf.animations;
    mixer = new AnimationMixer(rig);
    colorMuscles(props.focus);
    loaded.value = true;
    lastMotion = "";
  } catch (cause) {
    error.value = "3D 模型未能加载，请稍后重试。";
    console.error("FitPlan warm-up 3D", cause);
  }
});

watch(() => props.focus, colorMuscles);
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  observer?.disconnect();
  controls?.dispose();
  mixer?.stopAllAction();
  coloredMap?.dispose();
  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = undefined;
});
</script>

<template>
  <div class="warmup-3d">
    <div ref="mount" class="warmup-3d-canvas" :aria-label="`${label}的可旋转 3D 动作演示`" role="img"></div>
    <p v-if="!loaded && !error" class="warmup-3d-loading" role="status">正在加载 3D 肌肉模型…</p>
    <p v-if="error" role="status">{{ error }}</p>
    <template v-else>
      <div class="warmup-3d-views" aria-label="切换 3D 视角"><button v-for="item in views" :key="item.id" type="button" :aria-pressed="view === item.id" @click="setView(item.id)">{{ item.label }}</button></div>
      <div class="warmup-3d-caption"><span>3D 动作演示 · {{ label }}</span><span>拖动旋转 · 滚轮或双指缩放</span></div>
    </template>
  </div>
</template>
