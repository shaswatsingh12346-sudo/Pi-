import * as THREE from 'three';
import {
  FORMULAS,
  type FormulaBundle,
  type PiMode,
  type UnitMode,
  areaUnit,
  fmt2,
  getPiValue,
  volUnit,
} from './formulas';

export type FigureCategory =
  | 'Basic Elements'
  | 'Triangles'
  | 'Quadrilaterals & Polygons'
  | 'Circles'
  | 'Solids'
  | 'Platonic Solids'
  | 'Combination & Conversion'
  | 'Views & Nets'
  | 'Transformations'
  | 'Coordinate Geometry'
  | 'Trigonometry'
  | 'Constructions';

export interface FigureParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface FigureDef {
  id: string;
  name: string;
  emoji: string;
  classes: number[];
  category: FigureCategory;
  example: string;
  params: FigureParamDef[];
  hasNet?: boolean;
  hasSection?: boolean;
  is2D?: boolean;
  compareTargetId?: string;
  formulas: (params: Record<string, number>, piMode: PiMode, unit: UnitMode) => FormulaBundle;
  build: (params: Record<string, number>, opts: { netOpen: number; stepProgress: number }) => THREE.Group;
}

function makeWireAndSolid(
  geom: THREE.BufferGeometry,
  color: number,
  partName: string,
  partMeasure: string,
): THREE.Mesh {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.35,
    metalness: 0.15,
    clearcoat: 0.25,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.userData = { partName, partMeasure };
  return mesh;
}

function regularPolygonShape(sides: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildPyramidGeometry(sides: number, radius: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const apex = [0, height / 2, 0];
  const baseY = -height / 2;
  const ring: Array<[number, number, number]> = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    ring.push([Math.cos(a) * radius, baseY, Math.sin(a) * radius]);
  }
  // Side triangles
  for (let i = 0; i < sides; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % sides];
    positions.push(...p1, ...p2, ...apex);
  }
  // Base fan
  const center: [number, number, number] = [0, baseY, 0];
  for (let i = 0; i < sides; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % sides];
    positions.push(...center, ...p2, ...p1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildFlatTriangleGroup(a: number, b: number, c: number, showSquares = false): THREE.Group {
  const g = new THREE.Group();
  const s = 0.28;
  const valid = a + b > c && b + c > a && c + a > b;
  const A_len = valid ? a * s : 1.5;
  const B_len = valid ? b * s : 1.5;
  const C_len = valid ? c * s : 1.5;

  const xC = (C_len * C_len + B_len * B_len - A_len * A_len) / (2 * C_len);
  const yC = Math.sqrt(Math.max(0.05, B_len * B_len - xC * xC));
  const cxOff = C_len / 2;
  const cyOff = yC / 3;

  const shape = new THREE.Shape();
  shape.moveTo(-cxOff, -cyOff);
  shape.lineTo(C_len - cxOff, -cyOff);
  shape.lineTo(xC - cxOff, yC - cyOff);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  g.add(makeWireAndSolid(geo, 0x5b5bff, 'Triangle Face', `Sides: ${a}, ${b}, ${c}`));

  if (showSquares) {
    // Pythagoras squares on base and height for right triangle visual
    const sq1 = new THREE.PlaneGeometry(C_len, C_len);
    const m1 = makeWireAndSolid(sq1, 0xaa88ff, 'Base Square (b²)', `Area = ${fmt2(c * c)}`);
    m1.position.set(0, -cyOff - C_len / 2, -0.02);
    g.add(m1);

    const sq2 = new THREE.PlaneGeometry(B_len, B_len);
    const m2 = makeWireAndSolid(sq2, 0x38bdf8, 'Height Square (a²)', `Area = ${fmt2(b * b)}`);
    m2.position.set(-cxOff - B_len / 2, B_len / 2 - cyOff, -0.02);
    g.add(m2);
  }
  return g;
}

function buildUnfoldingCube(a: number, netOpen: number): THREE.Group {
  const g = new THREE.Group();
  const s = a * 0.35;
  if (netOpen <= 0.01) {
    g.add(makeWireAndSolid(new THREE.BoxGeometry(s, s, s), 0x5b5bff, 'Cube', `Side = ${a}`));
    return g;
  }
  const theta = (Math.PI / 2) * (1 - netOpen);
  const makeFace = (col: number, name: string) =>
    makeWireAndSolid(new THREE.PlaneGeometry(s, s), col, name, `${a} × ${a}`);

  // Bottom face at y = -s/2
  const bottom = makeFace(0x5b5bff, 'Bottom Face');
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = -s / 2;
  g.add(bottom);

  const addHinged = (
    px: number,
    pz: number,
    rotAxis: 'x' | 'z',
    dir: number,
    col: number,
    name: string,
    includeTop = false,
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, -s / 2, pz);
    const face = makeFace(col, name);
    face.rotation.x = -Math.PI / 2;
    if (rotAxis === 'x') {
      face.position.set(0, 0, dir * (s / 2));
      pivot.rotation.x = -dir * theta;
    } else {
      face.position.set(dir * (s / 2), 0, 0);
      pivot.rotation.z = dir * theta;
    }
    pivot.add(face);
    if (includeTop) {
      const topPivot = new THREE.Group();
      topPivot.position.set(0, 0, dir * s);
      const topFace = makeFace(0xaa88ff, 'Top Face');
      topFace.rotation.x = -Math.PI / 2;
      topFace.position.set(0, 0, dir * (s / 2));
      topPivot.rotation.x = -dir * theta;
      topPivot.add(topFace);
      pivot.add(topPivot);
    }
    g.add(pivot);
  };

  addHinged(0, s / 2, 'x', 1, 0x6c6cff, 'Front Face');
  addHinged(0, -s / 2, 'x', -1, 0x6c6cff, 'Back Face', true);
  addHinged(s / 2, 0, 'z', 1, 0x818cf8, 'Right Face');
  addHinged(-s / 2, 0, 'z', -1, 0x818cf8, 'Left Face');
  return g;
}

export const FIGURES: FigureDef[] = [
  // ---------- BASIC ELEMENTS (Class 6) ----------
  {
    id: 'basic-lines-angles',
    name: 'Point, Line, Ray & Segment',
    emoji: '📏',
    classes: [6],
    category: 'Basic Elements',
    example: 'Torch ki light ek Ray hai (1 endpoint); scale ki edge ek Line Segment hai (2 endpoints).',
    is2D: true,
    params: [{ key: 'len', label: 'Segment Length', min: 2, max: 10, step: 0.5, defaultValue: 6 }],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Line Segment AB', formula: '2 Endpoints', substituted: `Length = ${p.len}`, answer: `${p.len} ${u}` },
        { name: 'Ray', formula: '1 Endpoint', substituted: 'Starts at O → ∞', answer: 'Infinite' },
        { name: 'Line', formula: '0 Endpoints', substituted: '← ∞ →', answer: 'Infinite' },
      ],
      steps: [
        `1. Point: sirf location dikhata hai, zero size.`,
        `2. Line Segment AB ki fixed length = ${p.len} ${u}.`,
        `3. Ray ek taraf endless badhti hai.`,
      ],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const s = p.len * 0.25;
      g.add(makeWireAndSolid(new THREE.CylinderGeometry(0.05, 0.05, s, 12), 0x5b5bff, 'Line Segment', `Length = ${p.len}`));
      const dot1 = makeWireAndSolid(new THREE.SphereGeometry(0.11, 16, 16), 0xaa88ff, 'Endpoint A', 'Point');
      dot1.position.y = s / 2;
      const dot2 = makeWireAndSolid(new THREE.SphereGeometry(0.11, 16, 16), 0xaa88ff, 'Endpoint B', 'Point');
      dot2.position.y = -s / 2;
      g.add(dot1, dot2);
      g.rotation.z = Math.PI / 2;
      return g;
    },
  },
  {
    id: 'angle-types',
    name: 'Angle Types (Acute to Reflex)',
    emoji: '📐',
    classes: [6, 7],
    category: 'Basic Elements',
    example: 'Ghadi ki suiyon ke beech ka angle: 90° Right angle, 180° Straight line.',
    is2D: true,
    params: [{ key: 'angle', label: 'Angle (deg)', min: 10, max: 350, step: 5, defaultValue: 60 }],
    formulas: (p) => {
      const deg = p.angle;
      const type =
        deg < 90 ? 'Acute Angle' : deg === 90 ? 'Right Angle' : deg < 180 ? 'Obtuse Angle' : deg === 180 ? 'Straight Angle' : 'Reflex Angle';
      return {
        rows: [
          { name: 'Angle Type', formula: 'θ classification', substituted: `${deg}°`, answer: type },
          { name: 'Complementary', formula: '90° − θ', substituted: `90° − ${deg}°`, answer: deg <= 90 ? `${90 - deg}°` : 'N/A (>90°)' },
          { name: 'Supplementary', formula: '180° − θ', substituted: `180° − ${deg}°`, answer: deg <= 180 ? `${180 - deg}°` : 'N/A (>180°)' },
        ],
        steps: [
          `Angle θ = ${deg}° -> Yeh ek ${type} hai.`,
          deg <= 90 ? `Complement = 90° - ${deg}° = ${90 - deg}°` : `Supplement / Reflex check: 360° - ${deg}° = ${360 - deg}°`,
        ],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const rad = (p.angle * Math.PI) / 180;
      const arm1 = makeWireAndSolid(new THREE.BoxGeometry(1.8, 0.08, 0.08), 0x5b5bff, 'Base Ray', '0°');
      arm1.position.x = 0.9;
      const arm2Pivot = new THREE.Group();
      const arm2 = makeWireAndSolid(new THREE.BoxGeometry(1.8, 0.08, 0.08), 0xaa88ff, 'Rotating Ray', `${p.angle}°`);
      arm2.position.x = 0.9;
      arm2Pivot.rotation.z = rad;
      arm2Pivot.add(arm2);
      const arcGeo = new THREE.RingGeometry(0.45, 0.55, 40, 1, 0, rad);
      const arc = makeWireAndSolid(arcGeo, 0xdcd0ff, 'Angle Arc', `${p.angle}°`);
      g.add(arm1, arm2Pivot, arc);
      return g;
    },
  },
  {
    id: 'transversal-parallel',
    name: 'Parallel Lines & Transversal',
    emoji: '🛤️',
    classes: [7, 9],
    category: 'Basic Elements',
    example: 'Railway track ki 2 parallel patriyaan aur unhe kaatti hui ek sadak (transversal).',
    is2D: true,
    params: [{ key: 'angle', label: 'Transversal Angle', min: 25, max: 155, step: 1, defaultValue: 65 }],
    formulas: (p) => {
      const a = p.angle;
      const b = 180 - a;
      return {
        rows: [
          { name: 'Corresponding Angles', formula: 'Equal (∠1 = ∠5)', substituted: `${a}°`, answer: `${a}°` },
          { name: 'Alternate Interior', formula: 'Equal (∠3 = ∠5)', substituted: `${a}°`, answer: `${a}°` },
          { name: 'Co-interior Sum', formula: '∠3 + ∠6 = 180°', substituted: `${a}° + ${b}°`, answer: '180°' },
          { name: 'Vertically Opposite', formula: 'Equal', substituted: `${a}° & ${b}°`, answer: `${a}° / ${b}°` },
        ],
        steps: [
          `Transversal angle = ${a}°, Linear pair = 180° - ${a}° = ${b}°`,
          `Corresponding aur Alternate interior angles barabar (${a}°) hote hain.`,
        ],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const l1 = makeWireAndSolid(new THREE.BoxGeometry(3.2, 0.06, 0.06), 0x5b5bff, 'Parallel Line l', 'l ∥ m');
      l1.position.y = 0.6;
      const l2 = makeWireAndSolid(new THREE.BoxGeometry(3.2, 0.06, 0.06), 0x5b5bff, 'Parallel Line m', 'l ∥ m');
      l2.position.y = -0.6;
      const t = makeWireAndSolid(new THREE.BoxGeometry(3.0, 0.06, 0.06), 0xaa88ff, 'Transversal t', `${p.angle}°`);
      t.rotation.z = (p.angle * Math.PI) / 180;
      g.add(l1, l2, t);
      return g;
    },
  },
  {
    id: 'angle-pairs',
    name: 'Linear Pair & Vertically Opposite',
    emoji: '✂️',
    classes: [7, 9],
    category: 'Basic Elements',
    example: 'Kainchi (scissors) ke do blades jab cross karte hain toh vertically opposite angles bante hain.',
    is2D: true,
    params: [{ key: 'angle', label: 'Acute Angle', min: 15, max: 85, step: 1, defaultValue: 55 }],
    formulas: (p) => ({
      rows: [
        { name: 'Linear Pair', formula: '∠1 + ∠2 = 180°', substituted: `${p.angle}° + ${180 - p.angle}°`, answer: '180°' },
        { name: 'Vertically Opposite', formula: '∠1 = ∠3', substituted: `${p.angle}°`, answer: `${p.angle}°` },
      ],
      steps: [`Ek straight line par Linear Pair ka sum hamesha 180° hota hai: ${p.angle}° + ${180 - p.angle}° = 180°.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const l1 = makeWireAndSolid(new THREE.BoxGeometry(3.0, 0.07, 0.07), 0x5b5bff, 'Line 1', '180°');
      const l2 = makeWireAndSolid(new THREE.BoxGeometry(3.0, 0.07, 0.07), 0xaa88ff, 'Line 2', `${p.angle}°`);
      l2.rotation.z = (p.angle * Math.PI) / 180;
      g.add(l1, l2);
      return g;
    },
  },

  // ---------- TRIANGLES ----------
  {
    id: 'tri-properties',
    name: 'Triangle (Scalene/Isosceles/Equilateral)',
    emoji: '🔺',
    classes: [6, 7, 9],
    category: 'Triangles',
    example: 'Samosa ya traffic warning sign board ek triangle shape hota hai.',
    is2D: true,
    params: [
      { key: 'a', label: 'Side a', min: 2, max: 10, step: 0.5, defaultValue: 5 },
      { key: 'b', label: 'Side b', min: 2, max: 10, step: 0.5, defaultValue: 5 },
      { key: 'c', label: 'Side c', min: 2, max: 10, step: 0.5, defaultValue: 5 },
    ],
    formulas: (p, _pi, u) => FORMULAS.triangle(p.a, p.b, p.c, u),
    build: (p) => buildFlatTriangleGroup(p.a, p.b, p.c),
  },
  {
    id: 'tri-heron',
    name: "Heron's Formula Triangle",
    emoji: '📐',
    classes: [9],
    category: 'Triangles',
    example: 'Khet ya zameen ka teen-kona hissa jiski teeno sides alag hon.',
    is2D: true,
    params: [
      { key: 'a', label: 'Side a', min: 3, max: 12, step: 1, defaultValue: 5 },
      { key: 'b', label: 'Side b', min: 3, max: 12, step: 1, defaultValue: 6 },
      { key: 'c', label: 'Side c', min: 3, max: 12, step: 1, defaultValue: 7 },
    ],
    formulas: (p, _pi, u) => FORMULAS.triangle(p.a, p.b, p.c, u),
    build: (p) => buildFlatTriangleGroup(p.a, p.b, p.c),
  },
  {
    id: 'tri-pythagoras',
    name: 'Pythagoras Theorem (a² + b² = c²)',
    emoji: '🧱',
    classes: [7, 10],
    category: 'Triangles',
    example: 'Deewar par lagi seedhi (ladder): zameen aur deewar 90° par hain.',
    is2D: true,
    params: [
      { key: 'a', label: 'Height a', min: 2, max: 8, step: 1, defaultValue: 3 },
      { key: 'b', label: 'Base b', min: 2, max: 8, step: 1, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => {
      const c = Math.hypot(p.a, p.b);
      return {
        rows: [
          { name: 'Hypotenuse (c)', formula: '√(a² + b²)', substituted: `√(${p.a}² + ${p.b}²)`, answer: `${fmt2(c)} ${u}` },
          { name: 'a² + b²', formula: `${p.a}² + ${p.b}²`, substituted: `${p.a * p.a} + ${p.b * p.b}`, answer: `${fmt2(c * c)} ${areaUnit(u)}` },
          { name: 'Area', formula: '½ × b × a', substituted: `½ × ${p.b} × ${p.a}`, answer: `${fmt2(0.5 * p.a * p.b)} ${areaUnit(u)}` },
        ],
        steps: [
          `Base b = ${p.b} ${u}, Height a = ${p.a} ${u}`,
          `1. a² + b² = ${p.a * p.a} + ${p.b * p.b} = ${p.a * p.a + p.b * p.b}`,
          `2. c = √${p.a * p.a + p.b * p.b} = ${fmt2(c)} ${u}`,
        ],
      };
    },
    build: (p) => buildFlatTriangleGroup(Math.hypot(p.a, p.b), p.a, p.b, true),
  },
  {
    id: 'tri-area',
    name: 'Triangle Area (½ × b × h)',
    emoji: '🏔️',
    classes: [7],
    category: 'Triangles',
    example: 'Ek tent ka front face jiska base aur height pata ho.',
    is2D: true,
    params: [
      { key: 'b', label: 'Base b', min: 2, max: 12, step: 0.5, defaultValue: 6 },
      { key: 'h', label: 'Height h', min: 2, max: 10, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Area', formula: '½ × b × h', substituted: `½ × ${p.b} × ${p.h}`, answer: `${fmt2(0.5 * p.b * p.h)} ${areaUnit(u)}` },
      ],
      steps: [`Area = ½ × ${p.b} × ${p.h} = ${fmt2(0.5 * p.b * p.h)} ${areaUnit(u)}`],
    }),
    build: (p) => buildFlatTriangleGroup(Math.hypot(p.b / 2, p.h), Math.hypot(p.b / 2, p.h), p.b),
  },
  {
    id: 'tri-congruence',
    name: 'Congruent Triangles (SSS/SAS/ASA/RHS)',
    emoji: '👯',
    classes: [7, 9],
    category: 'Triangles',
    example: 'Ek hi packet ke 2 triangular nacho chips — bilkul same size aur shape!',
    is2D: true,
    params: [{ key: 's', label: 'Side Scale', min: 2, max: 7, step: 0.5, defaultValue: 4 }],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Condition', formula: '△ABC ≅ △PQR', substituted: 'SSS / SAS / ASA / RHS', answer: 'Equal Area & Angles' },
        { name: 'Area Each', formula: '(√3/4)a²', substituted: `(√3/4)×${p.s}²`, answer: `${fmt2((Math.sqrt(3) / 4) * p.s * p.s)} ${areaUnit(u)}` },
      ],
      steps: [`Dono triangles bilkul congruent hain: sabhi corresponding sides (${p.s} ${u}) aur angles (60°) equal hain.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const t1 = buildFlatTriangleGroup(p.s, p.s, p.s);
      t1.position.x = -1.1;
      const t2 = buildFlatTriangleGroup(p.s, p.s, p.s);
      t2.position.x = 1.1;
      g.add(t1, t2);
      return g;
    },
  },
  {
    id: 'tri-similarity',
    name: 'Similar Triangles (AA / SSS / SAS)',
    emoji: '🔍',
    classes: [10],
    category: 'Triangles',
    example: 'Ek hi photo ka chhota passport print aur bada poster print.',
    is2D: true,
    params: [
      { key: 'a', label: 'Base Side', min: 2, max: 6, step: 0.5, defaultValue: 3 },
      { key: 'k', label: 'Scale Factor k', min: 1.2, max: 2.5, step: 0.1, defaultValue: 1.6 },
    ],
    formulas: (p) => ({
      rows: [
        { name: 'Side Ratio', formula: 'AB/PQ = k', substituted: `${p.a} : ${fmt2(p.a * p.k)}`, answer: `1 : ${p.k}` },
        { name: 'Area Ratio', formula: 'k²', substituted: `${p.k}²`, answer: `1 : ${fmt2(p.k * p.k)}` },
      ],
      steps: [`Scale factor k = ${p.k} -> Corresponding angles barabar hain, aur Area ratio = k² = ${fmt2(p.k * p.k)}.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const t1 = buildFlatTriangleGroup(p.a, p.a, p.a);
      t1.position.x = -1.2;
      const t2 = buildFlatTriangleGroup(p.a * p.k, p.a * p.k, p.a * p.k);
      t2.position.x = 1.1;
      g.add(t1, t2);
      return g;
    },
  },
  {
    id: 'tri-bpt',
    name: 'Basic Proportionality Theorem (Thales)',
    emoji: '📐',
    classes: [10],
    category: 'Triangles',
    example: 'Triangle ke beech base ke parallel ek line: dono sides ko same ratio me baant ti hai.',
    is2D: true,
    params: [{ key: 'r', label: 'Cut Ratio (AD/AB)', min: 0.2, max: 0.8, step: 0.05, defaultValue: 0.5 }],
    formulas: (p) => ({
      rows: [
        { name: 'AD / DB', formula: 'AE / EC', substituted: `${fmt2(p.r)} / ${fmt2(1 - p.r)}`, answer: fmt2(p.r / (1 - p.r)) },
      ],
      steps: [`Kyunki DE ∥ BC hai, Thales Theorem se AD/DB = AE/EC = ${fmt2(p.r / (1 - p.r))}.`],
    }),
    build: (p) => {
      const g = buildFlatTriangleGroup(6, 6, 6);
      const line = makeWireAndSolid(new THREE.BoxGeometry(1.7 * p.r, 0.06, 0.06), 0xaa88ff, 'Parallel Line DE', `Ratio ${fmt2(p.r)}`);
      line.position.y = (1 - p.r * 2) * 0.6;
      g.add(line);
      return g;
    },
  },
  {
    id: 'tri-midpoint',
    name: 'Mid-point Theorem & Isosceles',
    emoji: '📍',
    classes: [9],
    category: 'Triangles',
    example: 'Do sides ke mid-points ko jodne wali line base ke parallel aur aadhi hoti hai.',
    is2D: true,
    params: [{ key: 'b', label: 'Base BC', min: 4, max: 12, step: 1, defaultValue: 8 }],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Mid-segment DE', formula: '½ × BC', substituted: `½ × ${p.b}`, answer: `${fmt2(p.b / 2)} ${u}` },
      ],
      steps: [`D aur E mid-points hain -> DE ∥ BC aur DE = ½ BC = ${fmt2(p.b / 2)} ${u}.`],
    }),
    build: (p) => {
      const g = buildFlatTriangleGroup(p.b * 0.8, p.b * 0.8, p.b);
      const mid = makeWireAndSolid(new THREE.BoxGeometry(p.b * 0.14, 0.07, 0.07), 0xdcd0ff, 'Mid-segment DE', `½ BC = ${p.b / 2}`);
      g.add(mid);
      return g;
    },
  },
  {
    id: 'tri-isosceles',
    name: 'Isosceles Triangle Theorem',
    emoji: '⛺',
    classes: [9],
    category: 'Triangles',
    example: 'Camping tent ya hanger: do barabar sides ke saamne wale angles bhi barabar.',
    is2D: true,
    params: [
      { key: 's', label: 'Equal Sides', min: 3, max: 9, step: 0.5, defaultValue: 6 },
      { key: 'b', label: 'Base', min: 2, max: 10, step: 0.5, defaultValue: 5 },
    ],
    formulas: (p, _pi, u) => FORMULAS.triangle(p.s, p.s, p.b, u),
    build: (p) => buildFlatTriangleGroup(p.s, p.s, p.b),
  },

  // ---------- QUADRILATERALS & POLYGONS ----------
  {
    id: 'quad-square',
    name: 'Square',
    emoji: '🟦',
    classes: [6, 7, 8],
    category: 'Quadrilaterals & Polygons',
    example: 'Chess board ya carrom board — chaaro sides aur chaaro angles (90°) barabar.',
    is2D: true,
    params: [{ key: 'a', label: 'Side a', min: 2, max: 12, step: 0.5, defaultValue: 5 }],
    formulas: (p, _pi, u) => FORMULAS.polygon(4, p.a, u),
    build: (p) => {
      const g = new THREE.Group();
      const s = p.a * 0.3;
      g.add(makeWireAndSolid(new THREE.PlaneGeometry(s, s), 0x5b5bff, 'Square', `${p.a} × ${p.a}`));
      return g;
    },
  },
  {
    id: 'quad-rectangle',
    name: 'Rectangle',
    emoji: '▬',
    classes: [6, 7, 8],
    category: 'Quadrilaterals & Polygons',
    example: 'Tumhari NCERT notebook ka page ya mobile screen.',
    is2D: true,
    params: [
      { key: 'l', label: 'Length l', min: 2, max: 12, step: 0.5, defaultValue: 7 },
      { key: 'b', label: 'Breadth b', min: 2, max: 10, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Area', formula: 'l × b', substituted: `${p.l} × ${p.b}`, answer: `${fmt2(p.l * p.b)} ${areaUnit(u)}` },
        { name: 'Perimeter', formula: '2(l + b)', substituted: `2(${p.l} + ${p.b})`, answer: `${fmt2(2 * (p.l + p.b))} ${u}` },
        { name: 'Diagonal', formula: '√(l² + b²)', substituted: `√(${p.l}² + ${p.b}²)`, answer: `${fmt2(Math.hypot(p.l, p.b))} ${u}` },
      ],
      steps: [`Area = ${p.l} × ${p.b} = ${fmt2(p.l * p.b)} ${areaUnit(u)}, Perimeter = ${fmt2(2 * (p.l + p.b))} ${u}.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.PlaneGeometry(p.l * 0.28, p.b * 0.28), 0x5b5bff, 'Rectangle', `${p.l} × ${p.b}`));
      return g;
    },
  },
  {
    id: 'quad-parallelogram',
    name: 'Parallelogram',
    emoji: '▱',
    classes: [7, 8, 9],
    category: 'Quadrilaterals & Polygons',
    example: 'Ek jhuka hua rectangle — opposite sides parallel aur equal hoti hain.',
    is2D: true,
    params: [
      { key: 'b', label: 'Base b', min: 3, max: 10, step: 0.5, defaultValue: 6 },
      { key: 'h', label: 'Height h', min: 2, max: 8, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Area', formula: 'Base × Height', substituted: `${p.b} × ${p.h}`, answer: `${fmt2(p.b * p.h)} ${areaUnit(u)}` },
      ],
      steps: [`Area = b × h = ${p.b} × ${p.h} = ${fmt2(p.b * p.h)} ${areaUnit(u)}.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const b = p.b * 0.28;
      const h = p.h * 0.28;
      const skew = 0.45;
      const sh = new THREE.Shape();
      sh.moveTo(-b / 2 - skew / 2, -h / 2);
      sh.lineTo(b / 2 - skew / 2, -h / 2);
      sh.lineTo(b / 2 + skew / 2, h / 2);
      sh.lineTo(-b / 2 + skew / 2, h / 2);
      sh.closePath();
      g.add(makeWireAndSolid(new THREE.ShapeGeometry(sh), 0x6366f1, 'Parallelogram', `Base ${p.b}, h ${p.h}`));
      return g;
    },
  },
  {
    id: 'quad-rhombus',
    name: 'Rhombus & Kite',
    emoji: '🔶',
    classes: [8],
    category: 'Quadrilaterals & Polygons',
    example: 'Patang (kite) ya barfi ka tukda — diagonals 90° par bisect karte hain.',
    is2D: true,
    params: [
      { key: 'd1', label: 'Diagonal d₁', min: 3, max: 12, step: 0.5, defaultValue: 8 },
      { key: 'd2', label: 'Diagonal d₂', min: 3, max: 12, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, _pi, u) => {
      const side = Math.hypot(p.d1 / 2, p.d2 / 2);
      return {
        rows: [
          { name: 'Area', formula: '½ × d₁ × d₂', substituted: `½ × ${p.d1} × ${p.d2}`, answer: `${fmt2(0.5 * p.d1 * p.d2)} ${areaUnit(u)}` },
          { name: 'Each Side', formula: '√((d₁/2)² + (d₂/2)²)', substituted: `√(${p.d1 / 2}² + ${p.d2 / 2}²)`, answer: `${fmt2(side)} ${u}` },
          { name: 'Perimeter', formula: '4 × side', substituted: `4 × ${fmt2(side)}`, answer: `${fmt2(4 * side)} ${u}` },
        ],
        steps: [`Area = ½ × ${p.d1} × ${p.d2} = ${fmt2(0.5 * p.d1 * p.d2)} ${areaUnit(u)}`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const x = p.d1 * 0.14;
      const y = p.d2 * 0.14;
      const sh = new THREE.Shape();
      sh.moveTo(0, y);
      sh.lineTo(x, 0);
      sh.lineTo(0, -y);
      sh.lineTo(-x, 0);
      sh.closePath();
      g.add(makeWireAndSolid(new THREE.ShapeGeometry(sh), 0xaa88ff, 'Rhombus', `d₁=${p.d1}, d₂=${p.d2}`));
      return g;
    },
  },
  {
    id: 'quad-trapezium',
    name: 'Trapezium',
    emoji: '⏢',
    classes: [8],
    category: 'Quadrilaterals & Polygons',
    example: 'Ek bridge ka side view ya table ka top jiski 2 sides parallel hon.',
    is2D: true,
    params: [
      { key: 'a', label: 'Parallel Side a', min: 2, max: 10, step: 0.5, defaultValue: 4 },
      { key: 'b', label: 'Parallel Side b', min: 3, max: 12, step: 0.5, defaultValue: 8 },
      { key: 'h', label: 'Height h', min: 2, max: 8, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => ({
      rows: [
        { name: 'Area', formula: '½ × (a + b) × h', substituted: `½ × (${p.a} + ${p.b}) × ${p.h}`, answer: `${fmt2(0.5 * (p.a + p.b) * p.h)} ${areaUnit(u)}` },
      ],
      steps: [`Area = ½ × (${p.a} + ${p.b}) × ${p.h} = ${fmt2(0.5 * (p.a + p.b) * p.h)} ${areaUnit(u)}.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const a = p.a * 0.14;
      const b = p.b * 0.14;
      const h = p.h * 0.14;
      const sh = new THREE.Shape();
      sh.moveTo(-b, -h);
      sh.lineTo(b, -h);
      sh.lineTo(a, h);
      sh.lineTo(-a, h);
      sh.closePath();
      g.add(makeWireAndSolid(new THREE.ShapeGeometry(sh), 0x5b5bff, 'Trapezium', `a=${p.a}, b=${p.b}, h=${p.h}`));
      return g;
    },
  },
  {
    id: 'polygon-regular',
    name: 'Regular Polygons (3 to 12 Sides)',
    emoji: '🛑',
    classes: [8],
    category: 'Quadrilaterals & Polygons',
    example: 'Madhumakkhi ka chhatta (Hexagon = 6 sides) ya Stop sign (Octagon = 8 sides).',
    is2D: true,
    params: [
      { key: 'n', label: 'Number of Sides n', min: 3, max: 12, step: 1, defaultValue: 6 },
      { key: 'a', label: 'Side Length a', min: 1, max: 8, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => FORMULAS.polygon(Math.round(p.n), p.a, u),
    build: (p) => {
      const g = new THREE.Group();
      const n = Math.round(p.n);
      const r = (p.a * 0.25) / (2 * Math.sin(Math.PI / n));
      g.add(makeWireAndSolid(new THREE.ShapeGeometry(regularPolygonShape(n, Math.min(1.6, r))), 0x7c3aed, `${n}-gon`, `Side ${p.a}`));
      return g;
    },
  },

  // ---------- CIRCLES ----------
  {
    id: 'circle-basic',
    name: 'Circle (Radius, Chord, Diameter)',
    emoji: '⭕',
    classes: [6, 7, 9],
    category: 'Circles',
    example: 'Cycle ka pahiya ya gol thali.',
    is2D: true,
    params: [{ key: 'r', label: 'Radius r', min: 1, max: 14, step: 0.5, defaultValue: 7 }],
    formulas: (p, piMode, u) => FORMULAS.circleSector(p.r, 360, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.CircleGeometry(p.r * 0.16, 48), 0x5b5bff, 'Circle', `r = ${p.r}`));
      return g;
    },
  },
  {
    id: 'circle-sector-segment',
    name: 'Sector, Arc & Segment of Circle',
    emoji: '🍕',
    classes: [10],
    category: 'Circles',
    example: 'Gol pizza ka ek slice = Sector; aur crust ke paas ka hissa = Segment.',
    is2D: true,
    params: [
      { key: 'r', label: 'Radius r', min: 2, max: 14, step: 0.5, defaultValue: 7 },
      { key: 'theta', label: 'Angle θ (deg)', min: 15, max: 330, step: 5, defaultValue: 60 },
    ],
    formulas: (p, piMode, u) => FORMULAS.circleSector(p.r, p.theta, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      const rad = (p.theta * Math.PI) / 180;
      const r = p.r * 0.16;
      const base = makeWireAndSolid(new THREE.RingGeometry(r * 0.96, r, 48), 0x3b82f6, 'Circle Boundary', `r = ${p.r}`);
      const sec = makeWireAndSolid(new THREE.CircleGeometry(r, 40, 0, rad), 0xaa88ff, 'Sector', `θ = ${p.theta}°`);
      sec.position.z = 0.01;
      g.add(base, sec);
      return g;
    },
  },
  {
    id: 'circle-theorems',
    name: 'Angle at Centre = 2 × Circumference',
    emoji: '🎯',
    classes: [9],
    category: 'Circles',
    example: 'Ek hi chord se centre par bana angle circumference wale angle ka double hota hai.',
    is2D: true,
    params: [{ key: 'ang', label: 'Circumference Angle', min: 20, max: 85, step: 5, defaultValue: 45 }],
    formulas: (p) => ({
      rows: [
        { name: 'Angle at Circumference', formula: 'θ', substituted: `${p.ang}°`, answer: `${p.ang}°` },
        { name: 'Angle at Centre', formula: '2θ', substituted: `2 × ${p.ang}°`, answer: `${2 * p.ang}°` },
      ],
      steps: [`Theorem: Angle subtended at centre = 2 × ${p.ang}° = ${2 * p.ang}°.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.RingGeometry(1.15, 1.2, 48), 0x5b5bff, 'Circle', `2θ = ${2 * p.ang}°`));
      const c = makeWireAndSolid(new THREE.CircleGeometry(0.4, 24, 0, ((2 * p.ang) * Math.PI) / 180), 0xaa88ff, 'Centre Angle', `${2 * p.ang}°`);
      g.add(c);
      return g;
    },
  },
  {
    id: 'circle-cyclic',
    name: 'Cyclic Quadrilateral',
    emoji: '💠',
    classes: [9],
    category: 'Circles',
    example: 'Circle ke andar chaar points se bana quad: opposite angles ka sum = 180°.',
    is2D: true,
    params: [{ key: 'angA', label: 'Angle ∠A', min: 40, max: 140, step: 5, defaultValue: 80 }],
    formulas: (p) => ({
      rows: [
        { name: 'Opposite Angle ∠C', formula: '180° − ∠A', substituted: `180° − ${p.angA}°`, answer: `${180 - p.angA}°` },
      ],
      steps: [`Cyclic quadrilateral me ∠A + ∠C = 180° -> ∠C = ${180 - p.angA}°.`],
    }),
    build: () => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.RingGeometry(1.15, 1.2, 48), 0x5b5bff, 'Circumcircle', 'Opposite Sum = 180°'));
      const sh = regularPolygonShape(4, 1.15);
      g.add(makeWireAndSolid(new THREE.ShapeGeometry(sh), 0x7c3aed, 'Cyclic Quad', '∠A + ∠C = 180°'));
      return g;
    },
  },
  {
    id: 'circle-tangent',
    name: 'Tangents to a Circle',
    emoji: '📐',
    classes: [10],
    category: 'Circles',
    example: 'Zameen par chalta hua pahiya: road pahiye ko ek hi point par touch (tangent) karti hai.',
    is2D: true,
    params: [
      { key: 'r', label: 'Radius r', min: 2, max: 8, step: 0.5, defaultValue: 3 },
      { key: 'd', label: 'Distance OP', min: 4, max: 15, step: 0.5, defaultValue: 5 },
    ],
    formulas: (p, _pi, u) => {
      const dist = Math.max(p.r + 0.5, p.d);
      const tLen = Math.sqrt(dist * dist - p.r * p.r);
      return {
        rows: [
          { name: 'Tangent Length PT', formula: '√(OP² − r²)', substituted: `√(${dist}² − ${p.r}²)`, answer: `${fmt2(tLen)} ${u}` },
          { name: 'Radius ⊥ Tangent', formula: '∠OTP', substituted: '90°', answer: '90° ✅' },
        ],
        steps: [`Pythagoras se PT = √(${dist}² - ${p.r}²) = ${fmt2(tLen)} ${u}.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const r = p.r * 0.18;
      g.add(makeWireAndSolid(new THREE.CircleGeometry(r, 40), 0x5b5bff, 'Circle', `r = ${p.r}`));
      const tanLine = makeWireAndSolid(new THREE.BoxGeometry(2.6, 0.06, 0.06), 0xaa88ff, 'Tangent Line', '∠OTP = 90°');
      tanLine.position.y = -r;
      g.add(tanLine);
      return g;
    },
  },
  {
    id: 'circle-annulus',
    name: 'Concentric Circles (Annulus Ring)',
    emoji: '🍩',
    classes: [7, 10],
    category: 'Circles',
    example: 'Gol running track ya CD/DVD disc ka beech wala chhalla.',
    is2D: true,
    params: [
      { key: 'R', label: 'Outer Radius R', min: 3, max: 12, step: 0.5, defaultValue: 7 },
      { key: 'r', label: 'Inner Radius r', min: 1, max: 10, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, piMode, u) => {
      const pi = getPiValue(piMode);
      const R = Math.max(p.R, p.r);
      const r = Math.min(p.R, p.r);
      const area = pi * (R * R - r * r);
      return {
        rows: [
          { name: 'Ring Area', formula: 'π(R² − r²)', substituted: `${fmt2(pi)}(${R}² − ${r}²)`, answer: `${fmt2(area)} ${areaUnit(u)}` },
          { name: 'Track Width', formula: 'R − r', substituted: `${R} − ${r}`, answer: `${fmt2(R - r)} ${u}` },
        ],
        steps: [`Ring Area = π(R² - r²) = ${fmt2(area)} ${areaUnit(u)}.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const R = Math.max(p.R, p.r) * 0.14;
      const r = Math.min(p.R, p.r) * 0.14;
      g.add(makeWireAndSolid(new THREE.RingGeometry(r, R, 48), 0x5b5bff, 'Annulus Ring', `R=${p.R}, r=${p.r}`));
      return g;
    },
  },

  // ---------- SOLIDS ----------
  {
    id: 'solid-cube',
    name: 'Cube',
    emoji: '🧊',
    classes: [7, 8, 9, 10],
    category: 'Solids',
    example: "Rubik's cube, ludo ka dice ya baraf ka tukda.",
    hasNet: true,
    hasSection: true,
    params: [{ key: 'a', label: 'Side a', min: 1, max: 10, step: 0.5, defaultValue: 3 }],
    formulas: (p, _pi, u) => FORMULAS.cube(p.a, u),
    build: (p, { netOpen }) => buildUnfoldingCube(p.a, netOpen),
  },
  {
    id: 'solid-cuboid',
    name: 'Cuboid',
    emoji: '📦',
    classes: [7, 8, 9, 10],
    category: 'Solids',
    example: 'Eent (brick), kitab ya pencil box.',
    hasSection: true,
    params: [
      { key: 'l', label: 'Length l', min: 1, max: 10, step: 0.5, defaultValue: 5 },
      { key: 'b', label: 'Breadth b', min: 1, max: 10, step: 0.5, defaultValue: 4 },
      { key: 'h', label: 'Height h', min: 1, max: 10, step: 0.5, defaultValue: 3 },
    ],
    formulas: (p, _pi, u) => FORMULAS.cuboid(p.l, p.b, p.h, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.BoxGeometry(p.l * 0.25, p.h * 0.25, p.b * 0.25), 0x5b5bff, 'Cuboid', `${p.l}×${p.b}×${p.h}`));
      return g;
    },
  },
  {
    id: 'solid-cylinder',
    name: 'Right Circular Cylinder',
    emoji: '🥫',
    classes: [8, 9, 10],
    category: 'Solids',
    example: 'Cold drink can, gas cylinder ya paani ki tanki.',
    hasNet: true,
    hasSection: true,
    compareTargetId: 'solid-cone',
    params: [
      { key: 'r', label: 'Radius r', min: 1, max: 12, step: 0.5, defaultValue: 7 },
      { key: 'h', label: 'Height h', min: 1, max: 15, step: 0.5, defaultValue: 10 },
    ],
    formulas: (p, piMode, u) => FORMULAS.cylinder(p.r, p.h, piMode, u),
    build: (p, { netOpen }) => {
      const g = new THREE.Group();
      const r = p.r * 0.12;
      const h = p.h * 0.16;
      if (netOpen > 0.05) {
        const w = 2 * Math.PI * r * netOpen + r * 2 * (1 - netOpen);
        const sheet = makeWireAndSolid(new THREE.PlaneGeometry(w, h), 0x5b5bff, 'Unrolled CSA Sheet', `2πrh`);
        const top = makeWireAndSolid(new THREE.CircleGeometry(r, 32), 0xaa88ff, 'Top Circle', `πr²`);
        top.position.y = h / 2 + r * 1.1;
        const bot = makeWireAndSolid(new THREE.CircleGeometry(r, 32), 0xaa88ff, 'Bottom Circle', `πr²`);
        bot.position.y = -h / 2 - r * 1.1;
        g.add(sheet, top, bot);
      } else {
        g.add(makeWireAndSolid(new THREE.CylinderGeometry(r, r, h, 36), 0x5b5bff, 'Cylinder', `r=${p.r}, h=${p.h}`));
      }
      return g;
    },
  },
  {
    id: 'solid-hollow-cylinder',
    name: 'Hollow Cylinder (Pipe)',
    emoji: '⭕',
    classes: [8, 9, 10],
    category: 'Solids',
    example: 'Paani ka PVC pipe ya metal ka roll.',
    hasSection: true,
    params: [
      { key: 'R', label: 'Outer Radius R', min: 2, max: 12, step: 0.5, defaultValue: 6 },
      { key: 'r', label: 'Inner Radius r', min: 1, max: 10, step: 0.5, defaultValue: 4 },
      { key: 'h', label: 'Height h', min: 2, max: 14, step: 0.5, defaultValue: 8 },
    ],
    formulas: (p, piMode, u) => FORMULAS.hollowCylinder(p.R, p.r, p.h, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      const R = Math.max(p.R, p.r) * 0.14;
      const r = Math.min(p.R, p.r) * 0.14;
      const h = p.h * 0.16;
      const pts = [
        new THREE.Vector2(r, -h / 2),
        new THREE.Vector2(R, -h / 2),
        new THREE.Vector2(R, h / 2),
        new THREE.Vector2(r, h / 2),
        new THREE.Vector2(r, -h / 2),
      ];
      g.add(makeWireAndSolid(new THREE.LatheGeometry(pts, 36), 0x6366f1, 'Hollow Cylinder', `R=${p.R}, r=${p.r}`));
      return g;
    },
  },
  {
    id: 'solid-cone',
    name: 'Right Circular Cone',
    emoji: '🍦',
    classes: [9, 10],
    category: 'Solids',
    example: 'Ice-cream cone, birthday cap ya traffic cone.',
    hasSection: true,
    compareTargetId: 'solid-cylinder',
    params: [
      { key: 'r', label: 'Radius r', min: 1, max: 10, step: 0.5, defaultValue: 3 },
      { key: 'h', label: 'Height h', min: 1, max: 14, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, piMode, u) => FORMULAS.cone(p.r, p.h, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.ConeGeometry(p.r * 0.22, p.h * 0.22, 36), 0xaa88ff, 'Cone', `r=${p.r}, h=${p.h}`));
      return g;
    },
  },
  {
    id: 'solid-sphere',
    name: 'Sphere',
    emoji: '⚽',
    classes: [9, 10],
    category: 'Solids',
    example: 'Football, cricket ball ya planet Earth.',
    hasSection: true,
    params: [{ key: 'r', label: 'Radius r', min: 1, max: 10, step: 0.5, defaultValue: 5 }],
    formulas: (p, piMode, u) => FORMULAS.sphere(p.r, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.SphereGeometry(p.r * 0.2, 36, 24), 0x5b5bff, 'Sphere', `r = ${p.r}`));
      return g;
    },
  },
  {
    id: 'solid-hemisphere',
    name: 'Hemisphere',
    emoji: '🥣',
    classes: [9, 10],
    category: 'Solids',
    example: 'Katori (bowl) ya aadha kata hua tarbooz.',
    hasSection: true,
    compareTargetId: 'solid-cone',
    params: [{ key: 'r', label: 'Radius r', min: 1, max: 10, step: 0.5, defaultValue: 5 }],
    formulas: (p, piMode, u) => FORMULAS.hemisphere(p.r, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      const r = p.r * 0.2;
      g.add(makeWireAndSolid(new THREE.SphereGeometry(r, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0x5b5bff, 'Curved Dome', `2πr²`));
      const cap = makeWireAndSolid(new THREE.CircleGeometry(r, 36), 0xaa88ff, 'Flat Base', `πr²`);
      cap.rotation.x = Math.PI / 2;
      g.add(cap);
      return g;
    },
  },
  {
    id: 'solid-hollow-hemisphere',
    name: 'Hollow Hemisphere / Shell',
    emoji: '🥥',
    classes: [9, 10],
    category: 'Solids',
    example: 'Nariyal ka khol ya metal ka mota katora.',
    params: [
      { key: 'R', label: 'Outer Radius R', min: 2, max: 10, step: 0.5, defaultValue: 6 },
      { key: 'r', label: 'Inner Radius r', min: 1, max: 9, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p, piMode, u) => {
      const pi = getPiValue(piMode);
      const R = Math.max(p.R, p.r);
      const r = Math.min(p.R, p.r);
      const vol = (2 / 3) * pi * (R ** 3 - r ** 3);
      const tsa = 2 * pi * (R * R + r * r) + pi * (R * R - r * r);
      return {
        rows: [
          { name: 'Shell Volume', formula: '⅔π(R³ − r³)', substituted: `⅔π(${R}³ − ${r}³)`, answer: `${fmt2(vol)} ${volUnit(u)}` },
          { name: 'Total Surface Area', formula: '2π(R²+r²) + π(R²−r²)', substituted: `R=${R}, r=${r}`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        ],
        steps: [`Volume = ⅔π(${R}³ - ${r}³) = ${fmt2(vol)} ${volUnit(u)}`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const R = Math.max(p.R, p.r) * 0.2;
      const r = Math.min(p.R, p.r) * 0.2;
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * R));
      }
      for (let i = 12; i >= 0; i--) {
        const a = (i / 12) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      g.add(makeWireAndSolid(new THREE.LatheGeometry(pts, 32), 0x818cf8, 'Hollow Hemisphere', `R=${p.R}, r=${p.r}`));
      return g;
    },
  },
  {
    id: 'solid-frustum',
    name: 'Frustum of a Cone (Bucket)',
    emoji: '🪣',
    classes: [10],
    category: 'Solids',
    example: 'Paani ki balti (bucket) ya paper coffee cup.',
    hasSection: true,
    params: [
      { key: 'R', label: 'Top Radius R', min: 2, max: 10, step: 0.5, defaultValue: 6 },
      { key: 'r', label: 'Bottom Radius r', min: 1, max: 8, step: 0.5, defaultValue: 3 },
      { key: 'h', label: 'Height h', min: 2, max: 14, step: 0.5, defaultValue: 8 },
    ],
    formulas: (p, piMode, u) => FORMULAS.frustum(p.R, p.r, p.h, piMode, u),
    build: (p) => {
      const g = new THREE.Group();
      const R = p.R * 0.16;
      const r = p.r * 0.16;
      const h = p.h * 0.16;
      const pts = [
        new THREE.Vector2(0, -h / 2),
        new THREE.Vector2(r, -h / 2),
        new THREE.Vector2(R, h / 2),
        new THREE.Vector2(0, h / 2),
      ];
      g.add(makeWireAndSolid(new THREE.LatheGeometry(pts, 36), 0x5b5bff, 'Frustum', `R=${p.R}, r=${p.r}, h=${p.h}`));
      return g;
    },
  },
  {
    id: 'solid-prism-triangular',
    name: 'Triangular Prism',
    emoji: '⛺',
    classes: [7, 8],
    category: 'Solids',
    example: 'Glass prism ya Toblerone chocolate ka dabba.',
    hasSection: true,
    params: [
      { key: 'a', label: 'Base Side a', min: 2, max: 8, step: 0.5, defaultValue: 4 },
      { key: 'h', label: 'Length h', min: 2, max: 12, step: 0.5, defaultValue: 7 },
    ],
    formulas: (p, _pi, u) => FORMULAS.prism(3, p.a, p.h, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.CylinderGeometry(p.a * 0.2, p.a * 0.2, p.h * 0.2, 3), 0x5b5bff, 'Triangular Prism', `a=${p.a}, h=${p.h}`));
      return g;
    },
  },
  {
    id: 'solid-prism-pentagonal',
    name: 'Pentagonal & Hexagonal Prism',
    emoji: '🔩',
    classes: [7, 8],
    category: 'Solids',
    example: 'Bina chhili hui hexagonal pencil ya nut-bolt.',
    hasSection: true,
    params: [
      { key: 'n', label: 'Base Sides (5 or 6)', min: 5, max: 6, step: 1, defaultValue: 6 },
      { key: 'a', label: 'Base Side a', min: 1, max: 6, step: 0.5, defaultValue: 3 },
      { key: 'h', label: 'Height h', min: 2, max: 10, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, _pi, u) => FORMULAS.prism(Math.round(p.n), p.a, p.h, u),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.CylinderGeometry(p.a * 0.24, p.a * 0.24, p.h * 0.22, Math.round(p.n)), 0x7c3aed, `${Math.round(p.n)}-gonal Prism`, `a=${p.a}, h=${p.h}`));
      return g;
    },
  },
  {
    id: 'solid-pyramid-square',
    name: 'Square / Triangular Pyramid',
    emoji: '🔺',
    classes: [7, 8],
    category: 'Solids',
    example: 'Egypt ke famous pyramids.',
    hasSection: true,
    params: [
      { key: 'n', label: 'Base Sides (3..6)', min: 3, max: 6, step: 1, defaultValue: 4 },
      { key: 'a', label: 'Base Side a', min: 2, max: 8, step: 0.5, defaultValue: 4 },
      { key: 'h', label: 'Height h', min: 2, max: 10, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, _pi, u) => FORMULAS.pyramid(Math.round(p.n), p.a, p.h, u),
    build: (p) => {
      const g = new THREE.Group();
      const n = Math.round(p.n);
      const r = (p.a * 0.25) / (2 * Math.sin(Math.PI / n));
      g.add(makeWireAndSolid(buildPyramidGeometry(n, r, p.h * 0.25), 0xaa88ff, `${n}-sided Pyramid`, `a=${p.a}, h=${p.h}`));
      return g;
    },
  },

  // ---------- PLATONIC SOLIDS ----------
  {
    id: 'platonic-solids',
    name: '5 Platonic Solids (Euler V−E+F=2)',
    emoji: '💎',
    classes: [7, 8],
    category: 'Platonic Solids',
    example: 'Dungeons & Dragons ke regular dice (4, 6, 8, 12, 20 faces).',
    params: [{ key: 'type', label: 'Solid (1=Tetra,2=Hex,3=Octa,4=Dodeca,5=Icosa)', min: 1, max: 5, step: 1, defaultValue: 3 }],
    formulas: (p) => {
      const specs = [
        { name: 'Tetrahedron', V: 4, E: 6, F: 4 },
        { name: 'Hexahedron (Cube)', V: 8, E: 12, F: 6 },
        { name: 'Octahedron', V: 6, E: 12, F: 8 },
        { name: 'Dodecahedron', V: 20, E: 30, F: 12 },
        { name: 'Icosahedron', V: 12, E: 30, F: 20 },
      ];
      const s = specs[Math.round(p.type) - 1] || specs[0];
      return {
        rows: [
          { name: 'Platonic Solid', formula: 'Regular Polyhedron', substituted: s.name, answer: `${s.F} Faces` },
          { name: 'Vertices (V) / Edges (E) / Faces (F)', formula: 'V, E, F', substituted: `${s.V}, ${s.E}, ${s.F}`, answer: `${s.V} / ${s.E} / ${s.F}` },
          { name: 'Euler Formula', formula: 'V − E + F', substituted: `${s.V} − ${s.E} + ${s.F}`, answer: `${s.V - s.E + s.F} ✅` },
        ],
        steps: [`${s.name}: V=${s.V}, E=${s.E}, F=${s.F} -> V - E + F = ${s.V - s.E + s.F} = 2.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const t = Math.round(p.type);
      const geo =
        t === 1
          ? new THREE.TetrahedronGeometry(1.1)
          : t === 2
            ? new THREE.BoxGeometry(1.3, 1.3, 1.3)
            : t === 3
              ? new THREE.OctahedronGeometry(1.1)
              : t === 4
                ? new THREE.DodecahedronGeometry(1.05)
                : new THREE.IcosahedronGeometry(1.1);
      g.add(makeWireAndSolid(geo, 0xaa88ff, 'Platonic Solid', `Type ${t}`));
      return g;
    },
  },

  // ---------- COMBINATION & CONVERSION ----------
  {
    id: 'solid-combination',
    name: 'Combination Solid (Cone on Hemisphere)',
    emoji: '🎡',
    classes: [10],
    category: 'Combination & Conversion',
    example: 'Lattu (spinning top) ya ek khilona jisme cone hemisphere par tika hai.',
    params: [
      { key: 'r', label: 'Common Radius r', min: 1, max: 8, step: 0.5, defaultValue: 3.5 },
      { key: 'h', label: 'Cone Height h', min: 2, max: 12, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, piMode, u) => {
      const pi = getPiValue(piMode);
      const l = Math.sqrt(p.r * p.r + p.h * p.h);
      const tsa = pi * p.r * l + 2 * pi * p.r * p.r;
      const vol = (1 / 3) * pi * p.r * p.r * p.h + (2 / 3) * pi * p.r ** 3;
      return {
        rows: [
          { name: 'TSA (Outer)', formula: 'πrl + 2πr²', substituted: `Cone CSA + Hemi CSA`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
          { name: 'Total Volume', formula: '⅓πr²h + ⅔πr³', substituted: `Cone Vol + Hemi Vol`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        ],
        steps: [
          `1. Cone slant height l = √(${p.r}² + ${p.h}²) = ${fmt2(l)} ${u}`,
          `2. Total Surface Area = Cone CSA + Hemisphere CSA = ${fmt2(tsa)} ${areaUnit(u)}`,
          `3. Total Volume = ${fmt2(vol)} ${volUnit(u)}`,
        ],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const r = p.r * 0.2;
      const h = p.h * 0.2;
      const cone = makeWireAndSolid(new THREE.ConeGeometry(r, h, 36), 0xaa88ff, 'Top Cone', `r=${p.r}, h=${p.h}`);
      cone.position.y = h / 2;
      const hemi = makeWireAndSolid(new THREE.SphereGeometry(r, 36, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0x5b5bff, 'Bottom Hemisphere', `r=${p.r}`);
      g.add(cone, hemi);
      return g;
    },
  },
  {
    id: 'solid-capsule',
    name: 'Cylinder with Hemispherical Ends (Capsule)',
    emoji: '💊',
    classes: [10],
    category: 'Combination & Conversion',
    example: 'Dawai ka capsule ya gulab jamun!',
    params: [
      { key: 'r', label: 'Radius r', min: 1, max: 6, step: 0.5, defaultValue: 2 },
      { key: 'h', label: 'Cylinder Length h', min: 2, max: 12, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, piMode, u) => {
      const pi = getPiValue(piMode);
      const tsa = 2 * pi * p.r * p.h + 4 * pi * p.r * p.r;
      const vol = pi * p.r * p.r * p.h + (4 / 3) * pi * p.r ** 3;
      return {
        rows: [
          { name: 'Total Surface Area', formula: '2πrh + 4πr²', substituted: `Cyl CSA + Sphere SA`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
          { name: 'Total Volume', formula: 'πr²h + ⁴⁄₃πr³', substituted: `Cyl Vol + Sphere Vol`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        ],
        steps: [`Dono ends par 2 hemispheres milkar 1 pura sphere banate hain -> Vol = ${fmt2(vol)} ${volUnit(u)}.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.CapsuleGeometry(p.r * 0.22, p.h * 0.2, 16, 32), 0x5b5bff, 'Capsule', `r=${p.r}, h=${p.h}`));
      g.rotation.z = Math.PI / 2;
      return g;
    },
  },
  {
    id: 'solid-conversion',
    name: 'Melting & Recasting (Sphere → Cylinder)',
    emoji: '🔥',
    classes: [10],
    category: 'Combination & Conversion',
    example: 'Mitti ya metal ki ball ko pighla kar taar (wire/cylinder) banana — Volume same rehta hai!',
    params: [
      { key: 'rs', label: 'Sphere Radius r₁', min: 2, max: 8, step: 0.5, defaultValue: 4.2 },
      { key: 'rc', label: 'Cylinder Radius r₂', min: 1, max: 8, step: 0.5, defaultValue: 6 },
    ],
    formulas: (p, piMode, u) => {
      const pi = getPiValue(piMode);
      const vSphere = (4 / 3) * pi * p.rs ** 3;
      const hCyl = (4 * p.rs ** 3) / (3 * p.rc * p.rc);
      return {
        rows: [
          { name: 'Sphere Volume', formula: '⁴⁄₃πr₁³', substituted: `⁴⁄₃π(${p.rs})³`, answer: `${fmt2(vSphere)} ${volUnit(u)}` },
          { name: 'New Cylinder Height h', formula: '4r₁³ / (3r₂²)', substituted: `4(${p.rs})³ / (3×${p.rc}²)`, answer: `${fmt2(hCyl)} ${u}` },
          { name: 'Volume Equality', formula: 'V_sphere = V_cyl', substituted: `${fmt2(vSphere)} = ${fmt2(vSphere)}`, answer: 'Conserved ✅' },
        ],
        steps: [`Volume change nahi hota! ⁴⁄₃π(${p.rs})³ = π(${p.rc})²h -> h = ${fmt2(hCyl)} ${u}.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const s = makeWireAndSolid(new THREE.SphereGeometry(p.rs * 0.14, 28, 20), 0x5b5bff, 'Original Sphere', `r₁=${p.rs}`);
      s.position.x = -1.2;
      const hCyl = Math.min(3.0, Math.max(0.4, ((4 * p.rs ** 3) / (3 * p.rc * p.rc)) * 0.25));
      const c = makeWireAndSolid(new THREE.CylinderGeometry(p.rc * 0.14, p.rc * 0.14, hCyl, 28), 0xaa88ff, 'Recast Cylinder', `r₂=${p.rc}`);
      c.position.x = 1.2;
      g.add(s, c);
      return g;
    },
  },

  // ---------- VIEWS & BLOCK BUILDER ----------
  {
    id: 'views-blocks',
    name: '3D Block Builder (Top/Front/Side Views)',
    emoji: '🧱',
    classes: [7, 8],
    category: 'Views & Nets',
    example: 'Unit cubes ko jodkar alag-alag views (Top, Front, Side) samajhna.',
    params: [
      { key: 'x', label: 'Columns X', min: 1, max: 4, step: 1, defaultValue: 3 },
      { key: 'y', label: 'Height Y', min: 1, max: 4, step: 1, defaultValue: 2 },
      { key: 'z', label: 'Depth Z', min: 1, max: 4, step: 1, defaultValue: 2 },
    ],
    formulas: (p, _pi, u) => {
      const count = Math.round(p.x) * Math.round(p.y) * Math.round(p.z);
      return {
        rows: [
          { name: 'Total Unit Cubes', formula: 'X × Y × Z', substituted: `${Math.round(p.x)}×${Math.round(p.y)}×${Math.round(p.z)}`, answer: `${count} cubes` },
          { name: 'Top View Grid', formula: 'X × Z', substituted: `${Math.round(p.x)} × ${Math.round(p.z)}`, answer: `${Math.round(p.x * p.z)} squares` },
          { name: 'Front View Grid', formula: 'X × Y', substituted: `${Math.round(p.x)} × ${Math.round(p.y)}`, answer: `${Math.round(p.x * p.y)} squares` },
          { name: 'Volume', formula: 'count × 1³', substituted: `${count}`, answer: `${count} ${volUnit(u)}` },
        ],
        steps: [`Top se ${Math.round(p.x)}×${Math.round(p.z)}, Front se ${Math.round(p.x)}×${Math.round(p.y)}, Side se ${Math.round(p.z)}×${Math.round(p.y)} dikhta hai.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const nx = Math.round(p.x);
      const ny = Math.round(p.y);
      const nz = Math.round(p.z);
      const step = 0.48;
      for (let ix = 0; ix < nx; ix++) {
        for (let iy = 0; iy < ny; iy++) {
          for (let iz = 0; iz < nz; iz++) {
            const cube = makeWireAndSolid(
              new THREE.BoxGeometry(0.44, 0.44, 0.44),
              (ix + iy + iz) % 2 === 0 ? 0x5b5bff : 0xaa88ff,
              `Unit Cube (${ix + 1},${iy + 1},${iz + 1})`,
              '1×1×1',
            );
            cube.position.set(
              (ix - (nx - 1) / 2) * step,
              (iy - (ny - 1) / 2) * step,
              (iz - (nz - 1) / 2) * step,
            );
            g.add(cube);
          }
        }
      }
      return g;
    },
  },

  // ---------- TRANSFORMATIONS & SYMMETRY ----------
  {
    id: 'symmetry-line',
    name: 'Line Symmetry (Mirror Reflection)',
    emoji: '🦋',
    classes: [6, 7],
    category: 'Transformations',
    example: 'Titli (butterfly) ke pankh ya aaine (mirror) ke saamne tumhara chehra.',
    is2D: true,
    params: [{ key: 'mirrorX', label: 'Mirror Offset X', min: -1, max: 1, step: 0.1, defaultValue: 0 }],
    formulas: (p) => ({
      rows: [
        { name: 'Mirror Line', formula: 'x = c', substituted: `x = ${p.mirrorX}`, answer: 'Reflection Symmetry' },
      ],
      steps: [`Mirror line x = ${p.mirrorX} ke dono taraf har point equal distance par reflect hota hai.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const mirror = makeWireAndSolid(new THREE.BoxGeometry(0.05, 2.4, 0.05), 0xdcd0ff, 'Mirror Line', `x=${p.mirrorX}`);
      mirror.position.x = p.mirrorX;
      const left = makeWireAndSolid(new THREE.ShapeGeometry(regularPolygonShape(3, 0.55)), 0x5b5bff, 'Original Shape', 'Left');
      left.position.x = p.mirrorX - 0.8;
      const right = makeWireAndSolid(new THREE.ShapeGeometry(regularPolygonShape(3, 0.55)), 0xaa88ff, 'Reflected Shape', 'Right');
      right.position.x = p.mirrorX + 0.8;
      right.scale.x = -1;
      g.add(mirror, left, right);
      return g;
    },
  },
  {
    id: 'symmetry-rotational',
    name: 'Rotational Symmetry & Dilation',
    emoji: '❄️',
    classes: [6, 7],
    category: 'Transformations',
    example: 'Pankhe (ceiling fan) ke blades ya Ashok Chakra.',
    is2D: true,
    params: [
      { key: 'order', label: 'Order of Rotation', min: 2, max: 8, step: 1, defaultValue: 4 },
      { key: 'angle', label: 'Preview Rotation (deg)', min: 0, max: 360, step: 15, defaultValue: 0 },
    ],
    formulas: (p) => ({
      rows: [
        { name: 'Angle of Rotation', formula: '360° / order', substituted: `360° / ${Math.round(p.order)}`, answer: `${fmt2(360 / Math.round(p.order))}°` },
      ],
      steps: [`Order ${Math.round(p.order)} ka matlab hai 1 full turn (360°) me shape ${Math.round(p.order)} baar same dikhegi.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      const n = Math.round(p.order);
      for (let i = 0; i < n; i++) {
        const arm = makeWireAndSolid(new THREE.BoxGeometry(1.1, 0.18, 0.08), i === 0 ? 0xaa88ff : 0x5b5bff, `Blade ${i + 1}`, `${fmt2(360 / n)}°`);
        const a = (i / n) * Math.PI * 2 + (p.angle * Math.PI) / 180;
        arm.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0);
        arm.rotation.z = a;
        g.add(arm);
      }
      return g;
    },
  },

  // ---------- COORDINATE GEOMETRY ----------
  {
    id: 'coord-plane',
    name: 'Cartesian Plane & Quadrants',
    emoji: '📍',
    classes: [8, 9, 10],
    category: 'Coordinate Geometry',
    example: 'Google Maps par kisi jagah ka latitude-longitude ya graph paper.',
    is2D: true,
    params: [
      { key: 'x', label: 'Point x', min: -5, max: 5, step: 0.5, defaultValue: 3 },
      { key: 'y', label: 'Point y', min: -5, max: 5, step: 0.5, defaultValue: 4 },
    ],
    formulas: (p) => {
      const q =
        p.x > 0 && p.y > 0 ? 'Quadrant I (+, +)' : p.x < 0 && p.y > 0 ? 'Quadrant II (−, +)' : p.x < 0 && p.y < 0 ? 'Quadrant III (−, −)' : p.x > 0 && p.y < 0 ? 'Quadrant IV (+, −)' : 'On Axis';
      return {
        rows: [
          { name: 'Coordinates', formula: '(x, y)', substituted: `(${p.x}, ${p.y})`, answer: q },
          { name: 'Distance from Origin', formula: '√(x² + y²)', substituted: `√(${p.x}² + ${p.y}²)`, answer: fmt2(Math.hypot(p.x, p.y)) },
        ],
        steps: [`Point (${p.x}, ${p.y}) ${q} me hai, origin se doori = ${fmt2(Math.hypot(p.x, p.y))}.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.BoxGeometry(3.2, 0.04, 0.04), 0x64748b, 'X-Axis', 'y = 0'));
      g.add(makeWireAndSolid(new THREE.BoxGeometry(0.04, 3.2, 0.04), 0x64748b, 'Y-Axis', 'x = 0'));
      const pt = makeWireAndSolid(new THREE.SphereGeometry(0.14, 16, 16), 0xaa88ff, 'Point P', `(${p.x}, ${p.y})`);
      pt.position.set(p.x * 0.25, p.y * 0.25, 0.05);
      g.add(pt);
      return g;
    },
  },
  {
    id: 'coord-distance',
    name: 'Distance, Midpoint & Section Formula',
    emoji: '📏',
    classes: [10],
    category: 'Coordinate Geometry',
    example: 'Do shehron ke beech seedhi doori aur unke bilkul beech ka station.',
    is2D: true,
    params: [
      { key: 'x1', label: 'x₁', min: -4, max: 4, step: 1, defaultValue: -2 },
      { key: 'y1', label: 'y₁', min: -4, max: 4, step: 1, defaultValue: -1 },
      { key: 'x2', label: 'x₂', min: -4, max: 4, step: 1, defaultValue: 3 },
      { key: 'y2', label: 'y₂', min: -4, max: 4, step: 1, defaultValue: 3 },
    ],
    formulas: (p) => FORMULAS.coordinate(p.x1, p.y1, p.x2, p.y2),
    build: (p) => {
      const g = new THREE.Group();
      const s = 0.28;
      const p1 = new THREE.Vector3(p.x1 * s, p.y1 * s, 0);
      const p2 = new THREE.Vector3(p.x2 * s, p.y2 * s, 0);
      const s1 = makeWireAndSolid(new THREE.SphereGeometry(0.12, 16, 16), 0x5b5bff, 'Point A', `(${p.x1},${p.y1})`);
      s1.position.copy(p1);
      const s2 = makeWireAndSolid(new THREE.SphereGeometry(0.12, 16, 16), 0xaa88ff, 'Point B', `(${p.x2},${p.y2})`);
      s2.position.copy(p2);
      const mid = makeWireAndSolid(new THREE.SphereGeometry(0.1, 16, 16), 0x10b981, 'Midpoint', `(${(p.x1 + p.x2) / 2}, ${(p.y1 + p.y2) / 2})`);
      mid.position.copy(p1).add(p2).multiplyScalar(0.5);
      g.add(s1, s2, mid);
      return g;
    },
  },
  {
    id: 'coord-section',
    name: 'Section Formula (Ratio m : n)',
    emoji: '➗',
    classes: [10],
    category: 'Coordinate Geometry',
    example: 'Ek line segment ko m:n ratio me baantne wala point.',
    is2D: true,
    params: [
      { key: 'm', label: 'Ratio m', min: 1, max: 5, step: 1, defaultValue: 2 },
      { key: 'n', label: 'Ratio n', min: 1, max: 5, step: 1, defaultValue: 3 },
    ],
    formulas: (p) => FORMULAS.coordinate(-2, -2, 4, 4, p.m, p.n),
    build: (p) => {
      const g = new THREE.Group();
      const bar = makeWireAndSolid(new THREE.BoxGeometry(2.4, 0.06, 0.06), 0x5b5bff, 'Segment AB', `(-2,-2) to (4,4)`);
      bar.rotation.z = Math.PI / 4;
      const t = p.m / (p.m + p.n);
      const pt = makeWireAndSolid(new THREE.SphereGeometry(0.14, 16, 16), 0xaa88ff, 'Divider P', `m:n = ${p.m}:${p.n}`);
      pt.position.set((-0.8 + t * 1.6), (-0.8 + t * 1.6), 0.04);
      g.add(bar, pt);
      return g;
    },
  },
  {
    id: 'coord-line',
    name: 'Linear Equation Graph (ax + by = c)',
    emoji: '📈',
    classes: [9, 10],
    category: 'Coordinate Geometry',
    example: 'Har linear equation ek seedhi line banati hai.',
    is2D: true,
    params: [
      { key: 'm', label: 'Slope m', min: -3, max: 3, step: 0.5, defaultValue: 1 },
      { key: 'c', label: 'Intercept c', min: -3, max: 3, step: 0.5, defaultValue: 0.5 },
    ],
    formulas: (p) => ({
      rows: [
        { name: 'Equation', formula: 'y = mx + c', substituted: `y = ${p.m}x + ${p.c}`, answer: `Slope ${p.m}` },
      ],
      steps: [`Jab x=0 toh y=${p.c}; slope m = ${p.m}.`],
    }),
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.BoxGeometry(3.2, 0.03, 0.03), 0x64748b, 'X-Axis', 'y=0'));
      g.add(makeWireAndSolid(new THREE.BoxGeometry(0.03, 3.2, 0.03), 0x64748b, 'Y-Axis', 'x=0'));
      const line = makeWireAndSolid(new THREE.BoxGeometry(3.2, 0.07, 0.07), 0xaa88ff, 'Line', `y = ${p.m}x + ${p.c}`);
      line.position.y = p.c * 0.25;
      line.rotation.z = Math.atan(p.m);
      g.add(line);
      return g;
    },
  },

  // ---------- TRIGONOMETRY ----------
  {
    id: 'trig-right-triangle',
    name: 'Trigonometry Ratios (SOH CAH TOA)',
    emoji: '📐',
    classes: [10],
    category: 'Trigonometry',
    example: 'Right triangle ka angle badlo aur sin, cos, tan live dekho.',
    is2D: true,
    params: [
      { key: 'theta', label: 'Angle θ (deg)', min: 10, max: 80, step: 5, defaultValue: 30 },
      { key: 'adj', label: 'Base b', min: 2, max: 10, step: 1, defaultValue: 4 },
    ],
    formulas: (p, _pi, u) => FORMULAS.trigonometry(p.theta, p.adj, u),
    build: (p) => {
      const rad = (p.theta * Math.PI) / 180;
      const perp = p.adj * Math.tan(rad);
      const hyp = p.adj / Math.cos(rad);
      return buildFlatTriangleGroup(hyp, perp, p.adj);
    },
  },
  {
    id: 'trig-unit-circle',
    name: 'Unit Circle (cos θ, sin θ)',
    emoji: '🧭',
    classes: [10],
    category: 'Trigonometry',
    example: 'Radius = 1 wale circle par har point ke coordinates (cos θ, sin θ) hote hain.',
    is2D: true,
    params: [{ key: 'theta', label: 'Angle θ (deg)', min: 0, max: 360, step: 15, defaultValue: 45 }],
    formulas: (p) => {
      const rad = (p.theta * Math.PI) / 180;
      return {
        rows: [
          { name: 'cos θ (x-coord)', formula: 'cos(θ)', substituted: `cos(${p.theta}°)`, answer: fmt2(Math.cos(rad)) },
          { name: 'sin θ (y-coord)', formula: 'sin(θ)', substituted: `sin(${p.theta}°)`, answer: fmt2(Math.sin(rad)) },
        ],
        steps: [`Angle ${p.theta}° par point = (${fmt2(Math.cos(rad))}, ${fmt2(Math.sin(rad))}).`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      g.add(makeWireAndSolid(new THREE.RingGeometry(1.15, 1.2, 48), 0x5b5bff, 'Unit Circle', 'r = 1'));
      const rad = (p.theta * Math.PI) / 180;
      const pt = makeWireAndSolid(new THREE.SphereGeometry(0.12, 16, 16), 0xaa88ff, 'Point (cosθ, sinθ)', `${p.theta}°`);
      pt.position.set(Math.cos(rad) * 1.18, Math.sin(rad) * 1.18, 0.05);
      g.add(pt);
      return g;
    },
  },
  {
    id: 'trig-heights-distances',
    name: 'Heights & Distances (Elevation Tower)',
    emoji: '🗼',
    classes: [10],
    category: 'Trigonometry',
    example: 'Qutub Minar ke top ko neeche se dekhne par bana Angle of Elevation.',
    params: [
      { key: 'd', label: 'Distance from Tower (m)', min: 10, max: 100, step: 5, defaultValue: 30 },
      { key: 'theta', label: 'Angle of Elevation', min: 15, max: 75, step: 5, defaultValue: 60 },
    ],
    formulas: (p) => {
      const h = p.d * Math.tan((p.theta * Math.PI) / 180);
      return {
        rows: [
          { name: 'Tower Height (h)', formula: 'd × tan(θ)', substituted: `${p.d} × tan(${p.theta}°)`, answer: `${fmt2(h)} m` },
        ],
        steps: [`tan(${p.theta}°) = Height / ${p.d} -> Height = ${fmt2(h)} m.`],
      };
    },
    build: (p) => {
      const g = new THREE.Group();
      const h = Math.min(2.6, Math.max(0.5, p.d * Math.tan((p.theta * Math.PI) / 180) * 0.03));
      const tower = makeWireAndSolid(new THREE.BoxGeometry(0.35, h, 0.35), 0x5b5bff, 'Tower', `Height = ${fmt2(p.d * Math.tan((p.theta * Math.PI) / 180))} m`);
      tower.position.set(1.0, h / 2 - 0.8, 0);
      const observer = makeWireAndSolid(new THREE.SphereGeometry(0.16, 16, 16), 0xaa88ff, 'Observer', `Distance ${p.d} m`);
      observer.position.set(-1.1, -0.8, 0);
      g.add(tower, observer);
      return g;
    },
  },

  // ---------- CONSTRUCTIONS ----------
  {
    id: 'construction-bisect',
    name: 'Compass Constructions (Bisector & 60°/90°)',
    emoji: '🧭',
    classes: [6, 9, 10],
    category: 'Constructions',
    example: 'Compass aur scale se bina protractor ke 60°, 90° aur perpendicular bisector banana.',
    is2D: true,
    params: [{ key: 'step', label: 'Construction Step (1-4)', min: 1, max: 4, step: 1, defaultValue: 4 }],
    formulas: (p) => ({
      rows: [
        { name: 'Current Step', formula: 'Step 1 → 4', substituted: `Step ${Math.round(p.step)}`, answer: 'Perpendicular Bisector' },
      ],
      steps: [
        'Step 1: Line segment AB khincho.',
        'Step 2: A se aadhe se zyada radius lekar upar-neeche arcs lagao.',
        'Step 3: B se same radius ke arcs cut karo.',
        'Step 4: Dono intersections ko milao — 90° bisector tayyar!',
      ],
    }),
    build: (p, { stepProgress }) => {
      const g = new THREE.Group();
      const st = Math.max(Math.round(p.step), Math.ceil(stepProgress * 4));
      g.add(makeWireAndSolid(new THREE.BoxGeometry(2.4, 0.06, 0.06), 0x5b5bff, 'Base Segment AB', 'Step 1'));
      if (st >= 2) {
        const arc1 = makeWireAndSolid(new THREE.RingGeometry(1.4, 1.44, 32, 1, -0.8, 1.6), 0xaa88ff, 'Arc from A', 'Step 2');
        arc1.position.x = -1.2;
        g.add(arc1);
      }
      if (st >= 3) {
        const arc2 = makeWireAndSolid(new THREE.RingGeometry(1.4, 1.44, 32, 1, Math.PI - 0.8, 1.6), 0xaa88ff, 'Arc from B', 'Step 3');
        arc2.position.x = 1.2;
        g.add(arc2);
      }
      if (st >= 4) {
        g.add(makeWireAndSolid(new THREE.BoxGeometry(0.06, 2.2, 0.06), 0x10b981, 'Perpendicular Bisector', '90°'));
      }
      return g;
    },
  },
];

export function getFigureById(id: string): FigureDef {
  return FIGURES.find((f) => f.id === id) ?? FIGURES.find((f) => f.id === 'solid-cube')!;
}
