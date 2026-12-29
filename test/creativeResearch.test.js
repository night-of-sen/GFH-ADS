import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import {
  advertiserDomain,
  libraries,
  cleanReference,
  combineReferences,
  referenceRows,
  importReferences,
  patterns,
  referenceKey,
  testIdea,
  filterReferences,
  maxReferences,
  fileLimit,
} from '../src/creativeResearch.js'

const entry = {
  brand: 'Aster, "Co"',
  channel: 'meta',
  market: 'GB',
  seen: '2025-01-14',
  source: 'https://www.facebook.com/ads/library/?id=00001',
  format: 'Video',
  angle: 'Product demo',
  hook: 'A bag in the rain',
  proof: 'Water rolls off the outer fabric',
  cta: 'Learn more',
  offer: '',
  notes: 'One idea\nper line',
}

test('official links encode keyword, advertiser, market and domain without leaking path or tracking', () => {
  const keyword = 'Café & outdoor + 50% #1'
  const sites = libraries({
    keyword,
    domain: 'https://example.com/private?q=secret#fragment',
    market: 'DE',
    channel: 'linkedin',
  })
  const get = (key) => new URL(sites.find((s) => s.id === key).url)
  assert.equal(sites[0].id, 'linkedin')
  assert.equal(get('linkedin').searchParams.get('accountOwner'), keyword)
  assert.equal(get('linkedin').searchParams.get('countries'), 'DE')
  assert.equal(new URL(sites[0].alternate).searchParams.get('keyword'), keyword)
  assert.equal(get('meta').hostname, 'www.facebook.com')
  assert.equal(get('meta').searchParams.get('q'), keyword)
  assert.equal(get('meta').searchParams.get('country'), 'DE')
  assert.equal(get('tiktok').searchParams.get('adv_name'), keyword)
  assert.equal(get('google').searchParams.get('domain'), 'example.com')
  assert.equal(get('google').searchParams.get('region'), 'DE')
  for (const site of sites) {
    assert.ok(site.url.startsWith('https://'))
    assert.doesNotMatch(site.url, /private|secret|fragment/)
    if (site.manual) assert.equal(new URL(site.url).search, '')
  }
})

test('unsupported regions use the TikTok showcase without passing unsupported filters', () => {
  const [page] = libraries({ market: 'US', keyword: 'example', channel: 'tiktok' })
  assert.equal(page.url, 'https://ads.tiktok.com/business/creativecenter/')
  assert.equal(page.manual, true)
  const [youtube] = libraries({ channel: 'youtube', domain: 'https://user:pw@example.org' })
  assert.equal(new URL(youtube.url).hostname, 'adstransparency.google.com')
  assert.equal(new URL(youtube.url).searchParams.has('domain'), false)
  assert.equal(advertiserDomain('example.org/sign-in?token=123'), 'example.org')
  for (const input of ['javascript:alert(1)', 'name@domain.example', '127.0.0.1', 'foo bar'])
    assert.equal(advertiserDomain(input), null)
})

test('capture validates public HTTPS references, supported metadata and calendar dates', () => {
  const row = cleanReference({ ...entry, channel: 'Meta Ads', market: 'gb' })
  assert.deepEqual(row, entry)
  for (const invalid of [
    { brand: '   ' },
    { channel: '__proto__' },
    { market: 'UK' },
    { format: 'not listed' },
    { angle: 'fraud' },
    { seen: '2024-02-31' },
    { seen: '2999-01-01' },
    { source: 'http://unsafe.example' },
    { source: 'javascript:alert(1)' },
    { source: 'https://test:pw@ads.example' },
    { source: 'https://ads.example?access_token=123' },
    { image: 'https://remote.example/pixel' },
    { image: 'data:image/svg+xml,<svg />' },
    { notes: 'x'.repeat(1001) },
  ])
    assert.throws(() => cleanReference({ ...entry, ...invalid }))
})

test('CSV preserves field boundaries and observation notes while excluding thumbnails', () => {
  const local = { ...entry, image: 'data:image/jpeg;base64,AA==' }
  const csv = Papa.unparse(referenceRows([local]))
  assert.doesNotMatch(csv, /image|base64/)
  assert.deepEqual(importReferences('\ufeff' + csv), [entry])
  const minimal = 'brand,channel,seen,source\nA,meta,2025-03-01,https://example.org/ad'
  assert.equal(importReferences(minimal)[0].market, '')
  assert.throws(
    () => importReferences(minimal + '\nB,meta,2025-03-01,javascript:bad'),
    /Data row 2/,
  )
  assert.throws(() => importReferences('brand,channel,seen,source,source\n'), /template/)
  assert.throws(() => importReferences('x'.repeat(fileLimit + 1)), /MiB/)
  assert.throws(
    () =>
      importReferences(
        minimal + '\n' + 'A,meta,2025-03-01,https://example.org/ad\n'.repeat(maxReferences),
      ),
    /250/,
  )
})

test('imports skip duplicates, preserve different markets and support a single edit', () => {
  const second = { ...entry, market: 'FR' }
  const merge = combineReferences([entry], [entry, second, second])
  assert.equal(merge.skipped, 2)
  assert.deepEqual(merge.rows, [second, entry])
  const updated = { ...entry, source: 'https://example.org/another-ad' }
  assert.deepEqual(combineReferences(merge.rows, [updated], referenceKey(entry)).rows, [
    updated,
    second,
  ])
  assert.throws(() => combineReferences(Array(maxReferences).fill(entry), [second]), /250/)
})

test('filtering and counts distinguish missing observations and count brands independently', () => {
  const rows = [
    entry,
    { ...entry, market: 'CA', brand: 'ASTER, "CO"', cta: 'Learn More' },
    { ...entry, brand: 'North', cta: '', format: 'Static image' },
  ]
  assert.deepEqual(filterReferences(rows, { query: 'rain Canada', channel: 'meta' }), [rows[1]])
  assert.equal(filterReferences(rows, { market: 'GB', format: 'Video' }).length, 1)
  assert.deepEqual(patterns(rows, 'cta'), [{ value: 'Learn more', count: 2, brands: 1 }])
  assert.deepEqual(patterns(rows, 'angle'), [{ value: 'Product demo', count: 3, brands: 2 }])
  assert.deepEqual(patterns(rows, 'offer'), [])
  assert.match(testIdea('Product demo'), /opening frame/)
  assert.match(testIdea('Customer story'), /authorized/)
})
