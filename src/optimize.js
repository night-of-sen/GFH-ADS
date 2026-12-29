import Papa from 'papaparse'
import { auditCampaigns, importCampaigns } from './performance.js'
import { currencies, decimals } from './metrics.js'

export const maxChannels = 32
export const maxReportBytes = 2_000_000
export const maxChannelName = 160
const maxMoney = 1e9
const moneyPattern = /^(?:\d+(?:\.\d+)?|\.\d+)$/

export const objectives = {
  conversions: {
    label: 'Conversion volume',
    result: 'Conversions',
    field: 'conversions',
    assumption: 'Cost per conversion',
    sample: 20,
    factor: 1,
  },
  revenue: {
    label: 'Revenue',
    result: 'Revenue',
    field: 'revenue',
    assumption: 'Revenue per currency unit',
    sample: 20,
    factor: 1,
  },
  roas: {
    label: 'Revenue with a ROAS floor',
    result: 'Revenue',
    field: 'revenue',
    assumption: 'Revenue per currency unit',
    sample: 20,
    factor: 1,
  },
  clicks: {
    label: 'Click volume',
    result: 'Clicks',
    field: 'clicks',
    assumption: 'Cost per click',
    sample: 100,
    factor: 1,
  },
  impressions: {
    label: 'Impression volume',
    result: 'Impressions',
    field: 'impressions',
    assumption: 'Cost per 1,000 impressions',
    sample: 1000,
    factor: 1000,
  },
}

export const defaultOptions = {
  currency: 'USD',
  objective: 'conversions',
  budget: '',
  shift: '25',
  taper: '30',
  exploration: '0',
  roasFloor: '2',
  conservative: true,
}

export const example = {
  options: { ...defaultOptions, budget: '12000', shift: '40' },
  channels: [
    {
      name: 'Google Ads',
      current: '5000',
      spend: '5000',
      clicks: '2450',
      impressions: '52000',
      conversions: '220',
      revenue: '18150',
      min: '3500',
      max: '7000',
    },
    {
      name: 'Meta Ads',
      current: '4000',
      spend: '4000',
      clicks: '2200',
      impressions: '102000',
      conversions: '120',
      revenue: '10100',
      min: '2600',
      max: '5200',
    },
    {
      name: 'Microsoft Ads',
      current: '2000',
      spend: '2000',
      clicks: '1150',
      impressions: '21000',
      conversions: '108',
      revenue: '8500',
      min: '1200',
      max: '2800',
    },
    {
      name: 'TikTok Ads',
      current: '1000',
      spend: '1000',
      clicks: '640',
      impressions: '42000',
      conversions: '',
      revenue: '',
    },
  ],
}

function numeric(raw, label, { min = 0, max = 1e12, optional = true, whole = false } = {}) {
  const value = String(raw ?? '').trim()
  if (optional && value === '') return null
  const unsigned = value.startsWith('-') && min < 0 ? value.slice(1) : value
  if (
    !moneyPattern.test(unsigned) ||
    !Number.isFinite(Number(value)) ||
    Number(value) < min ||
    Number(value) > max ||
    (whole && !Number.isInteger(Number(value)))
  ) {
    throw new Error(
      `${label} needs ${whole ? 'a whole number' : 'a number'} from ${min} to ${max}.`,
    )
  }
  return Number(value)
}

function payable(raw, label, places, fallback) {
  const text = String(raw ?? '').trim()
  if (!text && fallback !== undefined) return fallback
  const amount = numeric(text, label, { max: maxMoney, optional: false })
  if ((text.split('.')[1]?.length ?? 0) > places) {
    throw new Error(
      `${label} needs ${places ? 'at most ' + places + ' decimal places' : 'a whole currency unit'}.`,
    )
  }
  return Math.round(amount * 10 ** places)
}

function wholeDecimal(value) {
  return value == null
    ? ''
    : value.toLocaleString('en-US', {
        useGrouping: false,
        maximumSignificantDigits: 21,
      })
}

export function fromPerformanceCsv(text, selectedCurrency, reportCurrency, byRow = false) {
  if (text.length > maxReportBytes || new TextEncoder().encode(text).length > maxReportBytes) {
    throw new Error('Use a performance CSV up to 2 MB.')
  }
  const imported = importCampaigns(text)
  if (reportCurrency && imported.currency && reportCurrency !== imported.currency) {
    throw new Error('The report currency differs from the currency declared inside the CSV.')
  }
  const currency = reportCurrency || imported.currency || selectedCurrency
  const audit = auditCampaigns(imported.rows, { currency })
  if (byRow && audit.rows.length > maxChannels)
    throw new Error('Import up to 32 campaign rows or combine them by channel.')
  const channels = byRow
    ? audit.rows.map((row, index) => ({
        ...row,
        channel: (index + 1 + '. ' + row.channel + ' · ' + row.campaign).slice(0, maxChannelName),
      }))
    : audit.channels
  if (channels.length > maxChannels)
    throw new Error(`Import up to ${maxChannels} distinct channels.`)
  if (channels.some((channel) => channel.channel.length > maxChannelName)) {
    throw new Error(`Use channel names up to ${maxChannelName} characters.`)
  }
  const places = decimals(currency)
  const scale = 10 ** places
  let startingBudget = 0
  const inputs = channels.map((channel) => {
    const units = Math.round(channel.spend * scale)
    startingBudget += units
    return {
      name: channel.channel,
      current: (units / scale).toFixed(places),
      ...Object.fromEntries(
        ['spend', 'impressions', 'clicks', 'conversions', 'revenue'].map((key) => [
          key,
          wholeDecimal(channel[key]),
        ]),
      ),
    }
  })
  if (startingBudget / scale > maxMoney)
    throw new Error(
      'Reduce the imported portfolio to a total spend of 1 billion currency units or less.',
    )
  return {
    currency,
    importedCurrency: reportCurrency || imported.currency || null,
    budget: (startingBudget / scale).toFixed(places),
    channels: inputs,
    notes: imported.notes,
  }
}

function schedule(row, scale, taper) {
  if (!row.model) return []
  const ref = row.model.reference
  const first = Math.min(row.max, ref)
  const second = Math.min(row.max, 2 * ref)
  return [
    { start: 0, end: first, rate: row.model.rate / scale },
    { start: first, end: second, rate: (row.model.rate * taper) / scale },
    { start: second, end: row.max, rate: (row.model.rate * taper ** 2) / scale },
  ].filter((segment) => segment.end > segment.start)
}

function projection(row, amount, scale, taper) {
  if (!row.model || amount === 0) return { central: 0, cautious: 0, modeled: 0 }
  // The baseline may sit above a newly imposed channel cap.
  const bands = schedule({ ...row, max: amount }, scale, taper)
  const central = bands.reduce((sum, band) => sum + (band.end - band.start) * band.rate, 0)
  return { central, cautious: central * row.model.weight, modeled: amount }
}

function totals(rows, selector, scale, taper) {
  const outcome = rows.map((row) => projection(row, selector(row), scale, taper))
  const sum = (key) => outcome.reduce((acc, item) => acc + item[key], 0)
  const spend = rows.reduce((acc, row) => acc + selector(row), 0)
  const modeled = sum('modeled')
  return {
    units: spend,
    modeled,
    unknown: spend - modeled,
    central: modeled > 0 ? sum('central') : null,
    cautious: modeled > 0 ? sum('cautious') : null,
    efficiency: modeled > 0 ? sum('central') / (modeled / scale) : null,
  }
}

export function optimizeBudget(input, settings) {
  const { currency, objective, conservative } = settings
  if (!currencies.includes(currency)) throw new Error('Select a supported currency.')
  if (!Object.hasOwn(objectives, objective)) throw new Error('Select an objective.')
  const target = objectives[objective]
  const places = decimals(currency)
  const scale = 10 ** places
  const budget = payable(settings.budget, 'Total budget', places)
  if (budget <= 0) throw new Error('Total budget must be greater than zero.')
  const shift = numeric(settings.shift, 'Maximum spend shift', {
    max: 100,
    optional: false,
    whole: true,
  })
  const taper =
    1 - numeric(settings.taper, 'Diminishing returns', { max: 100, optional: false }) / 100
  const exploration = payable(settings.exploration, 'New-channel test cap', places, 0)
  const floor =
    objective === 'roas'
      ? numeric(settings.roasFloor, 'Marginal ROAS floor', { max: 1000, optional: false })
      : 0
  if (!input.length || input.length > maxChannels)
    throw new Error(`Enter between 1 and ${maxChannels} channels.`)
  const names = new Set()
  const rows = input.map((entry, index) => {
    const number = index + 1
    const name = String(entry.name ?? '').trim()
    if (!name || name.length > maxChannelName) {
      throw new Error(
        `Enter a channel name of up to ${maxChannelName} characters for row ${number}.`,
      )
    }
    const key = name.toLowerCase()
    if (names.has(key)) throw new Error(`Combine duplicate entries for ${name}.`)
    names.add(key)
    const current = payable(entry.current, `${name} current allocation`, places, 0)
    const mode = entry.mode || 'adjust'
    if (!['adjust', 'lock', 'exclude'].includes(mode)) throw new Error(`Select a mode for ${name}.`)
    const row = { name, current, mode, min: 0, max: 0, model: null, units: 0 }

    const past = numeric(entry.spend, `${name} observed spend`, { max: maxMoney })
    const observed = numeric(
      entry[target.field],
      `${name} recorded ${target.result.toLowerCase()}`,
      {
        min: target.field === 'revenue' ? -1e12 : 0,
        whole: ['clicks', 'impressions'].includes(target.field),
      },
    )
    const assume = numeric(
      entry.assumptions?.[objective === 'roas' ? 'revenue' : objective],
      `${name} assumed efficiency`,
      { min: 0.0001, max: maxMoney },
    )
    const counts =
      target.field === 'revenue'
        ? numeric(entry.conversions, `${name} recorded conversions`)
        : observed
    const anchor = past > 0 ? Math.max(1, Math.round(past * scale)) : current || exploration
    const modeledRate =
      assume != null
        ? target.field === 'revenue'
          ? assume
          : target.factor / assume
        : past > 0 && observed > 0
          ? observed / past
          : null
    if (modeledRate != null && (!Number.isFinite(modeledRate) || modeledRate > 1e12)) {
      throw new Error(`${name} efficiency exceeds the supported range.`)
    }
    if (modeledRate != null && anchor > 0) {
      const weight = conservative
        ? assume != null
          ? 0.6
          : 0.5 + 0.5 * Math.min(1, (counts || 0) / target.sample)
        : 1
      row.model = {
        rate: modeledRate,
        reference: anchor,
        weight,
        basis: assume != null ? 'Assumption' : 'Observed report',
      }
    }

    if (mode === 'exclude') return { ...row, reason: 'Excluded' }
    const minimum = payable(entry.min, `${name} minimum`, places, 0)
    const maximum = payable(entry.max, `${name} maximum`, places, maxMoney * scale)
    if (minimum > maximum) throw new Error(`${name} minimum exceeds its maximum.`)
    if (mode === 'lock' || !row.model) {
      if (current < minimum || current > maximum) {
        throw new Error(
          `${name} current allocation falls outside its bounds. Adjust the bounds or current allocation.`,
        )
      }
      return {
        ...row,
        min: current,
        max: current,
        units: current,
        reason:
          mode === 'lock' ? 'Locked' : 'Held at current · missing positive evidence or assumption',
      }
    }

    const shiftUnits = Math.floor((current * shift) / 100)
    row.min = Math.max(minimum, current - shiftUnits)
    row.max = Math.min(maximum, current > 0 ? current + shiftUnits : exploration)
    if (row.min > row.max) {
      throw new Error(`${name} bounds conflict with the spend-shift limit or new-channel test cap.`)
    }
    row.units = row.min
    row.reason = 'Modeled allocation'
    return row
  })

  const required = rows.reduce((sum, row) => sum + row.min, 0)
  if (required > budget) {
    const amount = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
    }).format(required / scale)
    throw new Error(
      `The bounds require at least ${amount}. Increase the budget or reduce the minimums, locks or shift limits.`,
    )
  }
  const bands = rows
    .flatMap((row, index) =>
      schedule(row, scale, taper)
        .map((segment) => ({
          index,
          available: segment.end - Math.max(row.min, segment.start),
          score: segment.rate * row.model.weight,
        }))
        .filter((segment) => segment.available > 0),
    )
    .sort((a, b) => b.score - a.score || a.index - b.index)
  let remaining = budget - required
  for (const band of bands) {
    if (remaining === 0 || band.score <= 0 || band.score * scale + 1e-12 < floor) break
    const portion = Math.min(remaining, band.available)
    rows[band.index].units += portion
    remaining -= portion
  }
  const current = totals(rows, (row) => row.current, scale, taper)
  const proposed = totals(rows, (row) => row.units, scale, taper)
  const recommendations = rows.map((row) => ({
    ...row,
    currentExpected:
      row.model && row.current > 0 ? projection(row, row.current, scale, taper).central : null,
    proposedExpected:
      row.model && row.units > 0 ? projection(row, row.units, scale, taper).central : null,
    decision:
      row.mode !== 'adjust' || !row.model
        ? row.reason
        : row.units === row.max
          ? 'At maximum'
          : row.units === row.min
            ? 'At minimum'
            : 'Allocated by modeled marginal efficiency',
  }))
  return {
    budget,
    remaining,
    places,
    scale,
    currency,
    objective,
    floor,
    current,
    proposed,
    recommendations,
    shift,
    taperPercent: Number(settings.taper),
    exploration,
    conservative,
  }
}

export function exportRecommendations(result) {
  const amount = (units) => (units / result.scale).toFixed(result.places)
  const lines = result.recommendations.map((row) => ({
    Type: 'Channel',
    Channel: row.name,
    Currency: result.currency,
    Objective: objectives[result.objective].label,
    'Current allocation': amount(row.current),
    'Recommended allocation': amount(row.units),
    Change: (row.units - row.current) / result.scale,
    'Effective minimum': amount(row.min),
    'Effective maximum': amount(row.max),
    'Model reference spend': row.model ? amount(row.model.reference) : '',
    'Data basis': row.model?.basis || 'Protected',
    'Ranking weight': row.model?.weight ?? '',
    'Current modeled outcome': row.currentExpected ?? '',
    'Recommended modeled outcome': row.proposedExpected ?? '',
    Decision: row.decision,
    'Maximum spend shift (%)': result.shift,
    'Diminishing returns (%)': result.taperPercent,
    'New-channel test cap': amount(result.exploration),
    'Marginal ROAS floor': result.objective === 'roas' ? result.floor : '',
    'Unallocated budget': '',
  }))
  lines.push({
    Type: 'Total',
    Channel: 'Portfolio',
    Currency: result.currency,
    Objective: objectives[result.objective].label,
    'Current allocation': amount(result.current.units),
    'Recommended allocation': amount(result.proposed.units),
    Change: (result.proposed.units - result.current.units) / result.scale,
    'Current modeled outcome': result.current.central ?? '',
    'Recommended modeled outcome': result.proposed.central ?? '',
    Decision: 'Modeled scenario',
    'Unallocated budget': amount(result.remaining),
  })
  return Papa.unparse(lines, { escapeFormulae: /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u })
}
