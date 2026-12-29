import Papa from 'papaparse'
import { currencies } from './metrics.js'
export { currencies }

export const MAX_CSV_BYTES = 1024 * 1024
export const MAX_CSV_ROWS = 10000

const csvFields = {
  orders: ['order_id', 'order_value'],
  claims: ['order_id', 'channel', 'claimed_value'],
}

export const reviewFlags = {
  repeatedOrder: {
    label: 'Repeated store rows',
    action:
      'Check whether the store export contains line items or repeated orders. Keep one total per order.',
  },
  repeatedClaim: {
    label: 'Repeated channel claims',
    action:
      'Check that the channel received one conversion per order. Review event IDs and duplicate imports.',
  },
  overlap: {
    label: 'Cross-channel overlap',
    action: 'Review the channels’ attribution windows and event sources for this order.',
  },
  unmatched: {
    label: 'Claim without a store order',
    action:
      'Check the order ID, export dates, and whether the store export includes cancellations.',
  },
  unclaimed: {
    label: 'Store order without a claim',
    action:
      'Confirm the order was expected to have a claim, then check tracking coverage and export dates.',
  },
  mismatch: {
    label: 'Value mismatch',
    action: 'Compare how each export handles discounts, refunds, shipping, and tax.',
  },
}

export const example = {
  orders: `order_id,order_value,currency
1001,89.00,USD
1002,120.00,USD
1003,45.50,USD
1003,45.50,USD
1004,64.00,USD
1005,32.00,USD
1005,35.00,USD`,
  claims: `order_id,channel,claimed_value,currency
1001,Google Ads,89.00,USD
1002,Meta Ads,120.00,USD
1002,Google Ads,120.00,USD
1003,Affiliate network,42.00,USD
1003,Affiliate network,42.00,USD
1005,TikTok Ads,35.00,USD
1006,Google Ads,50.00,USD`,
}

function amountPrecision(currency) {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits
}

function readAmount(rawValue, precision) {
  const parts = /^(\d{1,7})(?:\.(\d+))?$/.exec(rawValue)
  if (!parts || (parts[2]?.length ?? 0) > precision) return null
  const fraction = (parts[2] ?? '').padEnd(precision, '0')
  return Number(parts[1]) * 10 ** precision + Number(fraction)
}

function hasValidLabel(value, maxLength) {
  return value.length > 0 && value.length <= maxLength && !/[\u0000-\u001f\u007f]/.test(value)
}

export function parseReconciliationCsv(text, source, currency) {
  if (!currencies.includes(currency)) throw new Error('Select a valid currency.')
  const fields = csvFields[source]
  if (!fields) throw new Error('Choose store orders or channel claims.')
  if (text.length > MAX_CSV_BYTES || new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    throw new Error('Use a CSV up to 1 MiB.')
  }

  // Papa's preview limit counts blank lines before removing them. Count complete
  // CSV records instead so a valid file cannot silently lose its last orders.
  const data = []
  Papa.parse(text, {
    delimiter: ',',
    step({ data: record, errors }) {
      if (errors.length) throw new Error('Check the CSV for unclosed quotes or invalid formatting.')
      if (record.every((field) => !field.trim())) return
      if (data.length > MAX_CSV_ROWS) throw new Error('Use up to 10,000 data rows per CSV.')
      data.push(record)
    },
  })

  const [header = [], ...records] = data
  const columns = header.map((value) => value.trim().toLowerCase())
  const required = fields.join(', ')
  if (
    !fields.every((field) => columns.includes(field)) ||
    new Set(columns).size !== columns.length ||
    columns.some((field) => !fields.includes(field) && field !== 'currency')
  ) {
    throw new Error(
      `Use the header fields ${required} and an optional currency column. Remove any other columns.`,
    )
  }

  const idColumn = columns.indexOf('order_id')
  const currencyColumn = columns.indexOf('currency')
  const channelColumn = columns.indexOf('channel')
  const valueField = fields.at(-1)
  const valueColumn = columns.indexOf(valueField)
  const precision = amountPrecision(currency)

  return records.map((record, index) => {
    const prefix = `Data row ${index + 1}`
    if (record.length !== columns.length) {
      throw new Error(`${prefix} needs ${columns.length} comma-separated fields.`)
    }
    const id = record[idColumn].trim()
    if (!hasValidLabel(id, 120)) {
      throw new Error(`${prefix} needs a single-line order_id of up to 120 characters.`)
    }
    if (currencyColumn >= 0 && record[currencyColumn].trim().toUpperCase() !== currency) {
      throw new Error(`${prefix} has a currency that differs from the selected ${currency}.`)
    }
    const value = readAmount(record[valueColumn].trim(), precision)
    if (value === null) {
      const decimals = precision ? `up to ${precision} decimal places` : 'whole units'
      throw new Error(
        `${prefix} needs a nonnegative ${valueField} below 10,000,000, using ${decimals} without a currency symbol or thousands separator.`,
      )
    }
    if (channelColumn < 0) return { id, value }
    const channel = record[channelColumn].trim()
    if (!hasValidLabel(channel, 80)) {
      throw new Error(`${prefix} needs a single-line channel name of up to 80 characters.`)
    }
    return { id, value, channel }
  })
}

export function reconcileOrders(orders, claims) {
  const groups = new Map()
  const counts = Object.fromEntries(Object.keys(reviewFlags).map((key) => [key, 0]))
  const summary = {
    storeOrders: 0,
    matchedOrders: 0,
    idsToReview: 0,
    storeValue: 0,
    conflictingOrders: 0,
  }

  function groupFor(id) {
    if (!groups.has(id))
      groups.set(id, { id, orderRows: 0, orderValues: new Set(), channels: new Map() })
    return groups.get(id)
  }

  for (const { id, value } of orders) {
    const group = groupFor(id)
    group.orderRows += 1
    group.orderValues.add(value)
  }
  for (const { id, channel, value } of claims) {
    const { channels } = groupFor(id)
    const key = channel.toLowerCase()
    if (!channels.has(key)) channels.set(key, { channel, rows: 0, values: new Set() })
    const claim = channels.get(key)
    claim.rows += 1
    claim.values.add(value)
  }

  const results = Array.from(groups.values(), (group) => {
    const orderValues = [...group.orderValues]
    const orderValue = orderValues.length === 1 ? orderValues[0] : null
    const channels = Array.from(group.channels.values(), (claim) => ({
      ...claim,
      values: [...claim.values],
    }))
    const flags = []
    if (group.orderRows > 1) flags.push('repeatedOrder')
    if (channels.some((claim) => claim.rows > 1)) flags.push('repeatedClaim')
    if (channels.length > 1) flags.push('overlap')
    if (!group.orderRows) flags.push('unmatched')
    if (!channels.length) flags.push('unclaimed')
    if (
      orderValue !== null &&
      channels.some((claim) => claim.values.some((value) => value !== orderValue))
    ) {
      flags.push('mismatch')
    }

    for (const flag of flags) counts[flag] += 1
    if (flags.length) summary.idsToReview += 1
    if (group.orderRows) summary.storeOrders += 1
    if (group.orderRows && channels.length) summary.matchedOrders += 1
    if (orderValues.length > 1) summary.conflictingOrders += 1
    if (orderValue !== null) summary.storeValue += orderValue

    return { id: group.id, orderRows: group.orderRows, orderValues, orderValue, channels, flags }
  })

  return { results, counts, summary }
}

export function moneyFormatter(currency) {
  const formatter = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  })
  const divisor = 10 ** formatter.resolvedOptions().maximumFractionDigits
  return (value) => formatter.format(value / divisor)
}

export function exportReconciliationCsv(results, currency) {
  const precision = amountPrecision(currency)
  const amount = (value) => (value / 10 ** precision).toFixed(precision)
  return Papa.unparse(
    [
      [
        'order_id',
        'currency',
        'store_value',
        'store_rows',
        'store_values_observed',
        'claim_details',
        'findings',
      ],
      ...results.map((result) => [
        result.id,
        currency,
        result.orderValue === null ? '' : amount(result.orderValue),
        result.orderRows,
        result.orderValues.map(amount).join(' | '),
        result.channels
          .map(
            (claim) =>
              `${claim.channel} (${claim.rows} rows): ${claim.values.map(amount).join(' / ')}`,
          )
          .join(' | '),
        result.flags.map((flag) => reviewFlags[flag].label).join(' | '),
      ]),
    ],
    { escapeFormulae: /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u },
  )
}
