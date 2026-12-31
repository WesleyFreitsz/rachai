import {
  type BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ItemKind } from '../core/models';
import { randomizer } from './random';
import { beerLabel, sodaCan, writtenPaper } from './surfaces';

type Point = [number, number, number];

const matte = (color: string, roughness = 0.75) => new MeshStandardMaterial({ color, roughness });
const metal = (color: string, roughness: number) =>
  new MeshStandardMaterial({ color, roughness, metalness: 1 });
const glazed = (color: string) =>
  new MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 });

const clearGlass = new MeshPhysicalMaterial({
  color: '#e9f3ee',
  roughness: 0.06,
  transparent: true,
  opacity: 0.26,
  envMapIntensity: 3.4,
  side: DoubleSide,
  depthWrite: false,
});
const amberGlass = new MeshPhysicalMaterial({
  color: '#5a2407',
  roughness: 0.1,
  clearcoat: 1,
  clearcoatRoughness: 0.05,
  envMapIntensity: 2.2,
});
const paper = new MeshStandardMaterial({ map: writtenPaper(), roughness: 0.95, side: DoubleSide });
const enamel = glazed('#f4f0e4');
const blueRim = glazed('#1f5f9e');
const wood = matte('#b98146', 0.7);
const darkWood = matte('#6d4222', 0.65);
const lime = matte('#6fa52c', 0.45);
const limeFlesh = matte('#cfe08a', 0.4);
const ice = new MeshPhysicalMaterial({
  color: '#ffffff',
  roughness: 0.15,
  transparent: true,
  opacity: 0.55,
  envMapIntensity: 2,
});

export function solid(
  geometry: BufferGeometry,
  material: Material | Material[],
  [x, y, z]: Point = [0, 0, 0],
  [turnX, turnY, turnZ]: Point = [0, 0, 0],
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(turnX, turnY, turnZ);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const turned = (profile: [number, number][], segments = 48) =>
  new LatheGeometry(
    profile.map(([radius, height]) => new Vector2(radius, height)),
    segments,
  );

function group(...parts: Mesh[]): Group {
  const byMaterial = new Map<Material, BufferGeometry[]>();
  for (const { geometry, material, matrix, position, quaternion, scale } of parts) {
    const flat = (geometry.index ? geometry.toNonIndexed() : geometry).applyMatrix4(
      matrix.compose(position, quaternion, scale),
    );
    byMaterial.set(material as Material, [...(byMaterial.get(material as Material) ?? []), flat]);
  }
  const whole = new Group();
  for (const [material, geometries] of byMaterial) {
    const mesh = solid(mergeGeometries(geometries), material);
    mesh.castShadow = !material.transparent;
    whole.add(mesh);
  }
  return whole;
}

function bottle(): Group {
  const glass = turned([
    [0, 0.02],
    [0.3, 0],
    [0.345, 0.05],
    [0.345, 1.08],
    [0.325, 1.2],
    [0.2, 1.46],
    [0.142, 1.62],
    [0.128, 1.84],
    [0.15, 1.86],
    [0.15, 1.92],
    [0.12, 1.94],
  ]);
  const label = new MeshStandardMaterial({ map: beerLabel(), roughness: 0.6 });
  return group(
    solid(glass, amberGlass),
    solid(new CylinderGeometry(0.349, 0.349, 0.5, 48, 1, true), label, [0, 0.66, 0], [0, 0.2, 0]),
    solid(new CylinderGeometry(0.139, 0.146, 0.16, 32, 1, true), metal('#d9a441', 0.35), [0, 1.7, 0]),
    solid(new CylinderGeometry(0.15, 0.172, 0.075, 21), metal('#b9781c', 0.5), [0, 1.965, 0]),
  );
}

function tumbler(top: number, base: number, height: number, flutes: number): LatheGeometry {
  const geometry = turned(
    [
      [0, 0.02],
      [base * 0.9, 0],
      [base, 0.03],
      ...Array.from({ length: 9 }, (_, step): [number, number] => {
        const rise = (step + 1) / 9;
        return [base + (top - base) * rise, 0.03 + (height - 0.03) * rise];
      }),
    ],
    96,
  );
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
    const depth = y < height * 0.62 ? 0.075 : 0;
    const press = 1 - depth * Math.abs(Math.sin(Math.atan2(z, x) * flutes)) ** 0.6;
    position.setXYZ(index, x * press, y, z * press);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function beer(): Group {
  const drink = new MeshPhysicalMaterial({
    color: '#e58c0a',
    emissive: '#7a3200',
    emissiveIntensity: 0.45,
    roughness: 0.2,
    clearcoat: 0.6,
  });
  return group(
    solid(
      turned([
        [0, 0.06],
        [0.225, 0.06],
        [0.305, 0.74],
        [0, 0.74],
      ]),
      drink,
    ),
    solid(
      turned([
        [0, 0.73],
        [0.305, 0.73],
        [0.322, 0.9],
        [0.25, 0.945],
        [0, 0.96],
      ]),
      matte('#fff6e0', 0.9),
    ),
    solid(tumbler(0.345, 0.26, 0.95, 6), clearGlass),
  );
}

function plate(radius: number): Mesh[] {
  return [
    solid(
      turned(
        [
          [0, 0.05],
          [radius * 0.68, 0.05],
          [radius * 0.82, 0.1],
          [radius, 0.17],
          [radius, 0.145],
          [radius * 0.8, 0.06],
          [radius * 0.66, 0],
          [0, 0],
        ],
        72,
      ),
      enamel,
    ),
    solid(new TorusGeometry(radius, 0.022, 10, 72), blueRim, [0, 0.16, 0], [Math.PI / 2, 0, 0]),
  ];
}

function fries(): Group {
  const next = randomizer(12);
  const tones = [matte('#f0b43c', 0.6), matte('#e59d27', 0.6), matte('#f6c65b', 0.6)];
  const sticks = Array.from({ length: 46 }, (_, index) => {
    const layer = Math.floor(index / 16);
    const [angle, away] = [next() * Math.PI * 2, next() * (0.46 - layer * 0.12)];
    return solid(
      new RoundedBoxGeometry(0.085, 0.085, 0.46 + next() * 0.26, 1, 0.014),
      tones[index % 3],
      [Math.cos(angle) * away - 0.04, 0.12 + layer * 0.1 + next() * 0.05, Math.sin(angle) * away],
      [(next() - 0.5) * 0.5, next() * Math.PI, (next() - 0.5) * 0.4],
    );
  });
  return group(
    ...plate(0.8),
    ...sticks,
    solid(
      turned(
        [
          [0, 0],
          [0.13, 0],
          [0.17, 0.15],
          [0.15, 0.15],
          [0.12, 0.05],
          [0, 0.05],
        ],
        32,
      ),
      enamel,
      [0.5, 0.1, 0.28],
    ),
    solid(new CylinderGeometry(0.148, 0.14, 0.03, 32), glazed('#b3261b'), [0.5, 0.215, 0.28]),
  );
}

function skewers(): Group {
  const next = randomizer(31);
  const meats = [matte('#6b3017', 0.5), matte('#7d3a1b', 0.5), matte('#592411', 0.5)];
  const pepper = matte('#d98a33', 0.45);
  const parts = [solid(new RoundedBoxGeometry(1.62, 0.09, 0.84, 3, 0.04), darkWood, [0, 0.045, 0])];
  for (const [row, z] of [-0.19, 0.17].entries()) {
    const tilt = row ? -0.09 : 0.07;
    parts.push(
      solid(new CylinderGeometry(0.016, 0.016, 1.78, 8), wood, [0.16, 0.2, z], [0, tilt, Math.PI / 2]),
    );
    for (let piece = 0; piece < 5; piece++) {
      const x = -0.56 + piece * 0.235;
      parts.push(
        solid(
          new RoundedBoxGeometry(0.205, 0.2 + next() * 0.05, 0.23 + next() * 0.05, 3, 0.055),
          piece === 3 ? pepper : meats[piece % 3],
          [x, 0.2, z - x * tilt],
          [(next() - 0.5) * 0.4, tilt + (next() - 0.5) * 0.3, 0],
        ),
      );
    }
  }
  return group(...parts, ...limeWedge([-0.64, 0.1, 0.02], 0.13));
}

function limeWedge([x, y, z]: Point, radius: number): Mesh[] {
  const half = (size: number) => new CylinderGeometry(size, size, radius * 0.7, 24, 1, false, 0, Math.PI);
  return [
    solid(half(radius), lime, [x, y + radius * 0.35, z]),
    solid(half(radius * 0.86), limeFlesh, [x - 0.004, y + radius * 0.37, z]),
  ];
}

function can(): Group {
  const body = turned(
    [
      [0.2, 0],
      [0.27, 0.07],
      [0.27, 0.88],
      [0.225, 0.98],
    ],
    56,
  );
  const aluminium = metal('#d9dcdd', 0.28);
  return group(
    solid(
      body,
      new MeshPhysicalMaterial({ map: sodaCan(), roughness: 0.32, metalness: 0.35, clearcoat: 0.8 }),
    ),
    solid(new CylinderGeometry(0.212, 0.212, 0.012, 40), aluminium, [0, 0.965, 0]),
    solid(new TorusGeometry(0.22, 0.014, 10, 48), aluminium, [0, 0.985, 0], [Math.PI / 2, 0, 0]),
    solid(new RoundedBoxGeometry(0.075, 0.012, 0.15, 2, 0.006), aluminium, [0, 0.985, 0.02], [0, 0.6, 0]),
  );
}

function caipirinha(): Group {
  const next = randomizer(17);
  const drink = new MeshPhysicalMaterial({
    color: '#dfe9a6',
    roughness: 0.12,
    transparent: true,
    opacity: 0.62,
    clearcoat: 1,
  });
  const cubes = Array.from({ length: 5 }, (_, index) =>
    solid(
      new RoundedBoxGeometry(0.19, 0.19, 0.19, 2, 0.035),
      ice,
      [Math.cos(index * 1.3) * 0.15, 0.36 + index * 0.07, Math.sin(index * 1.3) * 0.15],
      [next() * 3, next() * 3, 0],
    ),
  );
  const wedges = [0, 1, 2, 3].flatMap((index) =>
    limeWedge(
      [Math.cos(index * 1.7 + 0.4) * 0.17, 0.08 + index * 0.13, Math.sin(index * 1.7 + 0.4) * 0.17],
      0.13,
    ),
  );
  const flesh = matte('#eef3cd');
  const wheel = [
    solid(new CylinderGeometry(0.2, 0.2, 0.045, 32), lime),
    solid(new CylinderGeometry(0.172, 0.172, 0.05, 32), limeFlesh),
    ...[0, 1, 2].map((spoke) =>
      solid(
        new RoundedBoxGeometry(0.33, 0.054, 0.012, 1, 0.004),
        flesh,
        [0, 0, 0],
        [0, (spoke * Math.PI) / 3, 0],
      ),
    ),
  ];
  const garnish = group(...wheel);
  garnish.position.set(0.3, 0.76, 0.12);
  garnish.rotation.set(Math.PI / 2, 0, 0.5);
  const glass = group(
    ...wedges,
    ...cubes,
    solid(
      turned([
        [0, 0.05],
        [0.29, 0.05],
        [0.345, 0.62],
        [0, 0.62],
      ]),
      drink,
    ),
    solid(
      new CylinderGeometry(0.022, 0.022, 1.15, 12),
      glazed('#c93a22'),
      [-0.13, 0.66, -0.04],
      [0.12, 0, 0.3],
    ),
    solid(tumbler(0.385, 0.33, 0.76, 9), clearGlass),
  );
  glass.add(garnish);
  return glass;
}

function foldedPaper(width: number, depth: number, rise: number): Group {
  const slope = Math.hypot(depth / 2, rise);
  const tilt = Math.atan2(rise, depth / 2);
  const face = () => new PlaneGeometry(width, slope).rotateX(-Math.PI / 2);
  return group(
    solid(face(), paper, [0, rise / 2 + 0.01, depth / 4], [tilt, 0, 0]),
    solid(face(), paper, [0, rise / 2 + 0.01, -depth / 4], [-tilt, 0, 0]),
  );
}

export function note(): Group {
  return foldedPaper(1.25, 0.78, 0.2);
}

export function coin(): Mesh {
  return solid(
    new CylinderGeometry(0.125, 0.125, 0.028, 28),
    new MeshStandardMaterial({ color: '#e2ad4a', roughness: 0.38, metalness: 0.45 }),
  );
}

export function sideTable(): Group {
  const chrome = metal('#d7dadb', 0.18);
  const napkins = group(
    solid(new RoundedBoxGeometry(0.94, 0.86, 0.42, 3, 0.05), chrome, [0, 0.43, 0]),
    solid(new RoundedBoxGeometry(0.66, 0.5, 0.05, 2, 0.02), matte('#fbf6ea', 0.95), [0, 0.46, 0.2]),
  );
  const picks = group(
    solid(new CylinderGeometry(0.17, 0.19, 0.42, 32), glazed('#1f5f9e'), [0, 0.21, 0]),
    ...Array.from({ length: 11 }, (_, index) =>
      solid(
        new CylinderGeometry(0.01, 0.01, 0.4, 6),
        wood,
        [Math.cos(index * 2.4) * 0.09, 0.42, Math.sin(index * 2.4) * 0.09],
        [Math.sin(index * 2.4) * 0.16, 0, -Math.cos(index * 2.4) * 0.16],
      ),
    ),
  );
  picks.position.set(0.86, 0, 0.12);
  const sauce = group(
    solid(
      turned(
        [
          [0, 0],
          [0.13, 0],
          [0.14, 0.04],
          [0.14, 0.4],
          [0.05, 0.56],
          [0.05, 0.66],
        ],
        32,
      ),
      glazed('#b3261b'),
    ),
    solid(new CylinderGeometry(0.06, 0.06, 0.12, 20), glazed('#2c8a4f'), [0, 0.7, 0]),
  );
  sauce.position.set(-0.8, 0, 0.1);
  const whole = new Group();
  whole.add(napkins, picks, sauce);
  return whole;
}

export function lampShade(): Group {
  const shade = new MeshPhysicalMaterial({
    color: '#1f5a3c',
    roughness: 0.3,
    clearcoat: 1,
    side: DoubleSide,
  });
  const glow = new MeshStandardMaterial({ color: '#fff3d8', emissive: '#ffcf87', emissiveIntensity: 1.5 });
  const lamp = group(
    solid(
      turned(
        [
          [0.82, 0],
          [0.8, 0.03],
          [0.4, 0.36],
          [0.17, 0.46],
          [0.15, 0.64],
          [0, 0.66],
        ],
        64,
      ),
      shade,
    ),
    solid(
      turned(
        [
          [0.77, 0.02],
          [0.38, 0.33],
          [0.05, 0.42],
        ],
        64,
      ),
      glow,
    ),
    solid(
      new SphereGeometry(0.19, 28, 20),
      new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe2ae', emissiveIntensity: 4 }),
      [0, 0.06, 0],
    ),
    solid(new CylinderGeometry(0.018, 0.018, 6, 8), matte('#15110d'), [0, 3.6, 0]),
  );
  lamp.traverse((part) => (part.castShadow = false));
  return lamp;
}

const builders: Record<ItemKind, () => Group> = {
  garrafa: bottle,
  copo: beer,
  fritas: fries,
  espetinho: skewers,
  refrigerante: can,
  caipirinha,
  papelzinho: () => foldedPaper(0.8, 0.66, 0.24),
};

export const buildThing = (kind: ItemKind): Group => builders[kind]();
