/**
 * The studio's camera, live in 3D. Loaded only on the sign-in pages, after they're usable.
 * Everything moves on springs: set where a part should be, and it gets there with a little bounce.
 */
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  TextureLoader,
  Vector2,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { BLADES, BLADE_POINTS, bladeSides } from "./aperture";

export type CameraPhoto = { src: string; x?: number; y?: number };

export type CameraMood = {
  /** 0 is shut, 1 is wide open. */
  open: number;
  /** Turns its head while a password is typed. */
  lookAway?: boolean;
  /** Dials spin and the lens hunts for focus. */
  busy?: boolean;
  /** How many of the six loose parts are in place. Leave out for a whole camera. */
  parts?: number;
};

type Options = {
  /** What the lens looks at first. */
  photo: CameraPhoto;
  /** Deals another photo, as often as it's asked. */
  deal: () => CameraPhoto;
  mood: CameraMood;
  /** Prints and a film roll float around the camera. */
  props: boolean;
  /** For people who turn motion off: no floating, and changes happen at once. */
  still: boolean;
  onReady: () => void;
  onLost: () => void;
};

export const PART_COUNT = 6;

const LENS = { x: 0.12, y: -0.1 };
const REST = { yaw: -0.36, pitch: 0.1 };
const PHOTO_RADIUS = 0.72;

class Spring {
  v = 0;
  constructor(public x: number, public to = x, private k = 90, private c = 11) {}
  step(dt: number) {
    this.v += (this.k * (this.to - this.x) - this.c * this.v) * dt;
    this.x += this.v * dt;
  }
  jump() {
    this.x = this.to;
    this.v = 0;
  }
}

type Vec = [number, number, number];
/** A part that can be in place (0) or floating loose (1). */
type Loose = { node: Object3D; home: Vec; away: Vec; spin: Vec; slot: number; out: Spring; phase: number };

const loadImage = (src: string) => {
  // A different address from the plain <img>, whose cached copy can't be used as a texture.
  const url = /^https?:/.test(src) ? `${src}${src.includes("?") ? "&" : "?"}texture=1` : src;
  return new TextureLoader().setCrossOrigin("anonymous").loadAsync(url);
};

/** Like object-fit: cover, for a shape that's `aspect` wide for its height. */
function cover(texture: Texture, { x = 0.5, y = 0.5 }: CameraPhoto, aspect: number) {
  const { width, height } = texture.image as { width: number; height: number };
  const ratio = width / height / aspect;
  texture.repeat.set(ratio > 1 ? 1 / ratio : 1, ratio > 1 ? 1 : ratio);
  texture.offset.set((1 - texture.repeat.x) * x, (1 - texture.repeat.y) * (1 - y));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
}

function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(0,0,0,0.55)");
  gradient.addColorStop(0.5, "rgba(0,0,0,0.22)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

export async function createCamera3D(canvas: HTMLCanvasElement, options: Options) {
  const { still } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.03).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.85;

  const view = new PerspectiveCamera(26, 1, 0.1, 60);
  view.position.set(0, 0.15, 15.5);
  const key = new DirectionalLight("#fff4ea", 2.6);
  key.position.set(-4, 6, 7);
  const rim = new DirectionalLight("#ffffff", 2.2);
  rim.position.set(6, 3, -4);
  const burst = new PointLight("#ffffff", 0, 30, 1.2);
  burst.position.set(0, 2.6, 2);
  scene.add(key, rim, burst);

  const [gltf, leather, first] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/lens/camera.glb"),
    new TextureLoader().loadAsync("/lens/leather.webp"),
    loadImage(options.photo.src).catch(() => loadImage("/login/2.jpg")),
  ]);

  // ---- materials
  leather.wrapS = leather.wrapT = RepeatWrapping;
  leather.repeat.set(1.15, 1.15);
  const look = (material: Material) => {
    const m = material as MeshPhysicalMaterial;
    if (m.name === "leather") {
      m.color = new Color("#1b1b1d");
      m.normalMap = leather;
      m.normalScale = new Vector2(0.9, 0.9);
      m.roughness = 0.62;
    } else if (m.name === "body") {
      m.color = new Color("#26272a");
      m.roughness = 0.38;
      m.metalness = 0.5;
    } else if (m.name === "filmlabel") {
      m.color = new Color("#f3f1ec");
      m.roughness = 0.45;
    } else if (m.name === "red") {
      m.color = new Color("#c4141b");
      m.roughness = 0.7;
      m.envMapIntensity = 0.35;
    } else if (m.name === "lamp") {
      m.color = new Color("#ff6a2b");
      m.emissive = new Color("#ff5a1f");
      m.emissiveIntensity = 0.6;
    } else if (m.name === "barrel") m.color = new Color("#1a1a1c");
    else if (m.name === "white") m.color = new Color("#f3f1ec");
  };
  const glassMaterial = new MeshPhysicalMaterial({
    color: "#b9b4ff",
    roughness: 0.02,
    metalness: 0,
    transparent: true,
    opacity: 0.1,
    envMapIntensity: 2.2,
    iridescence: 0.7,
    iridescenceIOR: 1.6,
    depthWrite: false,
  });

  // ---- the camera, sorted into parts that can move
  const rig = new Group();
  scene.add(rig);
  const parts: Record<string, Object3D> = {};
  let lamp: MeshPhysicalMaterial | null = null;
  [...gltf.scene.children].forEach((node) => {
    const name = node.name.replace(/[._]?\d+$/, "");
    parts[name] = node;
    node.traverse((child) => {
      const mesh = child as Mesh;
      if (!mesh.isMesh) return;
      if (name === "glass") mesh.material = glassMaterial;
      else {
        look(mesh.material as Material);
        if ((mesh.material as Material).name === "lamp") lamp = mesh.material as MeshPhysicalMaterial;
      }
    });
  });

  /** Puts nodes in a group centred on the lens, so they turn around its middle. */
  const onLens = (...nodes: Object3D[]) => {
    const group = new Group();
    group.position.set(LENS.x, LENS.y, 0);
    nodes.forEach((node) => {
      node.position.x -= LENS.x;
      node.position.y -= LENS.y;
      group.add(node);
    });
    rig.add(group);
    return group;
  };
  rig.add(parts.body, parts.dialA, parts.dialB, parts.dialC, parts.shutter);
  const lensBack = onLens(parts.lensBack);
  const lensMid = onLens(parts.lensMid);
  const lensFront = onLens(parts.lensFront, parts.glass);

  // ---- iris: photo, then blades in front of it
  const iris = new Group();
  iris.position.set(LENS.x, LENS.y, 0);
  rig.add(iris);
  const backing = new Mesh(new CircleGeometry(0.97, 48), new MeshBasicMaterial({ color: "#08080a" }));
  backing.position.z = 1.36;
  const photoMaterial = new MeshBasicMaterial({ map: first, toneMapped: false });
  cover(first, options.photo, 1);
  const photo = new Mesh(new CircleGeometry(PHOTO_RADIUS, 64), photoMaterial);
  photo.position.z = 1.4;
  // A collar hides the blades' outer ends when the iris is out on its own.
  const collar = new Mesh(new TorusGeometry(0.93, 0.085, 20, 72), new MeshStandardMaterial({ color: "#1d1d20", metalness: 0.7, roughness: 0.3 }));
  collar.position.z = 1.43;
  iris.add(backing, photo, collar);

  const bladeGeometry = new BufferGeometry();
  const bladePoints = new Float32Array(BLADE_POINTS * 2 * 3);
  const bladeNormals = new Float32Array(BLADE_POINTS * 2 * 3);
  const index: number[] = [];
  for (let i = 0; i < BLADE_POINTS - 1; i += 1) index.push(i, i + BLADE_POINTS, i + 1, i + 1, i + BLADE_POINTS, i + BLADE_POINTS + 1);
  for (let i = 0; i < BLADE_POINTS * 2; i += 1) {
    // Curves away towards the barrel, so each blade catches the light along its length.
    const tilt = 0.62 - (0.95 * (i % BLADE_POINTS)) / (BLADE_POINTS - 1);
    bladeNormals.set([Math.sin(tilt), Math.sin(tilt) * 0.5, Math.cos(tilt)], i * 3);
  }
  bladeGeometry.setAttribute("position", new BufferAttribute(bladePoints, 3));
  bladeGeometry.setAttribute("normal", new BufferAttribute(bladeNormals, 3));
  bladeGeometry.setIndex(index);
  const bladeMaterial = new MeshStandardMaterial({ color: "#5b5d66", metalness: 0.85, roughness: 0.3, side: DoubleSide });
  const blades = new Group();
  blades.position.z = 1.46;
  for (let i = 0; i < BLADES; i += 1) {
    const blade = new Mesh(bladeGeometry, bladeMaterial);
    blade.frustumCulled = false;
    blade.rotation.z = (i * 2 * Math.PI) / BLADES;
    blades.add(blade);
  }
  iris.add(blades);
  let drawn = -1;
  const drawBlades = (open: number) => {
    const value = Math.max(0, Math.min(1, open));
    if (Math.abs(value - drawn) < 0.0005) return;
    drawn = value;
    blades.visible = value < 0.995;
    bladeSides(value, PHOTO_RADIUS * 1.08, 0.95).forEach((side, s) =>
      side.forEach(([x, y], k) => {
        bladePoints[(s * BLADE_POINTS + k) * 3] = x;
        bladePoints[(s * BLADE_POINTS + k) * 3 + 1] = y;
      }),
    );
    bladeGeometry.attributes.position.needsUpdate = true;
  };

  // ---- loose parts, in the order a code puts them back
  const loose: Loose[] = [];
  const addLoose = (slot: number, node: Object3D, away: Vec, spin: Vec) =>
    loose.push({ node, slot, away, spin, home: node.position.toArray() as Vec, out: new Spring(options.props ? 0 : 1, 0, 70, 9.5), phase: loose.length * 1.7 });
  addLoose(0, lensBack, [2.2, -1.5, 0.6], [0.5, -0.7, 0.2]);
  addLoose(1, lensMid, [-2.35, -1.45, 0.4], [0.35, 0.8, -0.3]);
  addLoose(2, iris, [-0.1, -2.0, 0.5], [0.25, 0.1, 0.4]);
  addLoose(3, lensFront, [0.25, 0.35, 0.5], [-0.1, 0.5, 0.2]);
  addLoose(4, parts.dialA, [0.75, 0.95, 0.5], [0.9, 0.2, 0.5]);
  addLoose(4, parts.dialB, [0.75, -0.1, 1.0], [0.5, 0.4, -0.9]);
  addLoose(4, parts.dialC, [-0.2, 1.2, 0.5], [-0.7, 0.2, 0.6]);
  addLoose(5, parts.shutter, [0.3, 0.8, 1.0], [0.8, 0.1, 0.9]);

  // ---- prints and film
  // `at` is a share of the space to each side, so they hug the edges of any shape of screen.
  // `out` is 1 while a print is still inside the camera.
  type Floater = { node: Object3D; at: Vec; turn: Vec; phase: number; grow: Spring; out: Spring };
  const floaters: Floater[] = [];
  const prints: { material: MeshBasicMaterial; floater: Floater; home: Vec; photo: Texture | null }[] = [];
  let inLens: Texture = first;
  /** Loaded ahead, so the next picture is ready the moment the button is pressed. */
  const waiting: Texture[] = [];
  let loading = 0;
  let nextPrint = 0;
  let disposed = false;
  let filmRoll: Group | null = null;
  if (options.props) {
    const paper = new MeshStandardMaterial({ color: "#ffffff", roughness: 0.55 });
    const addPrint = (at: Vec, turn: Vec) => {
      const node = new Group();
      node.add(new Mesh(new BoxGeometry(1.5, 1.8, 0.035), paper));
      const material = new MeshBasicMaterial({ color: "#d9d6cf", toneMapped: false });
      const picture = new Mesh(new PlaneGeometry(1.28, 1.28), material);
      picture.position.set(0, 0.15, 0.019);
      node.add(picture);
      scene.add(node);
      // Nothing to show until a photo has come out of the camera.
      const floater: Floater = { node, at, turn: [...turn], phase: floaters.length * 2.1, grow: new Spring(0, 0, 60, 8), out: new Spring(1, 1, 38, 8.5) };
      prints.push({ material, floater, home: turn, photo: null });
      floaters.push(floater);
    };
    addPrint([0.74, 0.56, -1.2], [0.08, -0.35, -0.2]);
    addPrint([-0.74, -0.5, 0.9], [-0.1, 0.4, 0.22]);
    // In a group of its own, because the compressed model keeps a scale on each part.
    const film = new Group();
    film.add(parts.film);
    filmRoll = film;
    const band = new Mesh(new CylinderGeometry(0.426, 0.426, 0.3, 48, 1, true), new MeshStandardMaterial({ color: "#d22027", roughness: 0.4 }));
    band.position.y = -0.18;
    film.add(band);
    scene.add(film);
    floaters.push({ node: film, at: [0.7, -0.6, 0.6], turn: [0.35, 0.5, -0.45], phase: 4, grow: new Spring(still ? 1 : 0, 1, 60, 8), out: new Spring(0) });
  } else parts.film.removeFromParent();

  /** Keeps a couple of photos ready. A missing one is skipped. */
  const stockUp = () => {
    while (!disposed && waiting.length + loading < 2) {
      loading += 1;
      const item = options.deal();
      loadImage(item.src)
        .then((texture) => {
          if (disposed) return texture.dispose();
          cover(texture, item, 1);
          waiting.push(texture);
        })
        .catch(() => undefined)
        .finally(() => {
          loading -= 1;
        });
    }
  };

  /** The photo in the lens comes out of the top of the camera as a print, at a new angle each time. */
  const eject = (texture: Texture) => {
    const print = prints[nextPrint];
    nextPrint = (nextPrint + 1) % prints.length;
    print.photo?.dispose();
    print.photo = texture;
    print.material.map = texture;
    print.material.color.set("#ffffff");
    print.material.needsUpdate = true;
    const { floater, home } = print;
    floater.turn = [home[0] + (Math.random() - 0.5) * 0.2, home[1] + (Math.random() - 0.5) * 0.4, home[2] + (Math.random() - 0.5) * 0.5];
    floater.grow.x = still ? 1 : 0.3;
    floater.grow.to = 1;
    floater.out.x = 1;
    floater.out.v = 0;
    floater.out.to = 0;
  };

  const shadowMap = shadowTexture();
  const shadow = new Mesh(new PlaneGeometry(6.4, 1.5), new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.position.set(0.1, -2.75, -0.6);
  scene.add(shadow);

  // ---- state
  let mood: CameraMood = options.mood;
  /** The picture shown while this loads has its lens shut, so a whole camera starts by opening it. */
  const open = new Spring(options.props && !still ? 0 : mood.open, mood.open, 120, 17);
  const yaw = new Spring(REST.yaw, REST.yaw, 46, 8.5);
  const pitch = new Spring(REST.pitch, REST.pitch, 46, 8.5);
  const roll = new Spring(0, 0, 120, 7);
  const press = new Spring(0, 0, 260, 16);
  const zoom = new Spring(0, 0, 60, 9);
  /** 1 while parts are loose: the camera rises and shrinks a little to make room for them. */
  const apart = new Spring(options.props ? 0 : 1, 0, 50, 10);
  const pointer = { x: 0, y: 0 };
  /** How far a finger has turned it. */
  const drag = { x: 0, y: 0 };
  /** Half the visible width and height around the camera. */
  const half = { x: 3, y: 3 };
  let frameShort = false;
  let frameShift = 0;
  let touched = false;
  let wink = 0;
  let afterWink: (() => void) | null = null;
  let spinning = 0;
  let clock = 0;
  let last = 0;
  let frame = 0;
  let visible = true;

  const pose = (dt: number) => {
    clock += dt;
    const t = still ? 0 : clock;
    const away = Boolean(mood.lookAway);
    // Follows the pointer; without one, it looks around by itself.
    const gaze = touched ? pointer : { x: Math.sin(t * 0.5) * 0.35, y: Math.sin(t * 0.37) * 0.2 };
    yaw.to = away ? -1.05 : REST.yaw + drag.x + (still ? 0 : gaze.x * 0.55);
    pitch.to = away ? -0.16 : REST.pitch + drag.y + (still ? 0 : gaze.y * 0.3);
    zoom.to = mood.busy ? 0.16 + (still ? 0 : Math.sin(t * 5) * 0.14) : 0;
    open.to = wink > 0 ? 0 : mood.busy && !still ? 0.45 + Math.sin(t * 5) * 0.28 : mood.open;
    if (wink > 0) {
      wink -= dt;
      if (wink <= 0) {
        afterWink?.();
        afterWink = null;
      }
    }
    const inPlace = mood.parts ?? PART_COUNT;
    loose.forEach((part) => {
      part.out.to = part.slot < inPlace ? 0 : 1;
    });

    apart.to = inPlace < 4 ? 1 : inPlace < PART_COUNT ? 0.4 : 0;

    const springs = [open, yaw, pitch, roll, press, zoom, apart, ...loose.map((part) => part.out), ...floaters.flatMap((item) => [item.grow, item.out])];
    if (still) springs.forEach((spring) => spring.jump());
    else for (let step = 0; step < 4; step += 1) springs.forEach((spring) => spring.step(dt / 4));

    rig.rotation.set(pitch.x, yaw.x, roll.x + Math.sin(t * 0.8) * 0.015);
    const bob = Math.sin(t * 1.1) * 0.07;
    rig.position.set(frameShift, -0.15 + bob + apart.x * (frameShort ? 0.3 : 0.62), 0);
    rig.scale.setScalar(0.94 - apart.x * (frameShort ? 0.2 : 0.1));

    loose.forEach(({ node, home, away: to, spin, out, phase }) => {
      const sway = Math.sin(t * 1.2 + phase) * 0.08 * out.x;
      // Short screens have room to the sides instead.
      const wide = frameShort ? 1.3 : 1;
      const tall = frameShort ? 0.62 : 1;
      node.position.set(home[0] + to[0] * wide * out.x, home[1] + to[1] * tall * out.x + sway, home[2] + to[2] * out.x);
      node.rotation.set(spin[0] * out.x + sway, spin[1] * out.x + sway * 1.5, spin[2] * out.x);
    });
    spinning += dt * (mood.busy ? 5 : 0);
    parts.dialA.rotation.y += still ? 0 : spinning;
    parts.dialB.rotation.y -= still ? 0 : spinning * 0.7;
    lensMid.rotation.z += zoom.x * 2.2;
    lensMid.position.z += zoom.x * 0.5;
    lensFront.position.z += zoom.x;
    parts.shutter.position.y -= press.x * 0.1;
    drawBlades(open.x);

    floaters.forEach(({ node, at, turn, phase, grow, out }) => {
      // From behind the top of the camera, up and over, to its place.
      const inside = Math.max(0, Math.min(1, out.x));
      const arc = Math.sin(inside * Math.PI) * 0.9;
      const x = at[0] * half.x - pointer.x * 0.12 * (at[2] + 2);
      const y = at[1] * half.y + Math.sin(t * 0.9 + phase) * 0.13 + pointer.y * 0.08 * (at[2] + 2);
      node.position.set(x + (frameShift - x) * out.x, y + (0.7 - y) * out.x + arc, at[2] + (-0.8 - at[2]) * inside);
      node.rotation.set(turn[0] * (1 - inside) + Math.sin(t * 0.7 + phase) * 0.12, turn[1] * (1 - inside) + Math.cos(t * 0.6 + phase) * 0.22, turn[2] * (1 - out.x) + Math.sin(t * 0.5 + phase) * 0.08);
      node.scale.setScalar((node === filmRoll ? 0.66 : 1) * Math.max(0.001, grow.x));
    });

    burst.intensity = Math.max(0, burst.intensity - dt * 900);
    if (lamp) lamp.emissiveIntensity = mood.busy && !still ? (Math.sin(t * 16) > 0 ? 3 : 0.2) : 0.6;
    (shadow.material as MeshBasicMaterial).opacity = (0.95 - bob * 1.2) * (1 - apart.x * 0.45);
    shadow.scale.setScalar(1 - bob * 0.4);
  };

  // ---- drawing
  let slow = 0;
  const draw = (time: number) => {
    frame = requestAnimationFrame(draw);
    const gap = last ? (time - last) / 1000 : 1 / 60;
    last = time;
    // On a phone that can't keep up, fewer pixels look better than a stutter.
    if (renderer.getPixelRatio() > 1 && clock > 1 && clock < 6) {
      slow = gap > 1 / 28 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 20) renderer.setPixelRatio(1);
    }
    pose(Math.min(gap, 1 / 20));
    renderer.render(scene, view);
  };
  const once = () => {
    pose(0);
    renderer.render(scene, view);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (still) once();
    else if (visible && document.visibilityState === "visible") frame = requestAnimationFrame(draw);
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    view.aspect = width / height;
    // A wide, short space (phones) comes closer, with the prints out to the sides. A narrow one backs off.
    const short = view.aspect > 1.15 && height < 480;
    frameShort = short;
    // Leaves the top left corner to the logo.
    frameShift = short ? 0.42 : 0;
    shadow.position.x = 0.1 + frameShift;
    view.position.z = short ? 11.6 : 15.5 / Math.min(1, view.aspect / 0.92);
    view.position.y = short ? -0.12 : 0.15;
    half.y = Math.tan((view.fov * Math.PI) / 360) * view.position.z;
    half.x = Math.min(half.y * view.aspect, 4.6);
    shadow.position.y = short ? -2.1 : -2.75;
    view.updateProjectionMatrix();
    if (still) once();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const sights = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  sights.observe(canvas);

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const box = canvas.getBoundingClientRect();
    touched = true;
    pointer.x = Math.max(-1, Math.min(1, ((event.clientX - (box.left + box.width / 2)) / window.innerWidth) * 1.6));
    pointer.y = Math.max(-1, Math.min(1, ((event.clientY - (box.top + box.height / 2)) / window.innerHeight) * 1.6));
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    options.onLost();
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.addEventListener("visibilitychange", run);
  canvas.addEventListener("webglcontextlost", onLost);

  resize();
  pose(1 / 60);
  renderer.render(scene, view);
  options.onReady();
  run();

  /** A blink of the lens. What it saw comes out as a print, and it's looking at something new. */
  const change = () => {
    wink = 0.16;
    afterWink = () => {
      const next = waiting.shift();
      // Still loading: it blinks, and the photo stays.
      if (next) {
        if (prints.length > 0) eject(inLens);
        else inLens.dispose();
        inLens = next;
        photoMaterial.map = next;
        photoMaterial.needsUpdate = true;
      }
      stockUp();
    };
    if (still) {
      wink = 0;
      afterWink();
      afterWink = null;
      once();
    }
  };
  stockUp();

  return {
    set(next: CameraMood) {
      mood = next;
      if (still) once();
    },
    /** Presses the button: shutter, flash, and the next photo in the lens, unless it should keep looking at this one. */
    shoot(keep = false) {
      press.v += 14;
      pitch.v -= 1.6;
      burst.intensity = still ? 0 : 260;
      if (keep) wink = 0.12;
      else change();
    },
    /** The next photo, without the flash. */
    next: change,
    /** Turns it by a share of its own width and height. It gets harder the further it goes. (0, 0) lets go. */
    turn(x: number, y: number) {
      drag.x = Math.tanh(x * 1.7) * 1.15;
      drag.y = Math.tanh(y * 1.5) * 0.55;
      if (still) once();
    },
    /** Shakes its head: that wasn't right. */
    refuse() {
      if (still) return;
      yaw.v += 9;
      roll.v += 3.2;
      wink = 0.2;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sights.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", run);
      canvas.removeEventListener("webglcontextlost", onLost);
      scene.traverse((item) => {
        const mesh = item as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material.dispose());
      });
      [inLens, ...waiting, ...prints.flatMap(({ photo }) => photo ?? []), leather, environment, shadowMap].forEach((texture) => texture.dispose());
      renderer.dispose();
    },
  };
}

export type Camera3DHandle = Awaited<ReturnType<typeof createCamera3D>>;
