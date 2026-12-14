export type PiMode = 'symbol' | '3.14' | '22/7';
export type UnitMode = 'cm' | 'm' | 'mm';

export interface FormulaRow {
  name: string;
  formula: string;
  substituted: string;
  answer: string;
}

export interface FormulaBundle {
  rows: FormulaRow[];
  steps: string[];
  whatIfSummary?: string;
}

export function getPiValue(piMode: PiMode): number {
  if (piMode === '3.14') return 3.14;
  if (piMode === '22/7') return 22 / 7;
  return Math.PI;
}

export function getPiLabel(piMode: PiMode): string {
  if (piMode === '3.14') return '3.14';
  if (piMode === '22/7') return '22/7';
  return 'π';
}

export function r2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function fmt2(n: number): string {
  const v = r2(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
}

export function areaUnit(u: UnitMode): string {
  return `${u}²`;
}
export function volUnit(u: UnitMode): string {
  return `${u}³`;
}

export const FORMULAS = {
  // 1. Cube
  cube(a: number, u: UnitMode = 'cm'): FormulaBundle {
    const faceArea = a * a;
    const lsa = 4 * a * a;
    const tsa = 6 * a * a;
    const vol = a * a * a;
    const diag = Math.sqrt(3) * a;
    return {
      rows: [
        { name: 'Volume', formula: 'a³', substituted: `${a}³`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'TSA (Total Surface Area)', formula: '6a²', substituted: `6 × ${a}²`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'LSA (4 Walls)', formula: '4a²', substituted: `4 × ${a}²`, answer: `${fmt2(lsa)} ${areaUnit(u)}` },
        { name: 'Body Diagonal', formula: '√3 × a', substituted: `1.732 × ${a}`, answer: `${fmt2(diag)} ${u}` },
        { name: 'Euler Check (V − E + F)', formula: '8 − 12 + 6', substituted: '8 − 12 + 6', answer: '2 ✅' },
      ],
      steps: [
        `Side a = ${a} ${u}`,
        `1. Ek face ka area = a² = ${a} × ${a} = ${fmt2(faceArea)} ${areaUnit(u)}`,
        `2. TSA = 6 × ${fmt2(faceArea)} = ${fmt2(tsa)} ${areaUnit(u)}`,
        `3. Volume = a³ = ${a} × ${a} × ${a} = ${fmt2(vol)} ${volUnit(u)}`,
      ],
      whatIfSummary: `Agar side a ko double (${2 * a} ${u}) karein: TSA 4× (${fmt2(4 * tsa)} ${areaUnit(u)}, +300%) aur Volume 8× (${fmt2(8 * vol)} ${volUnit(u)}, +700%) ho jayega!`,
    };
  },

  // 2. Cuboid
  cuboid(l: number, b: number, h: number, u: UnitMode = 'cm'): FormulaBundle {
    const vol = l * b * h;
    const lsa = 2 * h * (l + b);
    const tsa = 2 * (l * b + b * h + h * l);
    const diag = Math.sqrt(l * l + b * b + h * h);
    return {
      rows: [
        { name: 'Volume', formula: 'l × b × h', substituted: `${l} × ${b} × ${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'TSA', formula: '2(lb + bh + hl)', substituted: `2(${l}×${b} + ${b}×${h} + ${h}×${l})`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'LSA (4 Walls)', formula: '2h(l + b)', substituted: `2×${h}×(${l}+${b})`, answer: `${fmt2(lsa)} ${areaUnit(u)}` },
        { name: 'Space Diagonal', formula: '√(l² + b² + h²)', substituted: `√(${l}² + ${b}² + ${h}²)`, answer: `${fmt2(diag)} ${u}` },
        { name: 'Euler Check (V − E + F)', formula: '8 − 12 + 6', substituted: '8 − 12 + 6', answer: '2 ✅' },
      ],
      steps: [
        `Dimensions: l=${l}, b=${b}, h=${h} ${u}`,
        `1. Volume = l × b × h = ${l} × ${b} × ${h} = ${fmt2(vol)} ${volUnit(u)}`,
        `2. TSA = 2(${fmt2(l * b)} + ${fmt2(b * h)} + ${fmt2(h * l)}) = ${fmt2(tsa)} ${areaUnit(u)}`,
      ],
      whatIfSummary: `Agar l, b, h sab double karein: TSA +300% aur Volume +700% badhta hai.`,
    };
  },

  // 3. Cylinder
  cylinder(r: number, h: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const csa = 2 * pi * r * h;
    const tsa = 2 * pi * r * (r + h);
    const vol = pi * r * r * h;
    return {
      rows: [
        { name: 'CSA (Curved Surface)', formula: '2πrh', substituted: `2 × ${piSym} × ${r} × ${h}`, answer: `${fmt2(csa)} ${areaUnit(u)}` },
        { name: 'TSA (Total Surface)', formula: '2πr(r + h)', substituted: `2 × ${piSym} × ${r} × (${r} + ${h})`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: 'πr²h', substituted: `${piSym} × ${r}² × ${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'Base Circumference', formula: '2πr', substituted: `2 × ${piSym} × ${r}`, answer: `${fmt2(2 * pi * r)} ${u}` },
      ],
      steps: [
        `Radius r = ${r} ${u}, Height h = ${h} ${u}, π = ${piSym}`,
        `1. CSA = 2 × ${piSym} × ${r} × ${h} = ${fmt2(csa)} ${areaUnit(u)}`,
        `2. TSA = 2 × ${piSym} × ${r} × (${r}+${h}) = ${fmt2(tsa)} ${areaUnit(u)}`,
        `3. Volume = ${piSym} × ${r}² × ${h} = ${fmt2(vol)} ${volUnit(u)}`,
      ],
      whatIfSummary: `Radius r double karne par Volume 4× (+300%) aur CSA 2× (+100%) ho jata hai!`,
    };
  },

  // 4. Cone
  cone(r: number, h: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const l = Math.sqrt(r * r + h * h);
    const csa = pi * r * l;
    const tsa = pi * r * (r + l);
    const vol = (1 / 3) * pi * r * r * h;
    return {
      rows: [
        { name: 'Slant Height (l)', formula: '√(r² + h²)', substituted: `√(${r}² + ${h}²)`, answer: `${fmt2(l)} ${u}` },
        { name: 'CSA', formula: 'πrl', substituted: `${piSym} × ${r} × ${fmt2(l)}`, answer: `${fmt2(csa)} ${areaUnit(u)}` },
        { name: 'TSA', formula: 'πr(r + l)', substituted: `${piSym} × ${r} × (${r} + ${fmt2(l)})`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: '⅓πr²h', substituted: `(1/3) × ${piSym} × ${r}² × ${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
      ],
      steps: [
        `Radius r = ${r} ${u}, Height h = ${h} ${u}`,
        `1. Slant height l = √(${r}² + ${h}²) = ${fmt2(l)} ${u}`,
        `2. CSA = ${piSym} × ${r} × ${fmt2(l)} = ${fmt2(csa)} ${areaUnit(u)}`,
        `3. Volume = (1/3) × ${piSym} × ${r}² × ${h} = ${fmt2(vol)} ${volUnit(u)}`,
      ],
      whatIfSummary: `Same r aur h wale cylinder ka volume cone ke volume ka 3 guna hota hai!`,
    };
  },

  // 5. Sphere & Hemisphere
  sphere(r: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const sa = 4 * pi * r * r;
    const vol = (4 / 3) * pi * r * r * r;
    return {
      rows: [
        { name: 'Surface Area', formula: '4πr²', substituted: `4 × ${piSym} × ${r}²`, answer: `${fmt2(sa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: '⁴⁄₃πr³', substituted: `(4/3) × ${piSym} × ${r}³`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'Diameter', formula: '2r', substituted: `2 × ${r}`, answer: `${fmt2(2 * r)} ${u}` },
      ],
      steps: [
        `Radius r = ${r} ${u}`,
        `1. Surface Area = 4 × ${piSym} × ${r}² = ${fmt2(sa)} ${areaUnit(u)}`,
        `2. Volume = (4/3) × ${piSym} × ${r}³ = ${fmt2(vol)} ${volUnit(u)}`,
      ],
      whatIfSummary: `Radius double karne par Surface Area 4× (+300%) aur Volume 8× (+700%) ho jata hai!`,
    };
  },

  hemisphere(r: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const csa = 2 * pi * r * r;
    const tsa = 3 * pi * r * r;
    const vol = (2 / 3) * pi * r * r * r;
    return {
      rows: [
        { name: 'CSA', formula: '2πr²', substituted: `2 × ${piSym} × ${r}²`, answer: `${fmt2(csa)} ${areaUnit(u)}` },
        { name: 'TSA', formula: '3πr²', substituted: `3 × ${piSym} × ${r}²`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: '⅔πr³', substituted: `(2/3) × ${piSym} × ${r}³`, answer: `${fmt2(vol)} ${volUnit(u)}` },
      ],
      steps: [
        `Radius r = ${r} ${u}`,
        `1. CSA = 2 × ${piSym} × ${r}² = ${fmt2(csa)} ${areaUnit(u)}`,
        `2. TSA = CSA + Top Circle = 3 × ${piSym} × ${r}² = ${fmt2(tsa)} ${areaUnit(u)}`,
        `3. Volume = (2/3) × ${piSym} × ${r}³ = ${fmt2(vol)} ${volUnit(u)}`,
      ],
    };
  },

  // 6. Frustum of a cone
  frustum(R: number, r: number, h: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const l = Math.sqrt(h * h + (R - r) * (R - r));
    const csa = pi * (R + r) * l;
    const tsa = csa + pi * (R * R + r * r);
    const vol = (1 / 3) * pi * h * (R * R + R * r + r * r);
    return {
      rows: [
        { name: 'Slant Height (l)', formula: '√(h² + (R−r)²)', substituted: `√(${h}² + (${R}−${r})²)`, answer: `${fmt2(l)} ${u}` },
        { name: 'CSA', formula: 'π(R + r)l', substituted: `${piSym}(${R}+${r})×${fmt2(l)}`, answer: `${fmt2(csa)} ${areaUnit(u)}` },
        { name: 'TSA', formula: 'π(R+r)l + π(R²+r²)', substituted: `${fmt2(csa)} + ${piSym}(${R}²+${r}²)`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: '⅓πh(R²+Rr+r²)', substituted: `⅓×${piSym}×${h}×(${R}²+${R}×${r}+${r}²)`, answer: `${fmt2(vol)} ${volUnit(u)}` },
      ],
      steps: [
        `R = ${R} ${u}, r = ${r} ${u}, h = ${h} ${u}`,
        `1. l = √(${h}² + (${R}-${r})²) = ${fmt2(l)} ${u}`,
        `2. Volume = ⅓πh(R² + Rr + r²) = ${fmt2(vol)} ${volUnit(u)}`,
      ],
    };
  },

  // 7. Hollow cylinder
  hollowCylinder(R: number, r: number, h: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const outerR = Math.max(R, r);
    const innerR = Math.min(R, r);
    const vol = pi * (outerR * outerR - innerR * innerR) * h;
    const tsa = 2 * pi * (outerR + innerR) * h + 2 * pi * (outerR * outerR - innerR * innerR);
    return {
      rows: [
        { name: 'Volume of Material', formula: 'π(R² − r²)h', substituted: `${piSym}(${outerR}²−${innerR}²)×${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'Total Surface Area', formula: '2π(R+r)h + 2π(R²−r²)', substituted: `2${piSym}(${outerR}+${innerR})${h}+...`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Thickness', formula: 'R − r', substituted: `${outerR} − ${innerR}`, answer: `${fmt2(outerR - innerR)} ${u}` },
      ],
      steps: [
        `Outer R = ${outerR} ${u}, Inner r = ${innerR} ${u}, h = ${h} ${u}`,
        `1. Volume = ${piSym} × (${outerR}² - ${innerR}²) × ${h} = ${fmt2(vol)} ${volUnit(u)}`,
      ],
    };
  },

  // 8. Regular Prism & Regular Pyramid
  prism(sides: number, a: number, h: number, u: UnitMode = 'cm'): FormulaBundle {
    const baseArea = (sides * a * a) / (4 * Math.tan(Math.PI / sides));
    const perim = sides * a;
    const lsa = perim * h;
    const tsa = lsa + 2 * baseArea;
    const vol = baseArea * h;
    const V = sides * 2;
    const E = sides * 3;
    const F = sides + 2;
    return {
      rows: [
        { name: 'Base Area', formula: 'n·a² / (4 tan(π/n))', substituted: `${sides}×${a}² / (4 tan(π/${sides}))`, answer: `${fmt2(baseArea)} ${areaUnit(u)}` },
        { name: 'LSA', formula: 'Perimeter × h', substituted: `${fmt2(perim)} × ${h}`, answer: `${fmt2(lsa)} ${areaUnit(u)}` },
        { name: 'TSA', formula: 'LSA + 2×Base', substituted: `${fmt2(lsa)} + 2×${fmt2(baseArea)}`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: 'Base Area × h', substituted: `${fmt2(baseArea)} × ${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'Euler Check (V − E + F)', formula: `${V} − ${E} + ${F}`, substituted: `${V} − ${E} + ${F}`, answer: `${V - E + F} ✅` },
      ],
      steps: [
        `${sides}-sided Regular Prism: side a=${a} ${u}, height h=${h} ${u}`,
        `1. Base Area = ${fmt2(baseArea)} ${areaUnit(u)}`,
        `2. Volume = Base Area × h = ${fmt2(vol)} ${volUnit(u)}`,
      ],
    };
  },

  pyramid(sides: number, a: number, h: number, u: UnitMode = 'cm'): FormulaBundle {
    const baseArea = (sides * a * a) / (4 * Math.tan(Math.PI / sides));
    const apothem = a / (2 * Math.tan(Math.PI / sides));
    const slant = Math.sqrt(h * h + apothem * apothem);
    const lsa = 0.5 * (sides * a) * slant;
    const tsa = lsa + baseArea;
    const vol = (1 / 3) * baseArea * h;
    const V = sides + 1;
    const E = sides * 2;
    const F = sides + 1;
    return {
      rows: [
        { name: 'Slant Height', formula: '√(h² + apothem²)', substituted: `√(${h}² + ${fmt2(apothem)}²)`, answer: `${fmt2(slant)} ${u}` },
        { name: 'LSA', formula: '½ × Perimeter × l', substituted: `½ × ${fmt2(sides * a)} × ${fmt2(slant)}`, answer: `${fmt2(lsa)} ${areaUnit(u)}` },
        { name: 'TSA', formula: 'LSA + Base Area', substituted: `${fmt2(lsa)} + ${fmt2(baseArea)}`, answer: `${fmt2(tsa)} ${areaUnit(u)}` },
        { name: 'Volume', formula: '⅓ × Base Area × h', substituted: `⅓ × ${fmt2(baseArea)} × ${h}`, answer: `${fmt2(vol)} ${volUnit(u)}` },
        { name: 'Euler Check (V − E + F)', formula: `${V} − ${E} + ${F}`, substituted: `${V} − ${E} + ${F}`, answer: `${V - E + F} ✅` },
      ],
      steps: [
        `${sides}-sided Regular Pyramid: base side a=${a} ${u}, height h=${h} ${u}`,
        `1. Base Area = ${fmt2(baseArea)} ${areaUnit(u)}`,
        `2. Volume = ⅓ × Base Area × h = ${fmt2(vol)} ${volUnit(u)}`,
      ],
    };
  },

  // 9. Triangle (Heron's + properties)
  triangle(a: number, b: number, c: number, u: UnitMode = 'cm'): FormulaBundle {
    const valid = a + b > c && b + c > a && c + a > b;
    const s = (a + b + c) / 2;
    const area = valid ? Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c))) : 0;
    const perim = a + b + c;
    const cosA = valid ? (b * b + c * c - a * a) / (2 * b * c) : 1;
    const cosB = valid ? (a * a + c * c - b * b) / (2 * a * c) : 1;
    const A = (Math.acos(Math.max(-1, Math.min(1, cosA))) * 180) / Math.PI;
    const B = (Math.acos(Math.max(-1, Math.min(1, cosB))) * 180) / Math.PI;
    const C = 180 - A - B;
    return {
      rows: [
        { name: 'Perimeter', formula: 'a + b + c', substituted: `${a} + ${b} + ${c}`, answer: `${fmt2(perim)} ${u}` },
        { name: 'Semi-perimeter (s)', formula: '(a + b + c) / 2', substituted: `${fmt2(perim)} / 2`, answer: `${fmt2(s)} ${u}` },
        { name: "Area (Heron's)", formula: '√(s(s−a)(s−b)(s−c))', substituted: `√(${fmt2(s)}(...))`, answer: valid ? `${fmt2(area)} ${areaUnit(u)}` : 'Invalid triangle' },
        { name: 'Interior Angles', formula: '∠A + ∠B + ∠C', substituted: `${fmt2(A)}° + ${fmt2(B)}° + ${fmt2(C)}°`, answer: '180°' },
      ],
      steps: valid
        ? [
            `Sides: a=${a}, b=${b}, c=${c} ${u}`,
            `1. s = (${a} + ${b} + ${c}) / 2 = ${fmt2(s)} ${u}`,
            `2. Area = √(${fmt2(s)}×${fmt2(s - a)}×${fmt2(s - b)}×${fmt2(s - c)}) = ${fmt2(area)} ${areaUnit(u)}`,
          ]
        : ['Triangle inequality fail: kisi bhi 2 sides ka sum teesri side se bada hona chahiye!'],
    };
  },

  // 10. Regular Polygon (3..12 sides)
  polygon(n: number, a: number, u: UnitMode = 'cm'): FormulaBundle {
    const perim = n * a;
    const area = (n * a * a) / (4 * Math.tan(Math.PI / n));
    const interiorSum = (n - 2) * 180;
    const eachInt = interiorSum / n;
    const eachExt = 360 / n;
    const diagonals = (n * (n - 3)) / 2;
    return {
      rows: [
        { name: 'Perimeter', formula: 'n × a', substituted: `${n} × ${a}`, answer: `${fmt2(perim)} ${u}` },
        { name: 'Area', formula: 'n·a² / (4 tan(π/n))', substituted: `${n}×${a}² / (4 tan(π/${n}))`, answer: `${fmt2(area)} ${areaUnit(u)}` },
        { name: 'Interior Angle Sum', formula: '(n − 2) × 180°', substituted: `(${n} − 2) × 180°`, answer: `${interiorSum}°` },
        { name: 'Each Interior / Exterior', formula: 'Sum/n | 360°/n', substituted: `${fmt2(eachInt)}° | ${fmt2(eachExt)}°`, answer: `${fmt2(eachInt)}° / ${fmt2(eachExt)}°` },
        { name: 'Diagonals & Symmetry', formula: 'n(n−3)/2 | Lines', substituted: `${n}(${n}−3)/2`, answer: `${diagonals} diag · ${n} lines` },
      ],
      steps: [
        `Regular ${n}-gon with side a = ${a} ${u}`,
        `1. Interior angle sum = (${n} - 2) × 180° = ${interiorSum}°`,
        `2. Number of diagonals = ${n}(${n}-3)/2 = ${diagonals}`,
        `3. Rotational symmetry order = ${n} (angle = ${fmt2(360 / n)}°)`,
      ],
    };
  },

  // 11. Circle / Sector / Segment / Annulus
  circleSector(r: number, thetaDeg: number, piMode: PiMode = 'symbol', u: UnitMode = 'cm'): FormulaBundle {
    const pi = getPiValue(piMode);
    const piSym = getPiLabel(piMode);
    const circ = 2 * pi * r;
    const area = pi * r * r;
    const arc = (thetaDeg / 360) * circ;
    const sector = (thetaDeg / 360) * area;
    const rad = (thetaDeg * Math.PI) / 180;
    const chord = 2 * r * Math.sin(rad / 2);
    const segment = sector - 0.5 * r * r * Math.sin(rad);
    return {
      rows: [
        { name: 'Circumference', formula: '2πr', substituted: `2 × ${piSym} × ${r}`, answer: `${fmt2(circ)} ${u}` },
        { name: 'Circle Area', formula: 'πr²', substituted: `${piSym} × ${r}²`, answer: `${fmt2(area)} ${areaUnit(u)}` },
        { name: 'Arc Length', formula: '(θ/360) × 2πr', substituted: `(${thetaDeg}/360) × ${fmt2(circ)}`, answer: `${fmt2(arc)} ${u}` },
        { name: 'Sector Area', formula: '(θ/360) × πr²', substituted: `(${thetaDeg}/360) × ${fmt2(area)}`, answer: `${fmt2(sector)} ${areaUnit(u)}` },
        { name: 'Chord Length', formula: '2r sin(θ/2)', substituted: `2×${r}×sin(${thetaDeg / 2}°)`, answer: `${fmt2(chord)} ${u}` },
        { name: 'Minor Segment Area', formula: 'Sector − ½r²sinθ', substituted: `${fmt2(sector)} − ${fmt2(0.5 * r * r * Math.sin(rad))}`, answer: `${fmt2(segment)} ${areaUnit(u)}` },
      ],
      steps: [
        `Radius r = ${r} ${u}, Central angle θ = ${thetaDeg}°`,
        `1. Arc Length = (${thetaDeg}/360) × 2 × ${piSym} × ${r} = ${fmt2(arc)} ${u}`,
        `2. Sector Area = (${thetaDeg}/360) × ${piSym} × ${r}² = ${fmt2(sector)} ${areaUnit(u)}`,
      ],
    };
  },

  // 12. Coordinate Geometry
  coordinate(x1: number, y1: number, x2: number, y2: number, m = 1, n = 1): FormulaBundle {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const sx = (m * x2 + n * x1) / (m + n);
    const sy = (m * y2 + n * y1) / (m + n);
    const slope = x2 !== x1 ? (y2 - y1) / (x2 - x1) : Infinity;
    return {
      rows: [
        { name: 'Distance AB', formula: '√((x₂−x₁)² + (y₂−y₁)²)', substituted: `√((${x2}−${x1})² + (${y2}−${y1})²)`, answer: fmt2(dist) },
        { name: 'Midpoint', formula: '((x₁+x₂)/2, (y₁+y₂)/2)', substituted: `((${x1}+${x2})/2, (${y1}+${y2})/2)`, answer: `(${fmt2(mx)}, ${fmt2(my)})` },
        { name: `Section (${m}:${n})`, formula: '((mx₂+nx₁)/(m+n), ...)', substituted: `m=${m}, n=${n}`, answer: `(${fmt2(sx)}, ${fmt2(sy)})` },
        { name: 'Slope (m)', formula: '(y₂−y₁)/(x₂−x₁)', substituted: `(${y2}−${y1})/(${x2}−${x1})`, answer: Number.isFinite(slope) ? fmt2(slope) : 'Undefined (vertical)' },
      ],
      steps: [
        `Points A(${x1}, ${y1}) aur B(${x2}, ${y2})`,
        `1. Distance = √(${fmt2((x2 - x1) ** 2)} + ${fmt2((y2 - y1) ** 2)}) = ${fmt2(dist)}`,
        `2. Midpoint = (${fmt2(mx)}, ${fmt2(my)})`,
      ],
    };
  },

  // 13. Trigonometry
  trigonometry(angleDeg: number, adj: number, u: UnitMode = 'cm'): FormulaBundle {
    const rad = (angleDeg * Math.PI) / 180;
    const sinV = Math.sin(rad);
    const cosV = Math.cos(rad);
    const tanV = Math.tan(rad);
    const opp = adj * tanV;
    const hyp = adj / cosV;
    return {
      rows: [
        { name: 'Base / Perp / Hyp', formula: 'b, p = b tanθ, h = b/cosθ', substituted: `${adj}, ${fmt2(opp)}, ${fmt2(hyp)}`, answer: `${adj}, ${fmt2(opp)}, ${fmt2(hyp)} ${u}` },
        { name: 'sin θ | cosec θ', formula: 'P/H | H/P', substituted: `${fmt2(opp)}/${fmt2(hyp)}`, answer: `${fmt2(sinV)} | ${sinV > 1e-6 ? fmt2(1 / sinV) : '∞'}` },
        { name: 'cos θ | sec θ', formula: 'B/H | H/B', substituted: `${adj}/${fmt2(hyp)}`, answer: `${fmt2(cosV)} | ${cosV > 1e-6 ? fmt2(1 / cosV) : '∞'}` },
        { name: 'tan θ | cot θ', formula: 'P/B | B/P', substituted: `${fmt2(opp)}/${adj}`, answer: `${cosV > 1e-6 ? fmt2(tanV) : '∞'} | ${sinV > 1e-6 ? fmt2(1 / tanV) : '∞'}` },
        { name: 'Identity Check', formula: 'sin²θ + cos²θ', substituted: `${fmt2(sinV)}² + ${fmt2(cosV)}²`, answer: '1 ✅' },
      ],
      steps: [
        `Angle θ = ${angleDeg}°, Base = ${adj} ${u}`,
        `1. Perpendicular P = Base × tan(${angleDeg}°) = ${fmt2(opp)} ${u}`,
        `2. Hypotenuse H = Base / cos(${angleDeg}°) = ${fmt2(hyp)} ${u}`,
        `3. sin²θ + cos²θ = ${fmt2(sinV * sinV + cosV * cosV)} = 1`,
      ],
    };
  },
};
