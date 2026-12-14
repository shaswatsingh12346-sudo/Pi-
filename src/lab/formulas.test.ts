import { describe, expect, it } from 'vitest';
import { FIGURES } from './figures';
import { FORMULAS } from './formulas';

describe('Geometry Lab Formulas & Figure Catalog', () => {
  it('computes exact Cube metrics for side 3', () => {
    const res = FORMULAS.cube(3, 'cm');
    const vol = res.rows.find((r) => r.name === 'Volume');
    const tsa = res.rows.find((r) => r.name.startsWith('TSA'));
    expect(vol?.answer).toBe('27 cm³');
    expect(tsa?.answer).toBe('54 cm²');
  });

  it('computes Cylinder CSA accurately using 22/7 mode', () => {
    const res = FORMULAS.cylinder(7, 10, '22/7', 'cm');
    const csa = res.rows.find((r) => r.name.startsWith('CSA'));
    expect(csa?.answer).toBe('440 cm²');
  });

  it('verifies every major formula family cleanly', () => {
    expect(FORMULAS.cuboid(5, 4, 3, 'cm').rows[0].answer).toBe('60 cm³');
    expect(FORMULAS.cone(3, 4, 'symbol', 'cm').rows[0].answer).toBe('5 cm');
    expect(FORMULAS.sphere(3, '3.14', 'cm').rows[0].answer).toBe('113.04 cm²');
    expect(FORMULAS.hemisphere(7, '22/7', 'cm').rows[0].answer).toBe('308 cm²');
    expect(FORMULAS.frustum(6, 3, 4, '3.14', 'cm').rows[0].answer).toBe('5 cm');
    expect(FORMULAS.hollowCylinder(5, 3, 10, '3.14', 'cm').rows[2].answer).toBe('2 cm');
    expect(FORMULAS.prism(4, 3, 5, 'cm').rows[3].answer).toBe('45 cm³');
    expect(FORMULAS.pyramid(4, 6, 4, 'cm').rows[0].answer).toBe('5 cm');
    expect(FORMULAS.triangle(3, 4, 5, 'cm').rows[2].answer).toBe('6 cm²');
    expect(FORMULAS.polygon(6, 4, 'cm').rows[2].answer).toBe('720°');
    expect(FORMULAS.circleSector(7, 90, '22/7', 'cm').rows[2].answer).toBe('11 cm');
    expect(FORMULAS.coordinate(0, 0, 3, 4).rows[0].answer).toBe('5');
    expect(FORMULAS.trigonometry(45, 10, 'm').rows[4].answer).toBe('1 ✅');
  });

  it('provides all 52 interactive figure definitions with default formula output', () => {
    expect(FIGURES.length).toBe(52);
    for (const fig of FIGURES) {
      const defaults: Record<string, number> = {};
      for (const p of fig.params) {
        defaults[p.key] = p.defaultValue;
      }
      const bundle = fig.formulas(defaults, 'symbol', 'cm');
      expect(bundle.rows.length).toBeGreaterThan(0);
      expect(bundle.steps.length).toBeGreaterThan(0);
    }
  });
});
