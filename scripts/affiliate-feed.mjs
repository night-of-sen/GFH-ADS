import Papa from 'papaparse'

export const source = {
  repo: 'adtoolbench/ai-ad-tools-dataset',
  branch: 'main',
  path: 'tools.csv',
}

const requiredColumns = [
  'name',
  'slug',
  'category',
  'affiliate_program',
  'affiliate_commission',
  'affiliate_terms',
  'affiliate_checked_date',
  'adtoolbench_url',
]
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function parseRate(rate, terms) {
  const explicitRange =
    /^(\d+(?:\.\d+)?)\s*%?\s*[–—-]\s*(\d+(?:\.\d+)?)\s*%(?:\s+recurring)?$/i.exec(rate)
  const statedRate = /^(up to\s+)?(\d+(?:\.\d+)?)\s*%(?:\s+recurring(?: on all payments)?)?$/i.exec(
    rate,
  )
  const termsRange = /^(\d+(?:\.\d+)?)\s*%?\s*[–—-]\s*(\d+(?:\.\d+)?)\s*%/.exec(terms)
  const range = explicitRange ?? termsRange
  if (range) {
    const [value, high] = range.slice(1).map(Number)
    if (
      value < high &&
      high <= 100 &&
      (!statedRate || [value, high].includes(Number(statedRate[2])))
    ) {
      return { value, high, maximum: false }
    }
    return null
  }
  if (!statedRate) return null
  const value = Number(statedRate[2])
  if (value > 100) return null
  const maximum =
    Boolean(statedRate[1]) ||
    Array.from(terms.matchAll(/\bup to\s+(\d+(?:\.\d+)?)\s*%/gi)).some(
      (match) => Number(match[1]) === value,
    )
  return { value, maximum }
}

function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return false
  return new Date(date).toISOString().slice(0, 10) === date
}

function publisherUrl(raw) {
  try {
    const url = new URL(raw)
    if (
      url.protocol === 'https:' &&
      url.hostname === 'adtoolbench.com' &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.pathname.startsWith('/tools/')
    ) {
      return url.href
    }
  } catch {
    return null
  }
  return null
}

export function parseAffiliates(text, revision) {
  if (!/^[a-f\d]{40}$/i.test(revision))
    throw new Error('Use a full source revision for the affiliate CSV.')
  const { data, errors, meta } = Papa.parse(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transform: (value) => value.trim(),
  })
  if (
    errors.length ||
    meta.renamedHeaders ||
    !requiredColumns.every((field) => meta.fields?.includes(field))
  ) {
    throw new Error('The affiliate CSV format has changed.')
  }
  const table = `https://github.com/${source.repo}/blob/${revision}/${source.path}`
  const datasets = []
  const seen = new Set()
  for (const row of data) {
    if (
      row.affiliate_program.toLowerCase() !== 'true' ||
      !slugPattern.test(row.slug) ||
      !row.name ||
      !row.category ||
      !validDate(row.affiliate_checked_date) ||
      /\b(?:404|inconsistent|not confirmed|unverified|discontinued|no longer)\b/i.test(
        row.affiliate_terms,
      )
    ) {
      continue
    }
    const terms = row.affiliate_terms
    const rate = parseRate(row.affiliate_commission, terms)
    const url = publisherUrl(row.adtoolbench_url)
    if (!rate || !url) continue
    if (seen.has(row.slug)) throw new Error(`Duplicate affiliate slug in the feed: ${row.slug}`)
    seen.add(row.slug)
    const detail =
      terms.replace(/\s*;\s*/g, '. ') ||
      'The source lists this rate without a payout duration or eligibility breakdown.'
    datasets.push({
      id: `adtoolbench-${row.slug}`,
      channel: row.name,
      format: 'Affiliate sales',
      period: `Checked ${row.affiliate_checked_date}`,
      publisher: 'AdToolBench',
      url,
      table,
      stat: rate.maximum ? 'Published maximum commission' : 'Published commission',
      notes:
        'Independent publisher snapshot of listed affiliate terms. Market eligibility and account-specific terms come from the operator.',
      credit: 'Adapted from the AdToolBench AI Ad Tools Dataset.',
      license: 'CC BY 4.0',
      rows: [
        {
          market: 'Unspecified',
          industry: row.category,
          metric: 'Commission',
          value: rate.value,
          ...(rate.high === undefined ? {} : { high: rate.high }),
          detail,
        },
      ],
    })
  }
  return datasets
}
