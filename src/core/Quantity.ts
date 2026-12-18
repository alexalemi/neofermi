/**
 * Quantity class: represents a value with units and optional uncertainty
 *
 * A Quantity can be:
 * - A scalar with units (e.g., 3 meters)
 * - A distribution represented by particles (e.g., lognormal(10, 100, 'meters'))
 *
 * `value` and `toParticles()` are in the quantity's own display unit, so two
 * quantities' raw values are never directly comparable (5 m vs 50 cm). Any
 * operation over several quantities must go through `alignQuantities()` or
 * `mapAligned()`, which put them on a common unit first.
 */

import { unit, Unit } from 'mathjs'
import { getDimensionName, formatUnitWithDimension } from './dimensions.js'
import { parseUnit, unitParts, unitScale, isAffineUnit, hasSIForm, displayUnit } from './unitUtils.js'

export type Value = number | number[]

/**
 * Simplify a unit by cancelling and merging factors with the same base
 * (`m * m^-1` → dimensionless, `km * m` → `km^2`). Only picks how the result
 * is *displayed*; the numeric factor comes from comparing `unitScale`s.
 */
function simplifyUnit(u: Unit): string {
  const parts = unitParts(u)

  // Dimensionless overall, even under different names (`feet / mm`).
  const totalDims: number[] = []
  for (const part of parts) {
    part.unit.dimensions.forEach((d, i) => {
      totalDims[i] = (totalDims[i] ?? 0) + d * part.power
    })
  }
  if (totalDims.every((d) => Math.abs(d) < 1e-12)) return ''

  // Merge factors by base unit, ignoring prefixes. Synonyms (minute/minutes,
  // hour/hr) share a dimension and a magnitude, so they merge too; the first
  // spelling encountered is the one displayed.
  const merged = new Map<string, { name: string; power: number }>()
  for (const part of parts) {
    const key = `${part.unit.dimensions.join(',')}|${Number(part.unit.value)}`
    const existing = merged.get(key)
    if (existing) existing.power += part.power
    else merged.set(key, { name: part.prefix.name + part.unit.name, power: part.power })
  }

  const factor = (name: string, power: number) => (power === 1 ? name : `${name}^${power}`)
  const factors = [...merged.values()].filter((f) => Math.abs(f.power) > 1e-12)
  const numerator = factors.filter((f) => f.power > 0).map((f) => factor(f.name, f.power))
  const inverse = factors.filter((f) => f.power < 0)
  if (inverse.length === 0) return numerator.join(' ')
  // Pure reciprocal: `day^-1`, not `1 / day` (the 1 would read as a value).
  if (numerator.length === 0) return inverse.map((f) => factor(f.name, f.power)).join(' ')
  const denominator = inverse.map((f) => factor(f.name, -f.power))
  // Parenthesized because mathjs parses `a / b c` as `(a / b) c`.
  return `${numerator.join(' ')} / ${denominator.length > 1 ? `(${denominator.join(' ')})` : denominator[0]}`
}

/** x / y, snapped to exactly 1 when it differs only by float rounding. */
function scaleRatio(x: number, y: number): number {
  const ratio = x / y
  return Math.abs(ratio - 1) < 1e-12 ? 1 : ratio
}

/** Wrap particles as a Quantity, collapsing a single particle to a scalar. */
function fromParticles(values: number[], unitStr?: string, isDifference = false): Quantity {
  return new Quantity(values.length === 1 ? values[0] : values, unitStr, isDifference)
}

/** Combine particle arrays index by index; length-1 arrays broadcast. */
function zipParticles(columns: number[][], fn: (...xs: number[]) => number): number[] {
  const n = Math.max(...columns.map((c) => c.length))
  const result = new Array<number>(n)
  if (columns.length === 2) {
    const [a, b] = columns
    for (let i = 0; i < n; i++) result[i] = fn(a[i % a.length], b[i % b.length])
    return result
  }
  for (let i = 0; i < n; i++) result[i] = fn(...columns.map((c) => c[i % c.length]))
  return result
}

/** True if the unit has temperature to the first power (K, K/km). */
function isPerTemperature(u: Unit): boolean {
  const axis = parseUnit('K').dimensions.findIndex((d) => d !== 0)
  return u.dimensions[axis] === 1
}

/**
 * Whether a value drawn from `quantities` (an if-branch, a max, a range) is a
 * temperature difference. A difference has no place on a reading's scale, so
 * mixing the two is an error.
 */
export function combineDifference(quantities: Quantity[]): boolean {
  if (!quantities.some((q) => q.isDifference)) return false
  const reading = quantities.find((q) => isAffineUnit(q.unit))
  if (reading) {
    throw new Error(
      `Cannot combine a temperature difference with a reading in ${displayUnit(reading.unit)}: ` +
        'write both as readings, or both as differences in K',
    )
  }
  return true
}

/**
 * Express quantities of one dimension in a common unit, ready for raw numeric
 * work. The unit is the first quantity's, unless only a later one carries a
 * unit name (`10` vs `1 dozen`), where everything reduces to plain numbers.
 *
 * @param describe - builds the error for incompatible dimensions
 */
export function alignQuantities(
  quantities: Quantity[],
  describe: (a: string, b: string) => string = (a, b) => `Incompatible units: ${a} and ${b}`,
): { columns: number[][]; unitStr: string; isDifference: boolean } {
  const [first, ...rest] = quantities
  for (const q of rest) {
    if (!first.unit.equalBase(q.unit)) {
      const name = (x: Quantity) => displayUnit(x.unit) || '(dimensionless)'
      throw new Error(describe(name(first), name(q)))
    }
  }
  const isDifference = combineDifference(quantities)
  const unitStr = quantities.some((q) => q.unitString === '') ? '' : first.unitString
  return { columns: quantities.map((q) => q.to(unitStr).toParticles()), unitStr, isDifference }
}

/**
 * Apply `fn` across quantities sample by sample, on a common unit. The result
 * is in that unit, or in `resultUnit` when `fn` changes dimension (a
 * comparison, an angle).
 */
export function mapAligned(
  quantities: Quantity[],
  fn: (...xs: number[]) => number,
  opts: {
    resultUnit?: string
    isDifference?: boolean
    describe?: (a: string, b: string) => string
  } = {},
): Quantity {
  const { columns, unitStr, isDifference } = alignQuantities(quantities, opts.describe)
  return fromParticles(
    zipParticles(columns, fn),
    opts.resultUnit ?? unitStr,
    opts.isDifference ?? (opts.resultUnit === undefined && isDifference),
  )
}

export class Quantity {
  readonly value: Value
  readonly unit: Unit
  /** `unit` as a string mathjs can re-parse (`''` if dimensionless). */
  readonly unitString: string
  /**
   * Known to be a temperature difference (`80 degC - 20 degC`), so it has no
   * equivalent reading in degC/degF. A plain `60 K` could be either: false.
   */
  readonly isDifference: boolean

  constructor(value: Value, unitString?: string, isDifference = false) {
    // An empty particle array would make every statistic (mean, percentile,
    // std) silently return NaN — fail loudly at construction instead.
    if (Array.isArray(value) && value.length === 0) {
      throw new Error('Cannot create a Quantity from an empty particle array')
    }

    this.value = value
    this.unit = parseUnit(unitString ?? '')
    this.unitString = this.unit.toString()
    this.isDifference = isDifference
  }

  /**
   * Check if this quantity is a distribution (has particles)
   */
  isDistribution(): boolean {
    return Array.isArray(this.value)
  }

  /**
   * Check if this quantity is a scalar
   */
  isScalar(): boolean {
    return typeof this.value === 'number'
  }

  /**
   * Get the number of particles if this is a distribution
   */
  get sampleCount(): number {
    return Array.isArray(this.value) ? this.value.length : 1
  }

  /**
   * Convert value to particle array (promoting scalar if needed)
   */
  toParticles(): number[] {
    if (Array.isArray(this.value)) {
      return this.value
    }
    // Scalar: create array with single value repeated
    // This allows arithmetic with scalars
    return [this.value]
  }

  /**
   * Statistical methods (only for distributions)
   */

  mean(): number {
    if (!Array.isArray(this.value)) {
      return this.value
    }
    const sum = this.value.reduce((a, b) => a + b, 0)
    return sum / this.value.length
  }

  median(): number {
    return this.percentile(0.5)
  }

  std(): number {
    if (!Array.isArray(this.value)) {
      return 0
    }
    const m = this.mean()
    const variance = this.value.reduce((sum, x) => sum + (x - m) ** 2, 0) / this.value.length
    return Math.sqrt(variance)
  }

  percentile(p: number): number {
    if (!Array.isArray(this.value)) {
      return this.value
    }
    if (p < 0 || p > 1) {
      throw new Error('Percentile must be between 0 and 1')
    }
    const sorted = [...this.value].sort((a, b) => a - b)
    if (sorted.length === 1) return sorted[0]
    // Linear interpolation between adjacent order statistics (numpy's default
    // "linear" method). Guarantees median() === percentile(0.5).
    const pos = p * (sorted.length - 1)
    const lo = Math.floor(pos)
    const hi = Math.ceil(pos)
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
  }

  /**
   * Arithmetic operations
   */

  add(other: Quantity): Quantity {
    // One reading plus one interval (20 degC + 5 K): the offset belongs to the
    // reading alone. Two readings add as displayed, so averages work.
    const [reading, interval] = isAffineUnit(this.unit) ? [this, other] : [other, this]
    if (isAffineUnit(reading.unit) && !isAffineUnit(interval.unit)) {
      return reading.sumWith('add', interval.toInterval(reading.unitString))
    }
    // A difference plus plain kelvin may be a reading, so only two known
    // differences are sure to sum to one.
    return this.sumWith('add', other, this.isDifference && other.isDifference)
  }

  subtract(other: Quantity): Quantity {
    // Subtracting temperatures is done in kelvin. The difference between two
    // readings is an interval (80 degC - 20 degC = 60 K, not the temperature
    // 60 degC), and `20 degC - 5 K` is 288.15 K however the 5 K is meant.
    if (
      (isAffineUnit(this.unit) || isAffineUnit(other.unit)) &&
      this.unit.equalBase(other.unit)
    ) {
      return this.to('K').sumWith('subtract', other.to('K'), isAffineUnit(other.unit))
    }
    return this.sumWith('subtract', other, this.isDifference)
  }

  private sumWith(opName: 'add' | 'subtract', other: Quantity, isDifference = false): Quantity {
    return mapAligned([this, other], opName === 'add' ? (a, b) => a + b : (a, b) => a - b, {
      isDifference,
      describe: (a, b) => `Cannot ${opName} quantities with incompatible units: ${a} and ${b}`,
    })
  }

  multiply(other: Quantity): Quantity {
    return this.scaleBy(other, (a, b) => a * b, this.unit.multiply(other.unit))
  }

  divide(other: Quantity): Quantity {
    return this.scaleBy(other, (a, b) => a / b, this.unit.divide(other.unit) as Unit)
  }

  private scaleBy(other: Quantity, op: (a: number, b: number) => number, product: Unit): Quantity {
    const affine = isAffineUnit(this.unit) || isAffineUnit(other.unit)
    if (affine) {
      // A bare number scales the reading as displayed: the language attaches
      // unit suffixes this way (`(10 to 20) degC` is `... * 1 degC`).
      if (this.unitString === '' || other.unitString === '') {
        const values = zipParticles([this.toParticles(), other.toParticles()], op)
        return fromParticles(values, product.toString())
      }
      // Otherwise only the absolute scale is meaningful: 50 degF / 10 degC = 1.
      const kelvin = (q: Quantity) => (isAffineUnit(q.unit) ? q.to('K') : q)
      const [a, b] = [kelvin(this), kelvin(other)]
      return op(1, 2) === 2 ? a.multiply(b) : a.divide(b)
    }

    let unitStr = simplifyUnit(product)
    let isDifference =
      (this.isDifference || other.isDifference) && isPerTemperature(product)
    // `J / (J/degC)` leaves an interval, which a bare degC would turn into a reading.
    if (unitStr !== '' && isAffineUnit(parseUnit(unitStr))) {
      unitStr = 'K'
      isDifference = true
    }
    const factor = scaleRatio(
      op(unitScale(this.unit).scale, unitScale(other.unit).scale),
      unitScale(parseUnit(unitStr)).scale,
    )
    return fromParticles(
      zipParticles([this.toParticles(), other.toParticles()], (a, b) => op(a, b) * factor),
      unitStr,
      isDifference,
    )
  }

  pow(exponent: number): Quantity {
    return this.powWith(exponent, (x) => Math.pow(x, exponent))
  }

  /**
   * Raise the unit to `exponent` and the values through `fn`, which must be
   * that same power (`Math.sqrt` is more accurate than `x ** 0.5`).
   */
  powWith(exponent: number, fn: (x: number) => number): Quantity {
    // Powers, like ratios, only make sense on the absolute temperature scale.
    if (isAffineUnit(this.unit) && exponent !== 1) return this.to('K').powWith(exponent, fn)
    // @ts-ignore - mathjs types are incorrect, pow() accepts number
    const unitStr = this.unit.pow(exponent).toString()
    return fromParticles(this.toParticles().map(fn), unitStr, this.isDifference && exponent === 1)
  }

  /**
   * Unit conversion
   */
  to(targetUnit: string): Quantity {
    if (targetUnit === this.unitString) return this
    const target = parseUnit(targetUnit)
    if (!this.unit.equalBase(target)) {
      throw new Error(`Cannot convert ${displayUnit(this.unit)} to ${displayUnit(targetUnit)}: incompatible dimensions`)
    }
    if (this.isDifference && isAffineUnit(target)) {
      const name = displayUnit(target)
      throw new Error(
        `Cannot convert a temperature difference to ${name}, which is a reading. ` +
          'Leave it in K; to lower a reading by 5 degrees, write `20 degC - 5 K`',
      )
    }
    const from = unitScale(this.unit)
    const into = unitScale(target)
    const scale = scaleRatio(from.scale, into.scale)
    const shift = (from.offset - into.offset) / into.scale
    return fromParticles(this.toParticles().map((x) => x * scale + shift), target.toString(), this.isDifference)
  }

  /**
   * Convert as a *difference* rather than an absolute value: offsets cancel,
   * so an interval of 5 degC is 9 degF, not 41 degF. Same as `to()` for every
   * unit without an offset.
   */
  toInterval(targetUnit: string): Quantity {
    const target = parseUnit(targetUnit)
    if (!isAffineUnit(target) && !isAffineUnit(this.unit)) return this.to(targetUnit)
    const plain = new Quantity(this.value, this.unitString)
    const zero = new Quantity(0, this.unitString).to(targetUnit).value as number
    return fromParticles(plain.to(targetUnit).toParticles().map((x) => x - zero), targetUnit)
  }

  /**
   * Convert to SI base units. Units with no SI form (`beat, USD, FLOP) are
   * kept: `600 beat km / hr` becomes `... beat m / s`.
   */
  toSI(): Quantity {
    const labels: string[] = []
    const standard: string[] = []
    for (const { unit: base, prefix, power } of unitParts(this.unit)) {
      const part = `${prefix.name}${base.name}^${power}`
      ;(hasSIForm(base.name) ? standard : labels).push(part)
    }
    const si = standard.length === 0 ? '' : unit(standard.join(' ')).toSI().toString()
    return this.to([si, ...labels].filter(Boolean).join(' '))
  }

  /**
   * Get human-readable dimension name (e.g., "volume", "velocity")
   */
  dimensionName(): string | null {
    return getDimensionName(this.unit)
  }

  /**
   * Get unit string with dimension name in curly braces
   * e.g., "m^3 {volume}"
   */
  unitWithDimension(): string {
    return formatUnitWithDimension(this.unit)
  }

  /**
   * Display methods
   */

  toString(): string {
    if (this.isScalar()) {
      return `${this.value} ${displayUnit(this.unit)}`
    }

    // For distributions, show summary statistics with 68% CI (1 sigma)
    const mean = this.mean()
    const p16 = this.percentile(0.16)
    const p84 = this.percentile(0.84)
    return `${mean.toExponential(2)} [${p16.toExponential(2)}, ${p84.toExponential(2)}] ${displayUnit(this.unit)}`
  }
}
