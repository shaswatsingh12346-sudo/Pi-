import { describe, expect, it } from 'vitest';
import {
  CalcError,
  convertUnit,
  decimalToDMS,
  evaluateExpression,
  gcdInt,
  isPrime,
  lcmInt,
  primeFactorisation,
  solveLinear,
  solveQuadratic,
  solveSimultaneous,
} from './engine';

const degCtx = { angleMode: 'DEG' as const, ans: 0, vars: {} };
const radCtx = { angleMode: 'RAD' as const, ans: 0, vars: {} };

describe('Scientific Calculator Engine', () => {
  it('handles operator precedence and parentheses', () => {
    expect(evaluateExpression('2+3*4', degCtx).value).toBe(14);
    expect(evaluateExpression('(2+3)*4', degCtx).value).toBe(20);
  });

  it('evaluates trigonometry in DEG and RAD modes', () => {
    expect(evaluateExpression('sin(30)', degCtx).value).toBeCloseTo(0.5, 10);
    expect(evaluateExpression('cos(π)', radCtx).value).toBeCloseTo(-1, 10);
  });

  it('evaluates factorial and nCr combinatorics', () => {
    expect(evaluateExpression('5!', degCtx).value).toBe(120);
    expect(evaluateExpression('10 nCr 3', degCtx).value).toBe(120);
  });

  it('evaluates logarithms and square roots', () => {
    expect(evaluateExpression('log(1000)', degCtx).value).toBeCloseTo(3, 10);
    expect(evaluateExpression('sqrt(144)', degCtx).value).toBe(12);
  });

  it('avoids floating point noise on decimal addition and computes exact rationals', () => {
    expect(evaluateExpression('0.1+0.2', degCtx).formatted).toBe('0.3');
    const frac = evaluateExpression('1/3 + 1/6', degCtx);
    expect(frac.fractionFormatted).toBe('1/2');
    expect(frac.value).toBeCloseTo(0.5, 10);
  });

  it('solves quadratic, linear, and simultaneous equations', () => {
    const q = solveQuadratic(1, -5, 6);
    expect(q.roots).toEqual([2, 3]);

    const lin = solveLinear(2, 4, 10);
    expect(lin.x).toBe(3);

    const sim = solveSimultaneous(1, 1, 5, 1, -1, 1);
    expect(sim.x).toBe(3);
    expect(sim.y).toBe(2);
  });

  it('supports number utilities and unit conversion', () => {
    expect(gcdInt(24, 36)).toBe(12);
    expect(lcmInt(12, 18)).toBe(36);
    expect(isPrime(29)).toBe(true);
    expect(primeFactorisation(60)).toEqual([2, 2, 3, 5]);
    expect(decimalToDMS(45.5)).toEqual({ d: 45, m: 30, s: 0 });
    expect(convertUnit('length', 2.5, 'km', 'm')).toBe(2500);
    expect(convertUnit('temperature', 100, 'C', 'F')).toBeCloseTo(212, 6);
  });

  it('throws CalcError on division by zero and malformed syntax', () => {
    expect(() => evaluateExpression('5 / 0', degCtx)).toThrow(CalcError);
    expect(() => evaluateExpression('2 + * 3', degCtx)).toThrow(CalcError);
    expect(() => evaluateExpression('(2 + 3', degCtx)).toThrow(CalcError);
  });
});
