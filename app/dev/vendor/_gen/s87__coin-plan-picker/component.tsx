// @ts-nocheck
"use client";

import * as React from "react";
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { Check, CheckCircle } from "@phosphor-icons/react";

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/* ------------------------------------------ types ------------------------------------------ */

export interface CoinMetal {
  /** Polished outer ring */
  rim: string;
  /** Satin inner face */
  face: string;
  /** Raised emblem */
  emblem: string;
  /** Neon glow behind the coin */
  glow: string;
}

export type CoinMetalName = "bronze" | "silver" | "gold";
export type CoinBilling = "monthly" | "yearly";

export interface CoinPlanFeature {
  label: string;
  /** Any icon node; defaults to a filled check */
  icon?: React.ReactNode;
}

export interface CoinPlan {
  id: string;
  name: string;
  /** Monthly price */
  price: number;
  /** Price per month when billed yearly; defaults to the monthly price minus `yearlyDiscount` */
  yearlyPrice?: number;
  description?: string;
  features?: Array<string | CoinPlanFeature>;
  /** Small label next to the name, e.g. "Most popular" */
  badge?: string;
  /** Button text; defaults to "Get {name}" */
  cta?: string;
  /** A preset name or your own four colors */
  metal?: CoinMetalName | CoinMetal;
  /** SVG path data for this coin's emblem (overrides the shared `emblem`) */
  emblem?: string;
}

export interface CoinPlanPickerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onSelect" | "defaultValue"> {
  plans?: CoinPlan[];
  /** Controlled selected plan id */
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  /** Fires when the main button is pressed */
  onSelect?: (plan: CoinPlan, billing: CoinBilling) => void;
  /** SVG path data (any size) that is extruded into the 3D emblem on every coin */
  emblem?: string;
  eyebrow?: string;
  footnote?: string;
  currency?: string;
  /** Show the monthly / yearly switch */
  showBilling?: boolean;
  /** 0–1, used for the yearly price and the "-20%" label */
  yearlyDiscount?: number;
  fontFamily?: string;
}

/* ----------------------------------------- defaults ---------------------------------------- */

export const COIN_METALS: Record<CoinMetalName, CoinMetal> = {
  bronze: { rim: "#d9946c", face: "#70402b", emblem: "#f8d9c5", glow: "#ff8a4c" },
  silver: { rim: "#f0f3f7", face: "#868d98", emblem: "#ffffff", glow: "#9dbdff" },
  gold: { rim: "#f4d27a", face: "#8f6a1e", emblem: "#fff4cf", glow: "#ffc940" },
};

// A four-point sparkle; swap it for your own logo path.
const DEFAULT_EMBLEM =
  "M12 1.5c.7 5.8 4.7 9.8 10.5 10.5C16.7 12.7 12.7 16.7 12 22.5 11.3 16.7 7.3 12.7 1.5 12 7.3 11.3 11.3 7.3 12 1.5Z";

const DEFAULT_PLANS: CoinPlan[] = [
  {
    id: "bronze",
    name: "Bronze",
    price: 9,
    metal: "bronze",
    description: "Everything you need to get started.",
    features: ["1 workspace", "5 GB storage", "Community support"],
  },
  {
    id: "silver",
    name: "Silver",
    price: 19,
    metal: "silver",
    badge: "Most popular",
    description: "For growing teams that ship every week.",
    features: ["10 workspaces", "100 GB storage", "Priority support", "Advanced analytics"],
  },
  {
    id: "gold",
    name: "Gold",
    price: 39,
    metal: "gold",
    description: "Unlimited everything, with a human on call.",
    features: ["Unlimited workspaces", "1 TB storage", "24/7 dedicated support", "SSO and audit logs"],
  },
];

const FONT = '"Samsung Sharp Sans", "SamsungSharpSans", "Outfit", "Lexend", ui-sans-serif, system-ui, sans-serif';

const STYLES = `
.cpp-rise { animation: cpp-rise .5s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes cpp-rise { from { opacity: 0; transform: translateY(10px); filter: blur(4px); } to { opacity: 1; transform: none; filter: none; } }
.cpp-pop { animation: cpp-pop .45s cubic-bezier(.3, 1.6, .5, 1) both; }
@keyframes cpp-pop { from { transform: scale(.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.cpp-glow { transform: translate(-50%, -50%); transition: opacity .7s ease; animation: cpp-breathe 3.6s ease-in-out infinite; }
@keyframes cpp-breathe { 0%, 100% { transform: translate(-50%, -50%) scale(1); } 50% { transform: translate(-50%, -50%) scale(1.07); } }
.cpp-cta { transition: transform .2s ease, box-shadow .3s ease, background-color .3s ease; }
.cpp-cta:hover { transform: translateY(-1px); }
.cpp-cta:active { transform: scale(.98); }
@media (prefers-reduced-motion: reduce) {
  .cpp-rise, .cpp-pop, .cpp-glow { animation: none !important; }
}
`;

const metalOf = (plan: CoinPlan, index: number): CoinMetal =>
  typeof plan.metal === "object" ? plan.metal : COIN_METALS[plan.metal ?? (["bronze", "silver", "gold"] as const)[index % 3]];

/* ------------------------------------------ 3D bits ---------------------------------------- */

/** Procedural studio lighting (no external HDR files). */
function makeEnvironment(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x1b1c20);
  const trash: Array<{ dispose: () => void }> = [];
  const panel = (w: number, h: number, power: number, pos: [number, number, number], color = 0xffffff) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
    trash.push(geo, mat);
  };
  panel(22, 12, 7, [0, 14, 4]); // overhead softbox
  panel(3, 16, 12, [-14, 2, 8], 0xfff1e2); // warm strip, left
  panel(3, 16, 9, [14, 3, 7], 0xe4eeff); // cool strip, right
  panel(10, 7, 2.2, [-7, 5, 16]); // front fill
  panel(7, 6, 5, [8, 8, 15]); // front key
  panel(1, 12, 9, [1.5, 4, 17]); // thin strip for a crisp streak
  panel(26, 8, 2.6, [0, 6, -15]); // back rim
  panel(40, 40, 0.5, [0, -10, 0]); // floor bounce
  const target = pmrem.fromScene(env, 0.03);
  trash.forEach((t) => t.dispose());
  pmrem.dispose();
  return target;
}

/** Turns SVG path data into a centered, beveled 3D emblem about 1.1 units wide. */
function emblemGeometry(d: string) {
  const data = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d.replace(/"/g, "")}"/></svg>`);
  // `true` keeps holes right on older three versions; newer ones ignore the argument
  const shapes = data.paths.flatMap((path) => (path as unknown as { toShapes: (ccw?: boolean) => THREE.Shape[] }).toShapes(true));
  if (!shapes.length) return null;
  const box = new THREE.Box2();
  shapes.forEach((shape) => shape.getPoints(8).forEach((p) => box.expandByPoint(p)));
  const size = box.getSize(new THREE.Vector2());
  const scale = 1.16 / Math.max(size.x, size.y, 1e-6);
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: 0.15 / scale,
    bevelEnabled: true,
    bevelThickness: 0.028 / scale,
    bevelSize: 0.02 / scale,
    bevelOffset: -0.012 / scale,
    bevelSegments: 5,
    curveSegments: 28,
  });
  geo.rotateX(Math.PI); // SVG is y-down
  geo.scale(scale, scale, scale);
  geo.center();
  return geo;
}

/** Soft disc + thin ring, used as the neon behind the selected coin. */
function glowTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const c = size / 2;
  const halo = ctx.createRadialGradient(c, c, 0, c, c, c);
  halo.addColorStop(0, "rgba(255,255,255,.95)");
  halo.addColorStop(0.3, "rgba(255,255,255,.5)");
  halo.addColorStop(0.55, "rgba(255,255,255,.14)");
  halo.addColorStop(0.8, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  ctx.filter = "blur(3px)";
  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Cross-section of the polished ring (radius, height), spun around the coin's axis.
const RIM_PROFILE: Array<[number, number]> = [
  [0.79, 0.05], [0.8, 0.084], [0.826, 0.108], [0.862, 0.116], [0.94, 0.116], [0.976, 0.105], [0.995, 0.08], [1, 0.044],
  [1, -0.044], [0.995, -0.08], [0.976, -0.105], [0.94, -0.116], [0.862, -0.116], [0.826, -0.108], [0.8, -0.084], [0.79, -0.05],
];

interface SceneInput {
  metal: CoinMetal;
  emblem: string;
}

interface SceneLive {
  active: number;
  celebrate: number;
  pick: (index: number) => void;
  step: (dir: number) => void;
}

function createScene(mount: HTMLDivElement, coinsIn: SceneInput[], live: SceneLive) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;outline:none;touch-action:pan-y";
  mount.appendChild(canvas);

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene();
  const envTarget = makeEnvironment(renderer);
  scene.environment = envTarget.texture;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  camera.position.set(0, 0.15, 9);
  camera.lookAt(0, 0, 0);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-3, 5, 6);
  scene.add(key);
  const neon = new THREE.PointLight(0xffffff, 26, 9, 2);
  neon.position.set(0, 0.1, -1.4);
  scene.add(neon);

  const trash: Array<{ dispose: () => void }> = [envTarget];
  const keep = <T extends { dispose: () => void }>(item: T) => (trash.push(item), item);

  const rimGeo = keep(new THREE.LatheGeometry(RIM_PROFILE.map(([x, y]) => new THREE.Vector2(x, y)), 128));
  const faceGeo = keep(new THREE.CylinderGeometry(0.805, 0.805, 0.1, 96));
  const grooveGeo = keep(new THREE.TorusGeometry(0.69, 0.012, 12, 96));
  const hitGeo = keep(new THREE.CircleGeometry(1.08, 40));
  const hitMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  const emblems = new Map<string, THREE.BufferGeometry | null>();
  const emblemFor = (d: string) => {
    if (!emblems.has(d)) {
      let geo: THREE.BufferGeometry | null = null;
      try {
        geo = emblemGeometry(d);
      } catch {
        geo = null;
      }
      if (geo) keep(geo);
      emblems.set(d, geo);
    }
    return emblems.get(d) ?? null;
  };

  const count = coinsIn.length;
  const stepAngle = (Math.PI * 2) / Math.max(count, 3);
  const SPREAD = 2.95; // how far the side coins sit to the left and right
  const DEPTH = 1.5; // how far back they sit
  const GLOW = 6.9; // size of the neon plane

  const coins = coinsIn.map((input, index) => {
    const rimMat = keep(new THREE.MeshPhysicalMaterial({ color: input.metal.rim, metalness: 1, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
    const faceMat = keep(new THREE.MeshPhysicalMaterial({ color: input.metal.face, metalness: 1, roughness: 0.46 }));
    const emblemMat = keep(new THREE.MeshPhysicalMaterial({ color: input.metal.emblem, metalness: 0.85, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }));
    const group = new THREE.Group();
    const tilt = new THREE.Group();
    const spin = new THREE.Group();
    group.add(tilt);
    tilt.add(spin);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.rotation.x = Math.PI / 2;
    spin.add(rim, face);
    [1, -1].forEach((side) => {
      const groove = new THREE.Mesh(grooveGeo, rimMat);
      groove.position.z = side * 0.05;
      spin.add(groove);
      const geo = emblemFor(input.emblem);
      if (!geo) return;
      const emblem = new THREE.Mesh(geo, emblemMat);
      emblem.position.z = side * 0.1;
      if (side < 0) emblem.rotation.y = Math.PI;
      spin.add(emblem);
    });
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.index = index;
    group.add(hit);
    scene.add(group);
    return { group, tilt, spin, hit, mats: [rimMat, faceMat, emblemMat], spinAt: -10, kickAt: -10, hover: 0, glow: new THREE.Color(input.metal.glow) };
  });

  const glowTex = keep(glowTexture());
  const glowMat = keep(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.9 }));
  const glowGeo = keep(new THREE.PlaneGeometry(1, 1));
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(0, 0, -3.2); // behind every coin
  glow.scale.setScalar(GLOW);
  scene.add(glow);

  /* ----- interaction ----- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(0, 0);
  const pointer = { x: 0, y: 0, inside: false, downX: 0, downY: 0, down: false, moved: false };
  let hovered = -1;
  const hits = coins.map((c) => c.hit);
  const locate = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    pointer.x = ndc.x;
    pointer.y = ndc.y;
  };
  const probe = () => {
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(hits, false)[0];
    return hit ? (hit.object.userData.index as number) : -1;
  };
  const onMove = (e: PointerEvent) => {
    locate(e);
    pointer.inside = true;
    if (pointer.down && Math.abs(e.clientX - pointer.downX) > 8) pointer.moved = true;
    const next = probe();
    if (next !== hovered) {
      hovered = next;
      if (next >= 0) coins[next].kickAt = elapsed;
      canvas.style.cursor = next >= 0 ? "pointer" : "";
    }
  };
  const onLeave = () => {
    pointer.inside = false;
    pointer.down = false;
    hovered = -1;
    canvas.style.cursor = "";
  };
  const onDown = (e: PointerEvent) => {
    locate(e);
    pointer.down = true;
    pointer.moved = false;
    pointer.downX = e.clientX;
    pointer.downY = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    if (!pointer.down) return;
    pointer.down = false;
    const dx = e.clientX - pointer.downX;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(e.clientY - pointer.downY)) {
      live.step(dx < 0 ? 1 : -1);
      return;
    }
    locate(e);
    const index = probe();
    if (index < 0) return;
    if (index === live.active) coins[index].spinAt = elapsed;
    else live.pick(index);
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onLeave);

  /* ----- loop ----- */
  let last = performance.now();
  let elapsed = 0;
  let position = live.active;
  let lastActive = live.active;
  let lastCelebrate = live.celebrate;
  let tiltX = 0;
  let tiltY = 0;
  let raf = 0;
  let running = false;
  const glowColor = coins[live.active]?.glow.clone() ?? new THREE.Color("#ffffff");

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const time = performance.now();
    const dt = Math.min((time - last) / 1000, 0.05);
    last = time;
    elapsed += dt;
    const now = elapsed;
    const ease = (k: number) => 1 - Math.exp(-dt * k);

    if (live.active !== lastActive) {
      lastActive = live.active;
      if (coins[lastActive]) coins[lastActive].spinAt = now;
    }
    if (live.celebrate !== lastCelebrate) {
      lastCelebrate = live.celebrate;
      if (coins[lastActive]) coins[lastActive].spinAt = now;
    }
    let diff = (live.active - position) % count;
    if (diff > count / 2) diff -= count;
    if (diff < -count / 2) diff += count;
    position += calm ? diff : diff * ease(5.2);
    tiltX += ((pointer.inside ? pointer.y : 0) - tiltX) * ease(6);
    tiltY += ((pointer.inside ? pointer.x : 0) - tiltY) * ease(6);

    coins.forEach((coin, i) => {
      let d = (i - position) % count;
      if (d > count / 2) d -= count;
      if (d < -count / 2) d += count;
      const angle = d * stepAngle;
      const front = Math.max(0, 1 - Math.abs(d));
      coin.hover += ((hovered === i ? 1 : 0) - coin.hover) * ease(9);
      coin.group.position.set(Math.sin(angle) * SPREAD, Math.sin(now * 1.1 + i * 2.1) * 0.05 * (calm ? 0 : 1), (Math.cos(angle) - 1) * DEPTH);
      coin.group.scale.setScalar(1 + front * 0.2 + coin.hover * 0.06);
      coin.tilt.rotation.set(-0.16 - tiltX * 0.3 * front, -angle * 0.22 - 0.42 * front + tiltY * 0.38 * front, -0.16);
      const spinP = Math.min(1, (now - coin.spinAt) / 1.15);
      const spin = calm ? 0 : (1 - Math.pow(1 - spinP, 3)) * Math.PI * 2;
      const kickP = Math.min(1, (now - coin.kickAt) / 0.7);
      const kick = calm ? 0 : Math.sin(kickP * Math.PI * 2) * (1 - kickP) * 0.42;
      coin.spin.rotation.y = spin + kick + Math.sin(now * 0.8 + i) * 0.14 * front * (calm ? 0 : 1);
      coin.spin.rotation.x = Math.cos(now * 0.65 + i) * 0.05 * front * (calm ? 0 : 1);
      const power = 0.5 + front * 0.62 + coin.hover * 0.18;
      coin.mats.forEach((mat) => (mat.envMapIntensity = power));
    });

    const target = coins[live.active]?.glow;
    if (target) glowColor.lerp(target, ease(4));
    glowMat.color.copy(glowColor);
    glowMat.opacity = 0.78 + Math.sin(now * 1.7) * 0.1 * (calm ? 0 : 1);
    glow.scale.setScalar(GLOW + Math.sin(now * 1.7) * 0.2 * (calm ? 0 : 1));
    neon.color.copy(glowColor);
    renderer.render(scene, camera);
  };
  const start = () => {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const resize = () => {
    const w = mount.clientWidth || 1;
    const h = mount.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(mount);
  resize();
  const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()), { threshold: 0.05 });
  io.observe(mount);
  start();

  return () => {
    stop();
    ro.disconnect();
    io.disconnect();
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerleave", onLeave);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onLeave);
    trash.forEach((t) => t.dispose());
    renderer.dispose();
    canvas.remove();
  };
}

/* ---------------------------------------- component ---------------------------------------- */

export function CoinPlanPicker({
  plans = DEFAULT_PLANS,
  value,
  defaultValue,
  onValueChange,
  onSelect,
  emblem = DEFAULT_EMBLEM,
  eyebrow = "Choose your plan",
  footnote = "Cancel anytime. 14-day money-back guarantee.",
  currency = "$",
  showBilling = true,
  yearlyDiscount = 0.2,
  fontFamily = FONT,
  className,
  style,
  ...props
}: CoinPlanPickerProps) {
  const mount = React.useRef<HTMLDivElement>(null);
  const [inner, setInner] = React.useState(defaultValue ?? plans[Math.min(1, plans.length - 1)]?.id);
  const [billing, setBilling] = React.useState<CoinBilling>("monthly");
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const group = React.useId();

  const current = value ?? inner;
  const activeIndex = Math.max(0, plans.findIndex((p) => p.id === current));
  const plan = plans[activeIndex];
  const metals = plans.map(metalOf);
  const accent = metals[activeIndex]?.glow ?? "#9dbdff";

  const choose = (index: number) => {
    const next = plans[(index + plans.length) % plans.length];
    if (!next) return;
    if (value === undefined) setInner(next.id);
    onValueChange?.(next.id);
  };

  const live = React.useRef<SceneLive>({ active: activeIndex, celebrate: 0, pick: () => {}, step: () => {} });
  live.current.active = activeIndex;
  live.current.pick = choose;
  live.current.step = (dir) => choose(activeIndex + dir);

  const signature = plans.map((p, i) => `${p.id}|${Object.values(metals[i]).join(",")}|${p.emblem ?? emblem}`).join(";");
  React.useEffect(() => {
    const el = mount.current;
    if (!el || !plans.length) return;
    try {
      return createScene(el, plans.map((p, i) => ({ metal: metals[i], emblem: p.emblem ?? emblem })), live.current);
    } catch {
      setFailed(true);
    }
    // the scene is rebuilt only when colors, emblems or the plan list change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (!plan) return null;

  const priceOf = (p: CoinPlan) => {
    const amount = billing === "yearly" ? (p.yearlyPrice ?? p.price * (1 - yearlyDiscount)) : p.price;
    return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  };
  const features = (plan.features ?? []).map((f) => (typeof f === "string" ? { label: f } : f));
  const isChosen = chosen === plan.id;

  const onKeys = (e: React.KeyboardEvent) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    choose(activeIndex + dir);
    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("[role='radio']");
    buttons[(activeIndex + dir + plans.length) % plans.length]?.focus();
  };

  return (
    <div
      className={cn("relative mx-auto w-full max-w-[440px] overflow-hidden rounded-[36px] border border-border bg-card p-5 text-card-foreground shadow-[0_40px_80px_-40px_rgba(0,0,0,.45)] min-[400px]:p-6", className)}
      style={{ fontFamily, ...style }}
      {...props}
    >
      <style>{STYLES}</style>

      <div className="text-center">
        <p className="text-[13px] font-medium text-muted-foreground">{eyebrow}</p>
        <div className="relative mx-auto mt-1 w-fit">
          <h2 key={plan.id} className="cpp-rise text-[38px] font-bold uppercase leading-none tracking-[-0.02em]">
            {plan.name}
          </h2>
          {plan.badge && (
            <span
              key={`${plan.id}-badge`}
              className="cpp-pop absolute left-full top-1/2 ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{ background: `color-mix(in srgb, ${accent} 22%, transparent)`, color: `color-mix(in srgb, ${accent} 55%, currentColor)` }}
            >
              {plan.badge}
            </span>
          )}
        </div>
      </div>

      {/* coins */}
      <div className="relative -mx-5 mt-1 min-[400px]:-mx-6" style={{ aspectRatio: "4 / 3" }}>
        {metals.map((metal, i) => (
          <div
            key={plans[i].id}
            aria-hidden
            className="cpp-glow pointer-events-none absolute left-1/2 top-1/2 h-[92%] w-[72%] rounded-full"
            style={{
              opacity: i === activeIndex ? 1 : 0,
              background: `radial-gradient(closest-side, color-mix(in srgb, ${metal.glow} 46%, transparent), color-mix(in srgb, ${metal.glow} 14%, transparent) 55%, transparent)`,
              filter: "blur(18px)",
            }}
          />
        ))}
        {failed ? (
          <div className="absolute inset-0 flex items-center justify-center gap-4">
            {plans.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-label={p.name}
                onClick={() => choose(i)}
                className="rounded-full transition-transform duration-500"
                style={{
                  width: i === activeIndex ? 132 : 84,
                  height: i === activeIndex ? 132 : 84,
                  background: `radial-gradient(circle at 32% 28%, #fff, ${metals[i].rim} 38%, ${metals[i].face} 100%)`,
                  boxShadow: `0 0 0 6px color-mix(in srgb, ${metals[i].rim} 60%, transparent)`,
                }}
              />
            ))}
          </div>
        ) : (
          <div ref={mount} className="absolute inset-0" aria-hidden />
        )}
      </div>

      {/* plan tabs */}
      <div
        role="radiogroup"
        aria-label={eyebrow}
        onKeyDown={onKeys}
        className="relative grid rounded-full bg-muted p-1"
        style={{ gridTemplateColumns: `repeat(${plans.length}, minmax(0, 1fr))` }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-1 top-1 rounded-full bg-background shadow-[0_1px_4px_rgba(0,0,0,.18)]"
          style={{
            left: 4,
            width: `calc((100% - 8px) / ${plans.length})`,
            transform: `translateX(${activeIndex * 100}%)`,
            transition: "transform .5s cubic-bezier(.3, 1.3, .4, 1)",
          }}
        />
        {plans.map((p, i) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            name={group}
            aria-checked={i === activeIndex}
            tabIndex={i === activeIndex ? 0 : -1}
            onClick={() => choose(i)}
            className={cn(
              "relative z-10 flex h-10 items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-ring",
              i === activeIndex ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: `linear-gradient(135deg, #fff, ${metals[i].rim} 45%, ${metals[i].face})`, boxShadow: `0 0 8px ${metals[i].glow}` }}
            />
            {p.name}
          </button>
        ))}
      </div>

      {/* details */}
      <div className="mt-3 rounded-[26px] bg-muted/70 p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <div key={`${plan.id}-${billing}`} className="cpp-rise flex items-baseline gap-1.5">
            <span className="text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums">
              {currency}
              {priceOf(plan)}
            </span>
            <span className="text-[13px] text-muted-foreground">/ month{billing === "yearly" ? ", billed yearly" : ""}</span>
          </div>
          {showBilling && (
            <button
              type="button"
              role="switch"
              aria-checked={billing === "yearly"}
              onClick={() => setBilling((b) => (b === "yearly" ? "monthly" : "yearly"))}
              className="flex shrink-0 items-center gap-2 rounded-full text-[12px] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>
                Yearly <span style={{ color: `color-mix(in srgb, ${accent} 60%, currentColor)` }}>−{Math.round(yearlyDiscount * 100)}%</span>
              </span>
              <span
                className="relative h-[22px] w-[38px] rounded-full transition-colors duration-300"
                style={{ background: billing === "yearly" ? `color-mix(in srgb, ${accent} 70%, #000)` : "color-mix(in srgb, currentColor 22%, transparent)" }}
              >
                <span
                  className="absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow transition-transform duration-300"
                  style={{ transform: billing === "yearly" ? "translateX(16px)" : "none" }}
                />
              </span>
            </button>
          )}
        </div>
        {plan.description && (
          <p key={`${plan.id}-d`} className="cpp-rise mt-2 text-[13.5px] leading-snug text-muted-foreground">
            {plan.description}
          </p>
        )}
        {features.length > 0 && (
          <ul key={`${plan.id}-f`} className="mt-4 grid gap-2.5">
            {features.map((feature, i) => (
              <li key={feature.label} className="cpp-rise flex items-center gap-2.5 text-[14px]" style={{ animationDelay: `${60 + i * 45}ms` }}>
                <span className="grid h-5 w-5 shrink-0 place-items-center text-[19px]" style={{ color: `color-mix(in srgb, ${accent} 62%, currentColor)` }}>
                  {feature.icon ?? <CheckCircle weight="fill" />}
                </span>
                {feature.label}
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          setChosen(plan.id);
          live.current.celebrate += 1;
          onSelect?.(plan, billing);
        }}
        className="cpp-cta mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-semibold text-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        style={{ boxShadow: `0 14px 30px -14px ${accent}` }}
      >
        {isChosen ? (
          <span key="done" className="cpp-pop flex items-center gap-2">
            <Check weight="bold" /> {plan.name} selected
          </span>
        ) : (
          <span key={plan.id} className="cpp-rise">
            {plan.cta ?? `Get ${plan.name}`}
          </span>
        )}
      </button>
      {footnote && <p className="mt-3 text-center text-[12px] text-muted-foreground">{footnote}</p>}
    </div>
  );
}

export default CoinPlanPicker;
