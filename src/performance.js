import Papa from 'papaparse'
import { currencies, decimals } from './metrics.js'

export const maxRows = 2000
export const fields = {
  campaign: 'Campaign',
  channel: 'Channel',
  spend: 'Spend',
  impressions: 'Impressions',
  clicks: 'Clicks',
  conversions: 'Conversions',
  revenue: 'Revenue',
}

const headers = {
  campaign: ['campaign', 'campaign name'],
  channel: ['channel', 'platform', 'source', 'publisher platform'],
  spend: ['spend', 'cost', 'amount spent', 'ad spend'],
  impressions: ['impressions', 'impr'],
  clicks: ['clicks', 'link clicks', 'clicks all'],
  conversions: ['conversions', 'purchases', 'website purchases', 'results'],
  revenue: [
    'revenue',
    'conversion value',
    'conv value',
    'purchase conversion value',
    'purchases conversion value',
    'website purchases conversion value',
  ],
  currency: ['currency', 'currency code', 'account currency'],
}

const symbols = {
  '€': ['EUR'],
  '£': ['GBP'],
  '₹': ['INR'],
  '¥': ['JPY', 'CNY'],
  $: ['USD', 'AUD', 'CAD', 'NZD', 'MXN', 'SGD', 'HKD', 'TWD', 'ARS', 'CLP', 'COP'],
}
const currencySuffix = /\(([a-z]{3})\)\s*$/i
const normalize = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// Google Ads exports can include a report title and a date range above the header.
export function importCampaigns(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const start = lines
    .slice(0, 10)
    .findIndex((line) =>
      line
        .split(/[,;\t]/)
        .some((cell) => headers.spend.includes(normalize(cell.replace(/\([a-z]{3}\)/i, '')))),
    )
  if (start < 0) throw new Error('Include a Spend, Cost or Amount spent column in the CSV.')
  const header = lines[start]
  const delimiter = ['\t', ';', ','].find((separator) => header.includes(separator))
  if (!delimiter) throw new Error('Use a comma, tab or semicolon between columns.')
  const parsed = Papa.parse(lines.slice(start).join('\n'), { delimiter, skipEmptyLines: 'greedy' })
  if (parsed.errors.length) throw new Error('Check CSV quotes and delimiters, then import again.')
  const [labels, ...records] = parsed.data
  const names = labels.map((label) => {
    // Meta's "Clicks (all)" and "Link clicks" have different denominators.
    const base = normalize(label.replace(currencySuffix, ''))
    return headers.spend.includes(base) || headers.revenue.includes(base) ? base : normalize(label)
  })
  const index = {}
  for (const [key, aliases] of Object.entries(headers)) {
    index[key] = aliases.map((alias) => names.indexOf(alias)).find((position) => position >= 0)
  }
  if (index.spend == null) throw new Error('Check the heading for the Spend column.')
  if (names.filter((name) => headers.spend.includes(name)).length > 1) {
    throw new Error('Use a single spend column per row.')
  }
  for (const key of ['impressions', 'clicks', 'conversions', 'revenue']) {
    const position = index[key]
    if (position != null && names.lastIndexOf(names[position]) !== position) {
      throw new Error(`Use a single ${fields[key]} column. Check for duplicate headings.`)
    }
  }

  const detectedCurrencies = new Set()
  const currencyColumns = names.flatMap((name, i) => (headers.currency.includes(name) ? [i] : []))
  const headingSymbols = []
  const notes = []
  const rows = []
  let excluded = 0
  for (const key of ['spend', 'revenue']) {
    const heading = labels[index[key]]
    if (!heading) continue
    const code = heading.match(currencySuffix)?.[1]
    if (code) detectedCurrencies.add(code.toUpperCase())
    for (const symbol of heading.match(/\p{Sc}/gu) || []) {
      headingSymbols.push(symbol)
      if (symbols[symbol]?.length === 1) detectedCurrencies.add(symbols[symbol][0])
    }
  }
  for (const [i, record] of records.entries()) {
    const values = record.map((value) => value.trim())
    const campaign = values[index.campaign] || ''
    if ([campaign, values[0]].some((value) => /^(?:grand )?total(?:\s*:|$)/i.test(value))) {
      excluded++
      continue
    }
    if (values.length !== labels.length) {
      throw new Error(
        `CSV row ${i + start + 2} has a different number of columns. Quote fields containing commas.`,
      )
    }
    for (const column of currencyColumns) {
      if (values[column]) detectedCurrencies.add(values[column].toUpperCase())
    }
    const row = {}
    for (const key of Object.keys(fields)) {
      const value = values[index[key]] || ''
      row[key] = /^(?:--?|—|n\/a)$/i.test(value) ? '' : value
    }
    rows.push(row)
  }
  if (!rows.length || rows.length > maxRows)
    throw new Error(`Import between 1 and ${maxRows} data rows.`)
  if (detectedCurrencies.size > 1)
    throw new Error('Convert all spend and revenue to one currency before importing.')
  const [currency] = detectedCurrencies
  if (currency && !currencies.includes(currency))
    throw new Error('Convert values to a supported report currency first.')
  if (headingSymbols.some((symbol) => !symbols[symbol]?.includes(currency)))
    throw new Error('Use a matching three-letter currency code in the spend and revenue headings.')
  if (excluded) notes.push(`Skipped ${excluded} total row(s).`)
  if (names[index.conversions] === 'results')
    notes.push('Results count as conversions. Check they all measure the same action.')
  const mapped = ['spend', 'clicks', 'conversions', 'revenue']
    .filter((key) => index[key] != null)
    .map((key) => labels[index[key]].trim())
  notes.push('Using ' + mapped.join(', ') + '.')
  return { rows, currency, notes }
}

// API conversions can be fractional enough to use exponent notation in JSON.
// Keep decimal CSVs round-trippable without accepting arbitrary numeric syntax from a file.
const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 21 })
export function reportValue(value) {
  return typeof value === 'number' && value !== 0 && Math.abs(value) < 1e-6
    ? decimal.format(value)
    : value
}

function readNumber(
  raw,
  label,
  { required = false, integer = false, positive = false, signed = false, currency } = {},
) {
  let value = String(reportValue(raw) ?? '').trim()
  if (!value && !required) return null
  const symbol = value[0]
  if (symbols[symbol]) {
    if (!currency) throw new Error(`${label} cannot include a currency symbol.`)
    if (!symbols[symbol].includes(currency))
      throw new Error(`${label} uses ${symbol}. Convert monetary values to ${currency} first.`)
    value = value.slice(1).trim()
  }
  if (!/^-?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(value)) {
    throw new Error(`${label} needs a number. Use a decimal point and commas only for thousands.`)
  }
  const number = Number(value.replaceAll(',', ''))
  if (Math.abs(number) > 1e12) throw new Error(`${label} exceeds the supported range.`)
  if (integer && !Number.isInteger(number)) throw new Error(`${label} must be a whole number.`)
  if (positive && number <= 0) throw new Error(`${label} must be greater than zero.`)
  if (!signed && number < 0) throw new Error(`${label} cannot be negative.`)
  return number
}

function readRow(row, i, currency) {
  const clean = {
    campaign: row.campaign?.trim() || 'Row ' + (i + 1),
    channel: row.channel?.trim() || 'Unspecified',
  }
  for (const key of ['spend', 'impressions', 'clicks', 'conversions', 'revenue']) {
    clean[key] = readNumber(row[key], `Row ${i + 1} · ${fields[key]}`, {
      currency: key === 'spend' || key === 'revenue' ? currency : undefined,
      required: key === 'spend',
      integer: key === 'impressions' || key === 'clicks',
      signed: key === 'revenue',
    })
  }
  return clean
}

// An incomplete column cannot provide a denominator for a blended rate.
function sum(rows) {
  const result = {}
  for (const key of ['spend', 'impressions', 'clicks', 'conversions', 'revenue']) {
    result[key] = rows.some((row) => row[key] == null)
      ? null
      : rows.reduce((total, row) => total + row[key], 0)
  }
  return result
}

function ratio(value, base, factor = 1) {
  return value != null && base > 0 ? (value / base) * factor : null
}

function measure(row, targets, halfUnit) {
  const { spend, impressions, clicks, conversions, revenue } = row
  const cpa = ratio(spend, conversions)
  const roas = ratio(revenue, spend)
  const contribution =
    targets.margin != null && revenue != null ? (revenue * targets.margin) / 100 - spend : null
  const checks = []
  if (spend > 0 && impressions === 0)
    checks.push('Check missing delivery data against billed spend.')
  if (clicks > impressions && impressions != null)
    checks.push('Check whether clicks and impressions cover the same dates.')
  if (conversions > clicks && clicks != null)
    checks.push('Review view-through credit and multiple actions per click.')
  if (spend > 0 && conversions === 0)
    checks.push('No conversions. Test the event and check reporting lag before adding spend.')
  if (cpa != null && targets.cpa != null && cpa > targets.cpa * (1 + 1e-10))
    checks.push(
      `CPA is ${displayGap(cpa, targets.cpa)} above target. Compare click cost with checkout or form completion.`,
    )
  if (roas != null && targets.roas != null && roas < targets.roas * (1 - 1e-10))
    checks.push(
      `ROAS is ${displayGap(roas, targets.roas)} below target. Check order values and refunds before scaling.`,
    )
  if (contribution != null && contribution <= -halfUnit)
    checks.push('Margin fails to cover spend. Recheck unit costs and the bid limit.')
  if (!checks.length && conversions == null && revenue == null)
    checks.push('Add outcomes to judge efficiency.')
  return {
    ...row,
    ctr: ratio(clicks, impressions, 100),
    cpm: ratio(spend, impressions, 1000),
    cpc: ratio(spend, clicks),
    cvr: ratio(conversions, clicks, 100),
    cpa,
    roas,
    contribution,
    checks,
  }
}

function displayGap(value, target) {
  const percent = Math.abs(value / target - 1) * 100
  return percent < 0.1 ? 'less than 0.1%' : percent.toFixed(1) + '%'
}

export function auditCampaigns(input, settings = {}) {
  if (!input.length) throw new Error('Enter at least one campaign.')
  const currency = settings.currency || 'USD'
  if (!currencies.includes(currency)) throw new Error('Select a supported report currency.')
  const targets = {
    currency,
    cpa: readNumber(settings.cpa, 'Target CPA', { positive: true, currency }),
    roas: readNumber(settings.roas, 'Target ROAS', { positive: true }),
    margin: readNumber(settings.margin, 'Contribution margin', { positive: true }),
  }
  if (targets.margin > 100) throw new Error('Contribution margin cannot exceed 100%.')
  const budget = readNumber(settings.budget, 'Total budget', { positive: true, currency })
  const days = readNumber(settings.days, 'Flight days', { positive: true, integer: true })
  const elapsed = readNumber(settings.elapsed, 'Days elapsed', { positive: true, integer: true })
  const rows = input.map((row, i) => readRow(row, i, currency))
  // Only flag losses large enough to appear at the report currency's precision.
  const halfUnit = 0.5 / 10 ** decimals(currency)
  const measureRow = (row) => measure(row, targets, halfUnit)
  const total = measureRow(sum(rows))
  const groups = new Map()
  for (const row of rows) {
    const name = row.channel.toLowerCase()
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(row)
  }
  const channels = Array.from(groups.values(), (group) =>
    measureRow({ channel: group[0].channel, ...sum(group) }),
  )
  let pace = null
  if (budget != null || days != null || elapsed != null) {
    if (!budget || !days || !elapsed)
      throw new Error('For pacing, enter the total budget, flight days and elapsed days together.')
    if (elapsed > days) throw new Error('Days elapsed cannot exceed flight days.')
    const remaining = Number((budget - total.spend).toFixed(8))
    pace = {
      budget,
      days,
      elapsed,
      remaining,
      expected: (budget * elapsed) / days,
      projected: (total.spend * days) / elapsed,
      daily: ratio(Math.max(0, remaining), days - elapsed),
    }
  }
  return { targets, pace, total, channels, rows: rows.map(measureRow) }
}

export function auditExportRows({ rows, total, pace, targets }) {
  return [...rows, { ...total, campaign: 'Total', channel: 'All' }].map((row) => ({
    Campaign: row.campaign,
    Channel: row.channel,
    Currency: targets.currency,
    Spend: row.spend,
    Impressions: row.impressions,
    Clicks: row.clicks,
    Conversions: row.conversions,
    Revenue: row.revenue,
    'CTR (%)': row.ctr,
    CPM: row.cpm,
    CPC: row.cpc,
    'CVR (%)': row.cvr,
    CPA: row.cpa,
    ROAS: row.roas,
    'Contribution after ads': row.contribution,
    Checks: row.checks.join(' '),
    'Target CPA': targets.cpa,
    'Target ROAS': targets.roas,
    'Margin (%)': targets.margin,
    'Report budget': pace?.budget,
    'Flight days': pace?.days,
    'Days elapsed': pace?.elapsed,
  }))
}
