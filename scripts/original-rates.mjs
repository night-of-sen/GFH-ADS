import paid from '../rates/paid.json' with { type: 'json' }
import installs from '../rates/installs.json' with { type: 'json' }
import commissions from '../rates/commissions.json' with { type: 'json' }
import traffic from '../rates/traffic.json' with { type: 'json' }
import { studies, costs, license as cc } from '../src/benchmarks.js'
// Carry over monetary observations from the original industry reports. Keep the pooled search panel intact.
const historical = studies.map((s) => ({
  id: s.id,
  benchmark: true,
  series: s.series,
  channel:
    s.series === 'search'
      ? 'Google + Microsoft Ads'
      : s.series === 'panel'
        ? 'Google Ads'
        : s.network,
  platform: s.platforms.length === 1 ? s.platforms[0] : undefined,
  format:
    s.series === 'panel'
      ? 'Agency search panel'
      : s.label.split(' · ')[0] + (s.network === 'Amazon Ads' ? ' · ' + s.publisher : ''),
  period: s.period,
  publisher: s.publisher,
  url: s.url,
  table: s.snapshot || s.table,
  extra: s.snapshot ? s.table : undefined,
  stat: s.stat,
  notes: s.sample + '. ' + s.notes,
  currency: 'USD',
  credit: s.credit?.[0],
  creditUrl: s.credit?.[1],
  license: s.credit ? cc : undefined,
  rows: s.rows.flatMap((r) =>
    costs(r).map((key) => ({
      market:
        s.market === 'United States'
          ? 'US'
          : s.market === 'Geography unspecified'
            ? 'Unspecified'
            : 'Mixed markets, mostly Eastern Europe',
      industry: r.industry,
      metric: key.toUpperCase(),
      value: r[key],
    })),
  ),
}))

export const originalGroups = [
  ...paid.map(g => ({ ...g, category: 'Paid ads' })),
  ...installs.map(g => ({ ...g, category: 'App acquisition' })),
  ...commissions.map(g => ({ ...g, category: 'Affiliates' })),
  ...traffic,
  ...historical.map(g => ({ ...g, category: 'Paid ads' })),
]
