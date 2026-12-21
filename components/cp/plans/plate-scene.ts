import {
  Float32BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  MathUtils,
  Texture,
} from 'three';

const turnDuration = 690;

function dish(image: HTMLImageElement, index: number) {
  const group = new Group();
  // A turned porcelain foot and curved rim surround a shallow textured food surface.
  const profile = [
    [0, -0.18],
    [0.55, -0.18],
    [0.6, -0.16],
    [0.83, -0.1],
    [0.99, -0.02],
    [1, 0],
    [0.995, 0.022],
    [0.97, 0.025],
    [0.91, 0.01],
  ];
  const rim = new Mesh(
    new LatheGeometry(
      profile.map(([x, y]) => new Vector2(x, y)),
      96,
    ),
    new MeshStandardMaterial({
      color: new Color(0xf6eddf),
      roughness: 0.35,
      side: DoubleSide,
    }),
  );
  rim.rotation.x = Math.PI / 2;
  group.add(rim);
  const atlasSize = image.naturalWidth,
    half = atlasSize / 2,
    radius = half * 0.467;
  const map = new Texture(image);
  map.colorSpace = SRGBColorSpace;
  map.repeat.setScalar((2 * radius) / atlasSize);
  map.offset.set(
    (((index % 2) + 0.5) * half - radius) / atlasSize,
    ((1.5 - Math.floor(index / 2)) * half - radius) / atlasSize,
  );
  map.needsUpdate = true;
  const top = new BufferGeometry();
  // Concentric subdivisions retain the lip and give the food real depth on the turn.
  const vertices: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  const rings = 36,
    segments = 96;
  for (let row = 0; row <= rings; row++) {
    const r = row / rings;
    for (let col = 0; col <= segments; col++) {
      const a = (col / segments) * Math.PI * 2,
        x = r * Math.cos(a),
        y = r * Math.sin(a);
      const lip = MathUtils.smoothstep(r, 0.82, 1);
      const rise =
        (1 - MathUtils.smoothstep(r, 0.37, 0.89)) *
        (0.115 + 0.022 * Math.sin(8 * x) * Math.cos(5 * y));
      vertices.push(x * 0.986, y * 0.986, 0.004 + rise + lip * 0.022);
      uv.push(0.5 + x / 2, 0.5 + y / 2);
      if (col && row) {
        const n = row * (segments + 1) + col;
        faces.push(
          n - segments - 2,
          n - 1,
          n,
          n - segments - 2,
          n,
          n - segments - 1,
        );
      }
    }
  }
  top.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  top.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  top.setIndex(faces);
  group.add(new Mesh(top, new MeshBasicMaterial({ map })));
  return group;
}

export function createScene(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  initial: number,
  ready: (visible: boolean) => void,
) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) return;
  const renderer = new WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene(),
    camera = new PerspectiveCamera(30, 1.65, 0.1, 30);
  camera.position.z = 4.22;
  const key = new DirectionalLight(0xfff8ed, 2);
  key.position.set(-3, 5, 4);
  scene.add(key, new HemisphereLight(0xffffff, 0x9c866e, 1.55));
  const dishes = new Map<number, Group>();
  function get(i: number) {
    let obj = dishes.get(i);
    if (!obj) {
      obj = dish(image, i);
      dishes.set(i, obj);
      scene.add(obj);
    }
    return obj;
  }
  let active = initial,
    previous = initial,
    start = -Infinity,
    direction = 1,
    frame = 0;
  let tx = 0,
    ty = 0,
    x = 0,
    y = 0,
    last = 0,
    displayed = true;
  function schedule() {
    if (!frame && displayed) frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    const elapsed = Math.min(0.06, (now - last) / 1000);
    last = now;
    x = MathUtils.damp(x, tx, 13, elapsed);
    y = MathUtils.damp(y, ty, 13, elapsed);
    const t = MathUtils.clamp((now - start) / turnDuration, 0, 1);
    const progress = t * t * (3 - 2 * t);
    for (const [id, plate] of dishes) {
      plate.visible = id === active || (id === previous && t < 1);
      if (!plate.visible) continue;
      const phase = (id === active ? 1 - progress : -progress) * direction;
      // The near half of the orbit carries the plate to the reader. The opposite
      // arc recedes behind the focal plane, keeping both rims inside the viewport.
      const angle = phase * Math.PI;
      plate.scale.setScalar(1 - MathUtils.smoothstep(Math.abs(phase), 0.56, 1));
      plate.position.set(
        Math.sin(angle) * 1.38,
        -0.51 * (1 - Math.cos(angle)),
        (Math.cos(angle) - 1) * 3.35,
      );
      plate.rotation.set(
        -0.08 + y * 0.12 + Math.abs(phase) * 0.22,
        x * 0.15 - angle * 0.26,
        -angle * 0.32,
      );
    }
    renderer.render(scene, camera);
    if (t < 1 || Math.abs(tx - x) + Math.abs(ty - y) > 0.001) schedule();
  }
  get(initial);
  const resize = new ResizeObserver(() => {
    const px = Math.min(
      850,
      Math.round(canvas.clientHeight * Math.min(2, window.devicePixelRatio)),
    );
    if (px > 0) {
      renderer.setSize(Math.round(px * camera.aspect), px, false);
      schedule();
    }
  });
  resize.observe(canvas);
  const observer = new IntersectionObserver(([entry]) => {
    displayed = !!entry?.isIntersecting;
    if (displayed) schedule();
  });
  observer.observe(canvas);
  const lost = () => {
    displayed = false;
    ready(false);
  };
  canvas.addEventListener('webglcontextlost', lost);
  renderer.setSize(
    Math.max(1, Math.round(canvas.clientWidth)),
    Math.max(1, Math.round(canvas.clientWidth)),
    false,
  );
  draw(performance.now());
  ready(true);
  return {
    select(index: number, sign: number) {
      if (index === active) return;
      const current = performance.now();
      if (index === previous && current - start < turnDuration) {
        previous = active;
        active = index;
        direction = -direction;
        start = current - (turnDuration - (current - start));
        schedule();
        return;
      }
      if (current - start > turnDuration / 2) previous = active;
      active = index;
      get(index);
      direction = sign;
      start = previous === active ? -Infinity : current;
      schedule();
    },
    tilt(u: number, v: number) {
      tx = u;
      ty = v;
      schedule();
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
