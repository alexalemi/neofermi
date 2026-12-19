/**
 * Invariants of the unit core: a result must not depend on which compatible
 * unit an input happens to be written in, and unknown unit names must be
 * reported rather than guessed at.
 */
import { describe, it, expect } from 'vitest'
import { parse } from '../src/parser/index.js'
import { Quantity } from '../src/core/Quantity.js'
import * as mathFunctions from '../src/functions/index.js'

const num = (code: string, unit?: string) => {
  const q = parse(code)!
  return (unit === undefined ? q : q.to(unit)).mean()
}

describe('results do not depend on the units inputs are written in', () => {
  // Each function is called with lengths, or plain numbers if it rejects
  // those. New functions are covered automatically.
  const samples = [0.2, 0.3, 0.45, 0.9]
  const spellings: Array<[string, (metres: number) => number]> = [
    ['m', (x) => x],
    ['cm', (x) => x * 100],
    ['foot', (x) => x / 0.3048],
  ]
  // Rounding is defined on the displayed number, so it depends on the unit.
  const unitDependent = new Set(['floor', 'ceil', 'round', 'trunc'])

  const si = (q: Quantity) => q.toSI().toParticles()
  const expectSame = (a: Quantity, b: Quantity) => {
    const [x, y] = [si(a), si(b)]
    expect(a.unit.equalBase(b.unit)).toBe(true)
    expect(x.length).toBe(y.length)
    x.forEach((v, i) => expect(Math.abs(v - y[i])).toBeLessThanOrEqual(1e-9 * (1 + Math.abs(v))))
  }

  const quantities = (fnArity: number, pick: (i: number) => (typeof spellings)[number]) =>
    Array.from({ length: fnArity }, (_, i) => {
      const [unit, from] = pick(i)
      // The second argument is a scalar: crps observations, clamp bounds
      const metres = i === 0 ? samples : [0.25, 0.6][i - 1]
      return new Quantity(Array.isArray(metres) ? metres.map(from) : from(metres), unit)
    })

  const covered: string[] = []
  for (const [name, fn] of Object.entries(mathFunctions)) {
    if (typeof fn !== 'function' || unitDependent.has(name)) continue
    const call = fn as (...qs: Quantity[]) => Quantity
    let reference: Quantity
    try {
      reference = call(...quantities(call.length, () => spellings[0]))
    } catch {
      continue // dimensionless-only functions have no unit to vary
    }
    covered.push(name)
    it(`${name}()`, () => {
      for (const a of spellings) {
        for (const b of spellings) {
          expectSame(call(...quantities(call.length, (i) => (i % 2 ? b : a))), reference)
        }
      }
    })
  }

  it('covers every function that mixes quantities', () => {
    expect(covered).toEqual(
      expect.arrayContaining(['min', 'max', 'hypot', 'atan2', 'clamp', 'crps', 'logcrps', 'dbcrps', 'sqrt']),
    )
  })

  for (const op of ['+', '-', '*', '/', '>', '<', '==']) {
    it(`operator ${op}`, () => {
      expectSame(parse(`(3 m) ${op} (50 cm)`)!, parse(`(300 cm) ${op} (0.5 m)`)!)
      expectSame(parse(`(3 m) ${op} (2 ft)`)!, parse(`(3 m) ${op} (24 inch)`)!)
    })
  }

  it('value-bearing dimensionless units keep their factor everywhere', () => {
    expect(num('10 + 1 dozen')).toBe(22)
    expect(num('1 dozen + 10')).toBe(22)
    expect(num('min(1 dozen, 10)')).toBe(10)
    expect(num('1 dozen > 10')).toBe(1)
    expect(new Quantity(1, 'dozen').to('').value).toBe(12)
  })
})

describe('temperature readings and intervals', () => {
  it('heats water by the difference, not the absolute temperature', () => {
    expect(num('4184 J/kg/K * 1 kg * (80 degC - 20 degC)', 'kJ')).toBeCloseTo(251.04)
    expect(num('4184 J/kg/degC * 1 kg * (80 degC - 20 degC)', 'kJ')).toBeCloseTo(251.04)
  })
  it('the difference of two readings is an interval', () => {
    expect(num('80 degC - 20 degC', 'K')).toBeCloseTo(60)
    expect(num('68 degF - 50 degF', 'K')).toBeCloseTo(10)
  })
  it.each([
    '80 degC - 20 degC',
    '68 degF - 50 degF',
    '300 K - 20 degC',
    '(80 degC - 20 degC) / 2',
    '-(80 degC - 20 degC)',
    '(80 degC - 20 degC) as K',
    '(80 degC - 20 degC) as SI',
    '(80 degC - 20 degC) / (2 km) * 5 km',
    '(80 degC - 20 degC) + (30 degC - 20 degC)',
    '(80 degC - 20 degC) - 5 K',
    'mean((70 to 80) degC - 20 degC)',
    'median((70 to 80) degC - 20 degC)',
    'abs(20 degC - 80 degC)',
    'max(80 degC - 20 degC, 5 K)',
    'if (1 to 3) > 2 then 80 degC - 20 degC else 5 K',
    '(80 degC - 20 degC) to (90 degC - 20 degC)',
    '(80 degC - 20 degC) +- 5 K',
    '(80 degC - 20 degC) +- 10%',
    'uniform(80 degC - 20 degC, 90 degC - 20 degC)',
    '{80 degC - 20 degC, 90 degC - 20 degC}',
    '6.5 degC/km * 2 km',
  ])('%s cannot be converted to a reading', (code) => {
    expect(() => parse(code)).not.toThrow()
    expect(() => parse(`(${code}) as degC`)).toThrow(/temperature difference/)
    expect(() => parse(`(${code}) as degF`)).toThrow(/temperature difference/)
  })
  it.each([
    ['20 degC + (80 degC - 20 degC) / 2', 50],
    ['(80 degC - 20 degC) + 20 degC', 80],
    ['80 degC - (80 degC - 20 degC)', 20],
    ['300 K + (80 degC - 20 degC)', 86.85],
    ['15 degC - 6.5 degC/km * 2 km', 2],
    ['(80 degC - 20 degC) / (30 degC - 20 degC) * 300 K', 1526.85],
    ['300 K', 26.85],
    ['310 K - 10 K', 26.85],
  ])('%s is still a reading', (code, celsius) => {
    expect(num(`(${code}) as degC`)).toBeCloseTo(celsius)
  })
  it('a difference used as a sigma leaves the mean a reading', () => {
    expect(num('(20 degC +- (12 degC - 10 degC)) as degC')).toBeCloseTo(20, 0)
  })
  it('a difference cannot be compared or combined with a reading', () => {
    expect(() => parse('(80 degC - 20 degC) > 50 degC')).toThrow(/temperature difference/)
    expect(() => parse('max(20 degC, 80 degC - 20 degC)')).toThrow(/temperature difference/)
    expect(num('(80 degC - 20 degC) > 50 K')).toBe(1)
  })
  it.each(['20 degC +- 2 degC', '68 degF +- 3.6 degF', '293.15 K +- 2 K', '293150 mK +- 2000 mK'])(
    'std and crps of %s are differences',
    (code) => {
      expect(num(`std(${code})`, 'K')).toBeCloseTo(2, 0)
      expect(num(`crps(${code}, 30 degC)`, 'K')).toBeCloseTo(8.9, 0)
      expect(num(`crps_reliability(${code}, 30 degC)`, 'K')).toBeCloseTo(10, 0)
      expect(num(`crps_resolution(${code}, 30 degC)`, 'K')).toBeCloseTo(1.13, 0)
      expect(() => parse(`std(${code}) as degC`)).toThrow(/temperature difference/)
      expect(() => parse(`crps(${code}, 30 degC) as degC`)).toThrow(/temperature difference/)
    },
  )
  it('a reading plus or minus an interval', () => {
    expect(num('20 degC + 5 K', 'degC')).toBeCloseTo(25)
    expect(num('5 K + 20 degC', 'degC')).toBeCloseTo(25)
    expect(num('20 degC - 5 K', 'degC')).toBeCloseTo(15)
  })
  it('readings average as displayed', () => {
    expect(num('(10 degC + 20 degC) / 2', 'degC')).toBeCloseTo(15)
  })
  it('powers use the absolute scale', () => {
    expect(num('(10 degC)^2', 'K^2')).toBeCloseTo(283.15 ** 2)
  })
  it('a quotient leaving a degree is an interval', () => {
    expect(num('60 J / (1 J/degC)', 'K')).toBeCloseTo(60)
  })
})

describe('unit names', () => {
  it.each(['exam', 'petals', 'kin', 'mday', 'cft', 'psf', 'aut', 'dus'])('rejects %s', (name) => {
    expect(() => parse(`3 ${name}`)).toThrow(/Unknown unit/)
  })
  it.each([
    ['400 ppm', '', 4e-4],
    ['5 cfm', 'm^3/s', 5 * 0.3048 ** 3 / 60],
    ['10 fpm', 'm/s', 0.0508],
    ['100 mcg', 'g', 1e-4],
    ['5 cc', 'ml', 5],
    ['2 Gyr', 'year', 2e9],
    ['2 kiloyears', 'year', 2000],
    ['3 kft', 'ft', 3000],
    ['3 MUSD', 'USD', 3e6],
    ['5 pounds', 'kg', 2.26796185],
    ['1 AU', 'm', 149597870700],
    ['7 VAR', 'VAR', 7],
    ['1 pbarn', 'm^2', 1e-40],
    ['1 mtorr', 'torr', 1e-3],
  ])('%s', (code, unit, expected) => {
    expect(num(code, unit) / expected).toBeCloseTo(1, 9)
  })
  it('compound aliases survive powers and reciprocals', () => {
    expect(num('3 mph^2', 'm^2/s^2')).toBeCloseTo(3 * 0.44704 ** 2)
    expect(num('10 per mph', 's/m')).toBeCloseTo(10 / 0.44704)
    expect(num('100 J/mph', 'J s/m')).toBeCloseTo(100 / 0.44704)
    expect(new Quantity(1, 'J/mph').to('J s/m').value).toBeCloseTo(1 / 0.44704)
  })
  it('a custom unit may not shadow an alias', () => {
    expect(() => parse('5 `bpm')).toThrow(/already a unit/)
  })
  it('a number inside a unit string is an error, not dropped', () => {
    expect(() => new Quantity(1, '336 hour')).toThrow(/contains a number/)
  })
  it('dbcrps is in decibels, not deci-bytes', () => {
    expect(() => parse('dbcrps(1 to 10, 3) as byte')).toThrow(/incompatible/)
  })
})

it('quantile takes a probability, however it is written', () => {
  expect(num('quantile(uniform(0, 1), 95 percent)')).toBeCloseTo(0.95, 1)
  expect(() => parse('quantile(uniform(0, 1), 25 cm)')).toThrow(/plain number/)
})

it('VAR, whose mathjs definition is complex, converts to SI', () => {
  expect(parse('7 VAR as SI')!.value).toBeCloseTo(7)
})

it('SI conversion keeps units that have no SI form', () => {
  const q = parse('36 USD/hour as SI')!
  expect(q.value).toBeCloseTo(0.01)
  expect(q.unitString).toBe('USD / s')
})

describe('rounding ignores float noise', () => {
  it('ceil and floor', () => {
    expect(num('ceil(0.1 m * 3 / (0.1 m))')).toBe(3)
    expect(num('floor(0.3 / 0.1)')).toBe(3)
    expect(num('ceil(3.001)')).toBe(4)
    expect(num('floor(2.999)')).toBe(2)
  })
})

it('literals and simple multiples stay exact', () => {
  expect(parse('3 ft * 2')!.value).toBe(6)
  expect(parse('3 ft + 2 ft')!.value).toBe(5)
})
