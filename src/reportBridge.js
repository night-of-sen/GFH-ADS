import Papa from 'papaparse'
import { fields, importCampaigns, reportValue } from './performance.js'

const key = 'gfh-report-in-transit'
const lifetime = 2 * 60 * 1000

export function campaignSheet(rows, currency) {
  return rows.map((row) => ({
    ...Object.fromEntries(
      Object.entries(fields).map(([name, title]) => [title, reportValue(row[name]) ?? '']),
    ),
    Currency: currency,
  }))
}

// Keep inputs out of URLs. The destination consumes and deletes the report immediately.
export function sendReport(tool, rows, currency, label, byRow = false) {
  if (!['performance', 'optimize'].includes(tool)) throw new Error('Unknown report tool.')
  const csv = Papa.unparse(campaignSheet(rows, currency))
  if (
    new TextEncoder().encode(csv).length > 2_000_000 ||
    importCampaigns(csv).rows.length !== rows.length
  ) {
    throw new Error('Use a smaller report and remove any rows named Total before transferring.')
  }
  const path = '/tools/' + tool + '/?source=report'
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ csv, currency, label, tool, byRow, expires: Date.now() + lifetime }),
    )
    if (location.hash.startsWith('#/')) location.hash = path
    else location.assign(path)
  } catch {
    throw new Error(
      'This tab cannot transfer data. Download the CSV and import it in the other tool.',
    )
  }
}

export function takeReport() {
  try {
    const text = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    const data = JSON.parse(text)
    const path = location.hash.startsWith('#/')
      ? location.hash.slice(1).split('?')[0]
      : location.pathname
    if (
      !data ||
      path !== '/tools/' + data.tool + '/' ||
      !(data.expires > Date.now()) ||
      typeof data.csv !== 'string' ||
      typeof data.label !== 'string' ||
      data.csv.length > 2_000_000 ||
      data.currency !== importCampaigns(data.csv).currency
    )
      return null
    return { label: data.label, currency: data.currency, csv: data.csv, byRow: data.byRow === true }
  } catch {
    return null
  }
}
