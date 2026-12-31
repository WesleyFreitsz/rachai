import {
  ACESFilmicToneMapping,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SpotLight,
  SRGBColorSpace,
  type Texture,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ItemKind } from '../core/models';
import { coasterUrl } from './coaster-art';
import { COASTER_RADIUS, FIELD_OF_VIEW, PITCH, type Placed, type Spot, type Tie, type View } from './layout';
import { buildThing, coin, lampShade, note, sideTable, solid } from './models';
import { tiledWall, twine, wornWood } from './surfaces';

export interface Arrangement {
  coasters: (Placed & { id: string; design: number })[];
  things: (Placed & { id: string; kind: ItemKind })[];
  notes: (Placed & Tie & { id: string })[];
  threads: (Tie & { id: string })[];
}

interface Actor {
  body: Object3D;
  goal: { x: number; y: number; z: number; turn: number; scale: number };
  delay: number;
}

interface Runner extends Tie {
  body: Mesh;
  age: number;
}

const LAMP_LIGHT = '#ffc47c';
const TABLE_WIDTH = 26;
const TABLE_DEPTH = 16;
const WOOD_DEPTH = 10;
const HOVER_LIFT = 0.16;
const DRAG_LIFT = 0.62;
const DROP_HEIGHT = 2.6;
const COINS_PER_NOTE = 4;
const COIN_SECONDS = 1.15;
const SPEED = 9;
const STAGGER = 0.05;
const NOTES_LAND = 1.9;
const SLOW_FRAME_MS = 26;
const SLOW_FRAMES_TOLERATED = 12;
const LOWEST_PIXEL_RATIO = 0.75;

const ease = (progress: number) => 1 - (1 - progress) ** 4;

function loadCoaster(design: number, ready: () => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const image = new Image();
  image.onload = () => {
    canvas.getContext('2d')?.drawImage(image, 0, 0, 384, 384);
    texture.needsUpdate = true;
    ready();
  };
  image.src = coasterUrl(design);
  return texture;
}

function buildCoaster(design: number, ready: () => void): Group {
  const cardboard = new MeshStandardMaterial({ color: '#c3a06c', roughness: 0.95 });
  const face = new MeshStandardMaterial({ map: loadCoaster(design, ready), roughness: 0.82 });
  const whole = new Group();
  whole.add(
    solid(
      new CylinderGeometry(COASTER_RADIUS, COASTER_RADIUS, 0.05, 72).rotateY(Math.PI / 2),
      [cardboard, face, cardboard],
      [0, 0.026, 0],
    ),
  );
  return whole;
}

export function createTableScene(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, still: boolean) {
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  scene.background = new Color('#0d0a07');
  const generator = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const reflections = generator.fromScene(room, 0.04);
  scene.environment = reflections.texture;
  scene.environmentIntensity = 0.2;
  room.dispose();
  generator.dispose();

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 80);
  const textures: Texture[] = [];
  const own = <T extends Texture>(texture: T): T => {
    textures.push(texture);
    return texture;
  };

  const woodMap = own(wornWood());
  woodMap.repeat.y = TABLE_DEPTH / WOOD_DEPTH;
  woodMap.offset.y = 1 - woodMap.repeat.y;
  const top = new MeshStandardMaterial({ map: woodMap, bumpMap: woodMap, bumpScale: 1.6, roughness: 0.5 });
  const surface = solid(new PlaneGeometry(TABLE_WIDTH, TABLE_DEPTH).rotateX(-Math.PI / 2), top);
  const lip = solid(
    new RoundedBoxGeometry(TABLE_WIDTH, 0.34, 0.22, 4, 0.08),
    new MeshStandardMaterial({ color: '#4a2812', roughness: 0.45 }),
  );
  const tiles = own(tiledWall());
  tiles.repeat.set(16, 7);
  const wall = solid(
    new PlaneGeometry(38, 16.5),
    new MeshStandardMaterial({ map: tiles, roughness: 0.28, color: '#c9c2b2' }),
  );
  const lamp = lampShade();
  const props = sideTable();
  scene.add(surface, lip, wall, lamp, props);

  const light = new SpotLight(LAMP_LIGHT, 470, 0, 0.68, 1, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(1536, 1536);
  light.shadow.camera.near = 2;
  light.shadow.camera.far = 16;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.02;
  light.shadow.radius = 4;
  const wallGlow = new SpotLight(LAMP_LIGHT, 26, 7, 1.25, 1, 2);
  const front = new DirectionalLight('#ffe0b4', 0.3);
  front.position.set(1.5, 5, 7);
  scene.add(
    light,
    light.target,
    wallGlow,
    wallGlow.target,
    front,
    new HemisphereLight('#ffe7c4', '#2a1a10', 0.3),
  );

  const twineMap = own(twine());
  const twineMaterial = new MeshStandardMaterial({ map: twineMap, roughness: 0.95 });
  const actors = new Map<string, Actor>();
  const leavers = new Set<Actor>();
  const threads = new Map<string, { mesh: Mesh; delay: number }>();
  let runners: Runner[] = [];
  let lifted: string | null = null;
  let held: string | null = null;
  let pixelRatio = Math.min(devicePixelRatio, 1.5);
  let slowFrames = 0;
  let active = false;
  let frame = 0;
  let last = 0;

  function draw(): void {
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }

  function discard(body: Object3D): void {
    scene.remove(body);
    body.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      part.geometry.dispose();
      for (const material of [part.material].flat() as MeshStandardMaterial[]) {
        if (material.map instanceof CanvasTexture && !textures.includes(material.map)) material.map.dispose();
        if (material !== twineMaterial) material.dispose();
      }
    });
  }

  function approach(actor: Actor, blend: number): boolean {
    const { body, goal } = actor;
    const gaps = [
      goal.x - body.position.x,
      goal.y - body.position.y,
      goal.z - body.position.z,
      goal.turn - body.rotation.y,
      goal.scale - body.scale.x,
    ];
    body.position.x += gaps[0] * blend;
    body.position.y += gaps[1] * blend;
    body.position.z += gaps[2] * blend;
    body.rotation.y += gaps[3] * blend;
    body.scale.setScalar(body.scale.x + gaps[4] * blend);
    return gaps.some((gap) => Math.abs(gap) > 0.002);
  }

  function run(runner: Runner, seconds: number): boolean {
    runner.age += seconds;
    const progress = Math.min(1, Math.max(0, runner.age / COIN_SECONDS));
    const { body, from, to } = runner;
    const along = ease(progress);
    body.visible = progress > 0 && progress < 1;
    body.position.set(
      from.x + (to.x - from.x) * along,
      0.14 + Math.sin(progress * Math.PI) * 0.1,
      from.z + (to.z - from.z) * along,
    );
    body.rotation.set(Math.PI / 2, 0, -progress * 14);
    return progress < 1;
  }

  function advance(seconds: number): boolean {
    const blend = 1 - Math.exp(-SPEED * seconds);
    let moving = false;
    for (const [id, actor] of actors) {
      actor.delay -= seconds;
      if (actor.delay > 0) {
        moving = true;
        continue;
      }
      actor.body.visible = true;
      actor.goal.y = held === id ? DRAG_LIFT : lifted === id ? HOVER_LIFT : 0;
      moving = approach(actor, held === id ? Math.min(1, blend * 2.4) : blend) || moving;
    }
    for (const actor of leavers) {
      actor.delay -= seconds;
      if (actor.delay > 0 || approach(actor, blend * 0.7)) moving = true;
      else {
        leavers.delete(actor);
        discard(actor.body);
      }
    }
    for (const link of threads.values()) {
      if (link.delay > 0) moving = true;
      link.delay -= seconds;
      link.mesh.visible = link.delay <= 0;
    }
    runners = runners.filter((runner) => {
      const running = run(runner, seconds);
      if (!running) discard(runner.body);
      return running;
    });
    return moving || runners.length > 0;
  }

  function easeResolution(elapsed: number): void {
    slowFrames = elapsed > SLOW_FRAME_MS ? slowFrames + 1 : 0;
    if (slowFrames < SLOW_FRAMES_TOLERATED || pixelRatio <= LOWEST_PIXEL_RATIO) return;
    slowFrames = 0;
    pixelRatio = Math.max(LOWEST_PIXEL_RATIO, pixelRatio * 0.8);
    renderer.setPixelRatio(pixelRatio);
  }

  function tick(now: number): void {
    const elapsed = now - last;
    last = now;
    easeResolution(elapsed);
    const moving = advance(Math.min(elapsed, 50) / 1000);
    draw();
    frame = active && moving ? requestAnimationFrame(tick) : 0;
  }

  function wake(): void {
    if (still) {
      advance(60);
      draw();
      return;
    }
    if (!active || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function thread({ from, to }: Tie): Mesh {
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const length = Math.hypot(dx, dz) || 1;
    const slack = 0.16 * Math.min(1, length / 2.5);
    const points = Array.from({ length: 7 }, (_, index) => {
      const along = index / 6;
      const sway = Math.sin(along * Math.PI * 2) * slack;
      return new Vector3(
        from.x + dx * along - (dz / length) * sway,
        0.035 + (index === 6 ? 0.045 : 0),
        from.z + dz * along + (dx / length) * sway,
      );
    });
    const mesh = solid(new TubeGeometry(new CatmullRomCurve3(points), 48, 0.024, 8), twineMaterial);
    const uv = mesh.geometry.getAttribute('uv');
    for (let index = 0; index < uv.count; index++) uv.setX(index, uv.getX(index) * length * 9);
    return mesh;
  }

  function place(
    id: string,
    { x, z, turn, scale }: Placed,
    order: number,
    build: () => Object3D,
    from: Partial<{ x: number; y: number; z: number }> = { y: DROP_HEIGHT },
  ): void {
    const known = actors.get(id);
    if (known) {
      if (held !== id) Object.assign(known.goal, { x, z });
      Object.assign(known.goal, { turn, scale });
      return;
    }
    const body = build();
    body.position.set(from.x ?? x, from.y ?? 0, from.z ?? z);
    body.rotation.y = turn - 0.7;
    body.scale.setScalar(scale);
    body.visible = false;
    scene.add(body);
    actors.set(id, { body, goal: { x, y: 0, z, turn, scale }, delay: order * STAGGER });
  }

  return {
    arrange({ coasters, things, notes, threads: links }: Arrangement): void {
      const present = new Set([...coasters, ...things, ...notes].map(({ id }) => id));
      let order = 0;
      for (const [id, actor] of actors) {
        if (present.has(id)) continue;
        actors.delete(id);
        actor.delay = order++ * STAGGER;
        actor.goal.x += 1.5;
        actor.goal.z += TABLE_DEPTH;
        leavers.add(actor);
      }
      const settling = notes.length > 0 && order > 0;
      coasters.forEach((coaster, index) =>
        place(coaster.id, coaster, index, () => buildCoaster(coaster.design, wake)),
      );
      things.forEach((thing, index) =>
        place(thing.id, thing, coasters.length + index, () => buildThing(thing.kind)),
      );
      notes.forEach((slip, index) =>
        place(slip.id, slip, settling ? (NOTES_LAND - 0.35) / STAGGER + index * 2 : index, note),
      );
      if (settling && !still) {
        for (const [index, { from, to }] of notes.entries()) {
          for (let count = 0; count < COINS_PER_NOTE; count++) {
            const body = coin();
            body.visible = false;
            scene.add(body);
            runners.push({ body, from, to, age: -0.45 - index * 0.12 - count * 0.11 });
          }
        }
      }

      const wanted = new Map(
        links.map((link) => [
          `${link.id}:${[link.from.x, link.from.z, link.to.x, link.to.z].map((n) => n.toFixed(2))}`,
          link,
        ]),
      );
      for (const [id, { mesh }] of threads) {
        if (wanted.has(id)) continue;
        scene.remove(mesh);
        mesh.geometry.dispose();
        threads.delete(id);
      }
      for (const [id, link] of wanted) {
        if (threads.has(id)) continue;
        const mesh = thread(link);
        mesh.visible = false;
        threads.set(id, { mesh, delay: settling ? NOTES_LAND : 0 });
        scene.add(mesh);
      }
      wake();
    },
    lift(id: string | null): void {
      lifted = id;
      wake();
    },
    drag(id: string, { x, z }: Spot): void {
      held = id;
      Object.assign(actors.get(id)?.goal ?? {}, { x, z });
      wake();
    },
    release(id: string, { x, z }: Spot): void {
      held = null;
      Object.assign(actors.get(id)?.goal ?? {}, { x, z });
      wake();
    },
    frame(view: View): void {
      const { width, height, distance, shiftX, shiftY, halfWidth, halfDepth } = view;
      const back = -(halfDepth + 1.55);
      surface.position.z = back + TABLE_DEPTH / 2;
      lip.position.set(0, -0.13, back);
      wall.position.set(0, 0, back - 1.7);
      lamp.position.set(-halfWidth * 0.1, 1.15, back - 0.35);
      props.position.set(halfWidth * 0.62, 0, back + 0.42);
      light.position.set(-halfWidth * 0.1 - 1.7, 6.4, back - 0.6);
      light.target.position.set(0.1, 0, 0.35);
      wallGlow.position.set(-halfWidth * 0.1, 1.1, back - 0.2);
      wallGlow.target.position.set(-halfWidth * 0.1, -1, back - 1.7);
      camera.aspect = width / height;
      camera.position.set(0, Math.sin(PITCH) * distance, Math.cos(PITCH) * distance);
      camera.lookAt(0, 0, 0);
      camera.setViewOffset(width, height, -shiftX, -shiftY, width, height);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      draw();
    },
    run(visible: boolean): void {
      active = visible;
      if (visible) wake();
    },
    dispose(): void {
      active = false;
      cancelAnimationFrame(frame);
      for (const body of [...scene.children]) discard(body);
      twineMaterial.dispose();
      textures.forEach((texture) => texture.dispose());
      light.dispose();
      wallGlow.dispose();
      reflections.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type TableScene = ReturnType<typeof createTableScene>;
