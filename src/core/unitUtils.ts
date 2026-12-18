/**
 * Unit utilities for NeoFermi
 *
 * Handles SI prefix expansion, plural removal, and common aliases
 * to make unit parsing more forgiving.
 */

import { unit as mathjsUnit, createUnit as mathjsCreateUnit, Unit } from 'mathjs'
import { registerInflationUnits } from './inflationUnits.js'

// Register additional units not in mathjs by default.
// Wrapped individually so one failure (e.g. already-registered in a test re-import)
// doesn't block the others.
function safeCreate(
  name: string,
  def: string | { definition?: string; prefixes?: string; baseName?: string },
) {
  try { mathjsCreateUnit(name, def as any) } catch { /* already registered */ }
}

// Watt-hour as a real unit (not an alias for `W hour`) so kWh, TWh, … keep
// their name in output: `as kWh/year` reads "kWh / year", not "(kW hour) / year".
safeCreate('Wh', { definition: '3600 J', prefixes: 'short' })
// Oil barrel: 42 US gallons (EIA's unit for crude and fuels)
safeCreate('barrel', '42 gallon')
// Nautical mile: exactly 1852 meters by international agreement
safeCreate('nmi', '1852 m')
// Energy — thermochemical calorie; 'long' prefixes give kilocalorie, megacalorie, etc.
safeCreate('calorie', { definition: '4.184 J', prefixes: 'long' })
// Astronomy — distance units (IAU 2012 exact value for lightyear)
safeCreate('AU', '149597870700 m')
safeCreate('lightyear', { definition: '9460730472580800 m', prefixes: 'long' })
safeCreate('parsec', { definition: '3.0856775814913673e16 m', prefixes: 'long' })
// Nuclear/particle physics cross-section
safeCreate('barn', { definition: '1e-28 m^2', prefixes: 'short' })
// Vacuum pressure; mathjs has torr but no prefixes for it
safeCreate('mtorr', '0.001 torr')
// Speed — nautical mile per hour
safeCreate('knot', '1 nmi/hour')

// Compound time spans and counting units. These must be REAL units, not
// UNIT_ALIASES entries: an alias whose expansion embeds a number ('336 hour')
// substitutes a value-bearing string into the unit slot, and Quantity
// silently drops the numeric factor (1 century → 1 day).
safeCreate('fortnight', '336 hour') // 14 days
safeCreate('decade', '3652.425 day') // 10 average Gregorian years
safeCreate('century', '36524.25 day')
safeCreate('millennium', '365242.5 day')
safeCreate('dozen', '12')
safeCreate('gross', '144') // 12 dozen
safeCreate('score', '20')
safeCreate('pair', '2')
// `2 to 10 percent` — the word form of `%` (which is also 0.01).
safeCreate('percent', '0.01')
safeCreate('ppm', '1e-6')
safeCreate('ppb', '1e-9')
// Floating-point operations get their own dimension so compute estimates keep
// a label (`6 * params * tokens FLOP`, `400 TFLOP/s`) and cancel to time.
safeCreate('FLOP', { baseName: 'computation', prefixes: 'short' })

// Decibels (dbcrps scores), as their own dimension so they can't be mistaken
// for plain numbers.
safeCreate('dB', { baseName: 'level' })

// Currencies. USD is the base for the `money` dimension; all other
// currencies are declared relative to USD. Rates are a fixed snapshot
// (ECB reference rates as of 2026-04-17, via frankfurter.dev) — for
// precise work users should redefine them locally via `1 \`EUR = <rate> USD`.
// Fermi tolerance (±10×) swamps any rate drift, so this is fine for the
// calculator's intended use.
//
// Rate precision is deliberately 3 sig figs — matches the calculator's
// precision model and makes "as of a particular moment" semantics clear.
safeCreate('USD', { baseName: 'money' })
safeCreate('EUR', '1.18 USD')
safeCreate('GBP', '1.35 USD')
safeCreate('JPY', '0.00628 USD')
safeCreate('CNY', '0.147 USD')
safeCreate('INR', '0.0108 USD')
safeCreate('CAD', '0.731 USD')
safeCreate('AUD', '0.718 USD')
safeCreate('CHF', '1.28 USD')
safeCreate('MXN', '0.0581 USD')
safeCreate('BRL', '0.201 USD')
safeCreate('KRW', '0.000676 USD')

/**
 * Common unit aliases - maps informal/abbreviated names to mathjs unit names
 */
const UNIT_ALIASES: Record<string, string> = {
  // Time
  yr: 'year',
  yrs: 'year',
  mo: 'month',
  mos: 'month',
  wk: 'week',
  wks: 'week',
  d: 'day',
  hr: 'hour',
  hrs: 'hour',
  min: 'minute',
  mins: 'minute',
  sec: 'second',
  secs: 'second',
  ms: 'millisecond',
  us: 'microsecond',
  ns: 'nanosecond',
  msec: 'millisecond',
  usec: 'microsecond',
  nsec: 'nanosecond',

  // Length
  mi: 'mile',
  yd: 'yard',
  yds: 'yard',
  ft: 'foot',
  'in': 'inch',  // 'in' is a reserved word in JS but works as key
  micron: 'um',
  microns: 'um',

  // Mass
  pound: 'lb',
  lbs: 'lb',
  oz: 'ounce',
  mcg: 'microgram',

  // Speed
  mph: 'mile/hour',
  fpm: 'foot/minute',
  mpg: 'mile/gallon',
  kph: 'km/hour',
  kmh: 'km/hour',
  kmph: 'km/hour',
  mps: 'm/s',
  fps: 'foot/second',
  knot: 'knot',
  kn: 'knot',
  kt: 'knot',
  kts: 'knot',

  // Volume
  gal: 'gallon',
  gals: 'gallon',
  qt: 'quart',
  pt: 'pint',
  L: 'liter',
  l: 'liter',
  ml: 'milliliter',
  mL: 'milliliter',
  cc: 'cm^3',
  cfm: 'foot^3/minute',
  cup: 'cup',
  cups: 'cup',
  tbsp: 'tablespoon',
  Tbsp: 'tablespoon',
  tsp: 'teaspoon',
  floz: 'fluidounce',
  bbl: 'barrel',
  barrels: 'barrel',

  // Area
  sqft: 'foot^2',
  sqm: 'm^2',
  sqkm: 'km^2',
  sqmi: 'mile^2',
  sqyd: 'yard^2',
  sqin: 'inch^2',
  acre: 'acre',
  acres: 'acre',
  hectare: 'hectare',
  hectares: 'hectare',
  ha: 'hectare',

  // Energy
  cal: 'calorie',
  kcal: 'kilocalorie',
  Cal: 'kilocalorie',  // food calorie
  kwh: 'kWh',
  wh: 'Wh',
  eV: 'electronvolt',
  ev: 'electronvolt',
  keV: 'kiloelectronvolt',
  MeV: 'megaelectronvolt',
  GeV: 'gigaelectronvolt',
  TeV: 'teraelectronvolt',

  // Pressure
  atmosphere: 'atm',
  psi: 'psi',
  bar: 'bar',
  mbar: 'millibar',
  pascal: 'Pa',
  kilopascal: 'kPa',
  megapascal: 'MPa',
  torr: 'torr',
  mmHg: 'mmHg',

  // Temperature (mathjs uses these, but aliases help)
  degC: 'degC',
  degF: 'degF',
  celsius: 'degC',
  fahrenheit: 'degF',

  // Frequency
  Hz: 'hertz',
  hz: 'hertz',
  kHz: 'kilohertz',
  khz: 'kilohertz',
  MHz: 'megahertz',
  mhz: 'megahertz',
  GHz: 'gigahertz',
  ghz: 'gigahertz',

  // Data
  bit: 'bit',
  bits: 'bit',
  byte: 'byte',
  bytes: 'byte',
  B: 'byte',
  kB: 'kilobyte',
  KB: 'kilobyte',
  MB: 'megabyte',
  GB: 'gigabyte',
  TB: 'terabyte',
  PB: 'petabyte',

  // Force
  N: 'newton',

  // Power
  W: 'watt',
  kW: 'kilowatt',
  MW: 'megawatt',
  GW: 'gigawatt',
  horsepower: 'hp',

  // Angle
  deg: 'degree',
  rad: 'radian',
  arcmin: 'arcmin',
  arcminute: 'arcmin',
  arcsec: 'arcsec',
  arcsecond: 'arcsec',

  // Astronomy (common informal)
  au: 'AU',
  ly: 'lightyear',
  lyr: 'lightyear',
  kly: 'kilolightyear',
  Mly: 'megalightyear',
  Gly: 'gigalightyear',
  pc: 'parsec',
  kpc: 'kiloparsec',
  Mpc: 'megaparsec',
  Gpc: 'gigaparsec',

  // Counts and quantities (dozen/gross/score/pair are real units above)
  doz: 'dozen',
  mol: 'mole',

  // Misc — power notation, not '1/minute': the latter is value-bearing in
  // mathjs and leaks a literal "1" into displays ("60 1 minute^-1").
  rpm: 'minute^-1',
  rps: 'second^-1',
  bpm: 'minute^-1', // beats per minute (same as rpm)
}

// Historical dollar purchasing-power units (`dollars_1913` … `dollars_2026`).
// mathjs forbids underscores in unit names, so each year is registered as
// `dollarsYYYY` and aliased from `dollars_YYYY` for Frink parity.
// See inflationUnits.ts for source, anchor, and refresh notes.
registerInflationUnits(safeCreate, UNIT_ALIASES)

/**
 * SI prefixes - both full names and abbreviations
 * Maps prefix -> multiplier exponent (power of 10)
 */
const SI_PREFIXES: Record<string, { abbrev: string; power: number }> = {
  // Large
  yotta: { abbrev: 'Y', power: 24 },
  zetta: { abbrev: 'Z', power: 21 },
  exa: { abbrev: 'E', power: 18 },
  peta: { abbrev: 'P', power: 15 },
  tera: { abbrev: 'T', power: 12 },
  giga: { abbrev: 'G', power: 9 },
  mega: { abbrev: 'M', power: 6 },
  kilo: { abbrev: 'k', power: 3 },
  hecto: { abbrev: 'h', power: 2 },
  deca: { abbrev: 'da', power: 1 },
  deka: { abbrev: 'da', power: 1 }, // alternate spelling
  // Small
  deci: { abbrev: 'd', power: -1 },
  centi: { abbrev: 'c', power: -2 },
  milli: { abbrev: 'm', power: -3 },
  micro: { abbrev: 'u', power: -6 }, // also μ but we use 'u'
  nano: { abbrev: 'n', power: -9 },
  pico: { abbrev: 'p', power: -12 },
  femto: { abbrev: 'f', power: -15 },
  atto: { abbrev: 'a', power: -18 },
  zepto: { abbrev: 'z', power: -21 },
  yocto: { abbrev: 'y', power: -24 },
}

/**
 * Abbreviated prefixes that may be glued onto a unit mathjs doesn't prefix
 * itself (`Gyr`, `kft`, `MUSD`). Only the large ones: nobody writes `mday`, and
 * every extra letter here turns more typos into plausible-looking units.
 */
const LARGE_ABBREV_PREFIXES: Record<string, string> = { k: 'kilo', M: 'mega', G: 'giga', T: 'tera' }

/** Shortest base a spelled-out prefix may attach to: `exam` is not exa-meters. */
const MIN_LONG_PREFIX_BASE = 3

/** Parse a unit string, returning null instead of throwing on an unknown unit. */
function tryParseUnit(unitStr: string): Unit | null {
  if (!unitStr || unitStr.trim() === '') return null
  try {
    return mathjsUnit(unitStr)
  } catch {
    return null
  }
}

/** Remove a plural suffix from a unit name (feet → foot, meters → meter). */
function removePlural(unitStr: string): string {
  const irregulars: Record<string, string> = { feet: 'foot', inches: 'inch' }
  const irregular = irregulars[unitStr.toLowerCase()]
  if (irregular) return irregular
  return unitStr.length > 1 && unitStr.endsWith('s') ? unitStr.slice(0, -1) : unitStr
}

/** Resolve a name without prefix guessing: alias, exact name, or plural. */
function resolvePlainName(name: string): string | null {
  for (const candidate of [name, removePlural(name)]) {
    // hasOwn: a bare lookup would find `constructor` on Object.prototype
    if (Object.prototype.hasOwnProperty.call(UNIT_ALIASES, candidate)) return UNIT_ALIASES[candidate]
    if (tryParseUnit(candidate)) return candidate
  }
  return null
}

/**
 * Resolve `name` as an SI prefix on a known unit, registering the combination
 * with mathjs. The base must be a single unit without a prefix of its own —
 * otherwise unknown abbreviations decompose into doubly-prefixed nonsense
 * (`mpg` → milli-picogram, `cfm` → centi-femtometer) and silently change
 * dimension instead of being reported as unknown.
 */
function resolvePrefixedName(name: string): string | null {
  const lower = name.toLowerCase()
  const splits: Array<[prefix: string, base: string]> = []
  for (const prefix of Object.keys(SI_PREFIXES)) {
    const base = name.slice(prefix.length)
    if (lower.startsWith(prefix) && base.length >= MIN_LONG_PREFIX_BASE) splits.push([prefix, base])
  }
  const abbreviated = LARGE_ABBREV_PREFIXES[name[0]]
  // `in` is excluded because kin/Min/Gin/Tin are words, not inches.
  if (abbreviated && name.length > 2 && name.slice(1) !== 'in') {
    splits.push([abbreviated, name.slice(1)])
  }

  for (const [prefix, base] of splits) {
    const resolved = resolvePlainName(base)
    const parts = resolved ? unitParts(tryParseUnit(resolved)) : []
    if (parts.length !== 1 || parts[0].power !== 1 || parts[0].prefix.name !== '') continue
    if ((parts[0].unit.offset ?? 0) !== 0) continue // kilo-degC means nothing
    const { abbrev, power } = SI_PREFIXES[prefix]
    const combined = abbrev + removePlural(base)
    if (!tryParseUnit(combined)) {
      mathjsCreateUnit(combined, `1e${power} ${resolved}`)
    }
    return combined
  }
  return null
}

// Only successes are cached: a label registered later can make a name valid.
const resolvedNames = new Map<string, string>()

/** Resolve a single unit name to its mathjs spelling, or null if unknown. */
export function resolveUnitName(name: string): string | null {
  const cached = resolvedNames.get(name)
  if (cached !== undefined) return cached
  const resolved = resolvePlainName(name) ?? resolvePrefixedName(name)
  if (resolved !== null) resolvedNames.set(name, resolved)
  return resolved
}

const UNIT_TOKEN_RE = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[^\s\d()^*/.+-][^\s()^*/.+-]*/gi

/**
 * Normalize a unit string (a name or a compound like `kcal/day`)
 * to one mathjs can parse, resolving each name in it. Unknown names are left
 * in place so that mathjs reports them.
 */
export function normalizeUnit(unitStr: string): string {
  const original = unitStr?.trim() ?? ''
  if (original === '') return ''
  const whole = resolveUnitName(original)
  if (whole !== null) return whole

  return original.replace(UNIT_TOKEN_RE, (token) => {
    if (/^[\d.]/.test(token)) return token
    // Parenthesized so a compound alias keeps its meaning: `J/mph`, `mph^2`.
    const resolved = resolveUnitName(token)
    if (resolved === null) return token
    return /[\s/^]/.test(resolved) ? `(${resolved})` : resolved
  })
}

/**
 * Parse a unit string with aliases, plurals and SI prefixes resolved.
 * @throws Error if it names an unknown unit, or embeds a number: `336 hour`
 *   is a quantity, and using it as a unit would silently drop the 336.
 */
export function parseUnit(unitStr: string): Unit {
  const normalized = normalizeUnit(unitStr)
  const parsed = normalized === '' ? mathjsUnit('') : parseAlgebraic(normalized)
  const value = (parsed as unknown as { value: number | null }).value
  if (value !== null && value !== undefined) {
    const { scale } = unitScale(parsed)
    if (Math.abs(value - scale) > 1e-9 * Math.abs(scale)) {
      throw new Error(`"${unitStr}" contains a number, so it is a quantity rather than a unit`)
    }
    // `1/s`: drop the literal 1, which mathjs would print in every display.
    ;(parsed as unknown as { value: null }).value = null
  }
  return parsed
}

/** mathjs can't raise a parenthesized group to a power, so do that part here. */
function parseAlgebraic(str: string): Unit {
  const group = /\(([^()]*)\)\^(-?\d+(?:\.\d+)?)/
  let expanded = str
  for (let m = group.exec(expanded); m; m = group.exec(expanded)) {
    const powered = (mathjsUnit(m[1]) as unknown as { pow(n: number): Unit }).pow(Number(m[2]))
    expanded = expanded.replace(m[0], () => `(${powered.toString()})`)
  }
  return mathjsUnit(expanded)
}

interface UnitPart {
  unit: { name: string; value: unknown; offset?: number; dimensions: number[] }
  prefix: { name: string; value: number }
  power: number
}

/** The factors of a mathjs unit (`km/hr` → km^1, hr^-1). */
export function unitParts(u: Unit | null): UnitPart[] {
  return ((u as unknown as { units?: UnitPart[] } | null)?.units ?? []) as UnitPart[]
}

/**
 * Whether `u` measures from an offset zero (degC, degF). Only a bare
 * temperature does: in a compound such as `J/degC` the degree is an interval.
 */
export function isAffineUnit(u: Unit): boolean {
  const parts = unitParts(u)
  return parts.length === 1 && parts[0].power === 1 && Number(parts[0].unit.offset ?? 0) !== 0
}

/** A unit definition's size. mathjs uses Fractions for some, and `i` for VAR. */
function magnitude(value: unknown): number {
  const complex = value as { re?: number; im?: number }
  return typeof complex?.im === 'number' ? Math.hypot(complex.re ?? 0, complex.im) : Number(value)
}

/**
 * How `u` maps to SI: `si = value * scale + offset`. This is the single source
 * of truth for unit magnitudes — everything that mixes units goes through it.
 */
export function unitScale(u: Unit): { scale: number; offset: number } {
  let scale = 1
  for (const part of unitParts(u)) {
    scale *= Math.pow(magnitude(part.unit.value) * part.prefix.value, part.power)
  }
  return { scale, offset: isAffineUnit(u) ? mathjsUnit(0, u.toString()).toNumber('K') : 0 }
}

/**
 * Track dynamically registered label units (custom units like `points, `widgets)
 * These are registered as mathjs base units on-the-fly when first used.
 */
const registeredLabelUnits = new Set<string>()

/**
 * Register a custom label unit as a mathjs base unit if not already registered.
 * This allows undefined custom units (like 100 `points) to work without
 * requiring prior definition.
 *
 * Each label becomes its own unique dimension, so `points + `widgets will
 * correctly error as incompatible units.
 */
export function ensureLabelUnitRegistered(labelName: string): void {
  if (registeredLabelUnits.has(labelName)) return

  // A label colliding with an existing unit (`day, `kg) would crash inside
  // mathjs with a raw "unit already exists" error — reject it legibly.
  if (resolveUnitName(labelName) !== null) {
    throw new Error(
      `Cannot use \`${labelName} as a custom unit: "${labelName}" is already a unit`,
    )
  }

  mathjsCreateUnit(labelName, { baseName: labelName })
  registeredLabelUnits.add(labelName)
}

/** Whether a mathjs unit reduces to SI; `beat, USD and FLOP have their own dimensions. */
export function hasSIForm(name: string): boolean {
  try {
    mathjsUnit(1, name).toSI()
    return true
  } catch {
    return false
  }
}

/**
 * Get all known unit names for autocomplete and error suggestions:
 * mathjs's live unit registry (which already includes everything we register
 * via `mathjsCreateUnit` — currencies, lightyear, inflation units, …) plus our
 * informal aliases (`mph`, `kcal`, `ly`, …).
 */
export function getKnownUnitNames(): string[] {
  const builtin = Object.keys((Unit as unknown as { UNITS: Record<string, unknown> }).UNITS)
  return [...new Set([...Object.keys(UNIT_ALIASES), ...builtin])]
}

/**
 * Ad-hoc units from quantity conversion targets (`10 L as 4 gallons`,
 * `3e9 USD as billion USD`). Each is a REAL derived mathjs unit — defined
 * like `fortnight = 336 hour` — so results keep their dimensions and
 * convert back (`(10 L as 4 gal) as L` → 10 L). mathjs names must be
 * alphanumeric, so the unit gets a mangled name and its source text is
 * substituted back in at display time via `displayUnit`.
 */
const ADHOC_PREFIX = 'nfadhoc'
const adhocByKey = new Map<string, string>()
const adhocLabels = new Map<string, string>()

/**
 * Register (or reuse) the ad-hoc unit `definition` (a mathjs unit string like
 * `4 gal` or `1000000000`) displayed as `label`. Returns its mathjs name.
 */
export function ensureAdhocUnit(definition: string, label: string): string {
  const key = `${label}\u0000${definition}`
  const existing = adhocByKey.get(key)
  if (existing) return existing
  const name = `${ADHOC_PREFIX}${adhocByKey.size + 1}`
  mathjsCreateUnit(name, { definition })
  adhocByKey.set(key, name)
  adhocLabels.set(name, label)
  return name
}

const ADHOC_NAME_RE = new RegExp(`\\b${ADHOC_PREFIX}\\d+\\b`, 'g')

/**
 * A unit string for display: ad-hoc unit names are replaced by their source
 * labels. A label that would read ambiguously next to the value or other
 * units — one containing a number (`4 gallons`, `tank / 2`) or with spaces
 * inside a compound — is parenthesized: `0.66 (4 gallons)`, `3 billion USD`.
 */
export function displayUnit(u: Unit | string): string {
  const str = typeof u === 'string' ? u : u.toString()
  if (!str.includes(ADHOC_PREFIX)) return str
  return str.replace(ADHOC_NAME_RE, (name) => {
    const label = adhocLabels.get(name)
    if (!label) return name
    const alone = str.trim() === name
    // A digit anywhere means a number sits in the label (`4 gallons`,
    // `tank / 2`), which would read as part of the value — `1.32 tank / 2`.
    const isWrapped = /^\(.*\)$/.test(label)
    const needsParens = !isWrapped && (/\d/.test(label) || (!alone && /\s/.test(label)))
    return needsParens ? `(${label})` : label
  })
}
