import { campaignSheet } from './reportBridge.js'
import { auditCampaigns, maxRows } from './performance.js'
export const providers = {
  google: {
    name: 'Google Ads',
    docs: 'https://developers.google.com/google-ads/api/docs/oauth/overview',
    scope:
      'Google grants the full Google Ads scope. This connector only lists accounts and reads campaign reports.',
    metric:
      'Clicks, primary conversions and conversion value. Values can include assigned lead values. Confirm that they represent revenue before using ROAS.',
    needs: 'Google OAuth web client and approved Ads developer token',
  },
  meta: {
    name: 'Meta Ads',
    docs: 'https://developers.facebook.com/docs/marketing-api/insights/',
    scope: 'Uses ads_read to list ad accounts and read campaign insights.',
    metric:
      'Link clicks and purchases. Each row uses one purchase action type and the value for that same type. Missing purchase fields stay blank.',
    needs: 'Meta app with Facebook Login and ads_read permission',
  },
  tiktok: {
    name: 'TikTok Ads',
    docs: 'https://business-api.tiktok.com/portal/docs?id=1740302848100353',
    scope:
      'Review the advertiser list and app permissions on TikTok. This connector uses account details and basic campaign reporting only.',
    metric:
      'Reported clicks and conversions for auction campaigns. Revenue is unavailable in this import.',
    needs: 'TikTok for Business app with reporting and advertiser information permissions',
  },
}

export function range(days, date = new Date()) {
  const offset = (n) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - n))
      .toISOString()
      .slice(0, 10)
  return { start: offset(days), end: offset(1) }
}

export const sampleReport = {
  provider: 'example',
  account: 'Example',
  currency: 'USD',
  zone: 'UTC',
  start: '2025-11-01',
  end: '2025-11-30',
  rows: [
    {
      channel: 'Google Ads',
      campaign: 'Brand search',
      spend: 1200,
      impressions: 53000,
      clicks: 2600,
      conversions: 110,
      revenue: 5720,
    },
    {
      channel: 'Google Ads',
      campaign: 'Product search',
      spend: 1600,
      impressions: 81000,
      clicks: 2200,
      conversions: 76,
      revenue: 3952,
    },
    {
      channel: 'Meta Ads',
      campaign: 'Catalog sales',
      spend: 1500,
      impressions: 193000,
      clicks: 1950,
      conversions: 96,
      revenue: 4992,
    },
    {
      channel: 'TikTok Ads',
      campaign: 'Creator video',
      spend: 700,
      impressions: 175000,
      clicks: 1430,
      conversions: 29,
      revenue: null,
    },
  ],
}

export function addReport(reports, report) {
  if (!Array.isArray(report?.rows) || !report.rows.length)
    throw Error('No campaign results for these dates. Try a different date range.')
  const keep = reports.filter(
    (r) =>
      r.provider !== 'example' && (report.provider !== r.provider || report.account !== r.account),
  )
  if (
    keep.some(
      (r) => r.currency !== report.currency || r.start !== report.start || r.end !== report.end,
    )
  )
    throw Error('Use the same reporting dates and currency, or clear the previous results first.')
  const next = [...keep, report]
  if (next.reduce((n, r) => n + r.rows.length, 0) > maxRows)
    throw Error('Combine at most ' + maxRows + ' campaigns. Remove a report first.')
  auditCampaigns(report.rows, { currency: report.currency })
  return next
}

export function accountView(
  reports,
  asRevenue = false,
  { query = '', spent = false, order = 'source' } = {},
) {
  const { currency, start, end } = reports[0]
  const all = reports.flatMap((report) =>
    report.rows.map((r) => ({
      ...r,
      account: report.account,
      zone: report.zone,
      providerValue: report.provider === 'google' ? r.revenue : null,
      revenue: report.provider === 'google' && !asRevenue ? null : r.revenue,
    })),
  )
  const search = query.trim().toLowerCase()
  const rows = all.filter(
    (r) =>
      (!spent || r.spend > 0) &&
      (!search || [r.campaign, r.account, r.channel].some((s) => s.toLowerCase().includes(search))),
  )
  if (['spend', 'conversions', 'clicks'].includes(order)) {
    rows.sort((a, b) => (b[order] ?? -1) - (a[order] ?? -1))
  }
  const sheet = campaignSheet(rows, currency).map((r, i) => ({
    ...r,
    Account: rows[i].account,
    Start: start,
    End: end,
    'Account time zone': rows[i].zone,
    'Google conversion value': rows[i].providerValue ?? '',
  }))
  const summary = rows.length ? auditCampaigns(rows, { currency }) : null
  return { currency, start, end, rows, sheet, summary, count: all.length }
}
