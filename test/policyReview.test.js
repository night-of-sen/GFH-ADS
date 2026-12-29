import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, isPublisher } from '../src/catalog.js'
import { blankPolicy, policyInputs, policyRows, reviewPolicy, levels } from '../src/policyReview.js'
import { guidance, sectors } from '../src/policyRules.js'

const normal = {
  ...blankPolicy,
  age: 'older',
  copy: 'Explore the new collection.',
  destination: 'https://example.com/shop',
}
function inspect(fields) {
  const result = reviewPolicy({ ...normal, ...fields })
  return Object.fromEntries(result.findings.map((f) => [f.id, f]))
}

test('ordinary copy still has manual checks and no implied approval', () => {
  const report = reviewPolicy(normal)
  assert.deepEqual(report.findings, [])
  assert.ok(report.checks.length >= 5)
  assert.ok(
    policyRows(report).every((row) => row.Status === 'Pending' && row.Limit.includes('screening')),
  )
  assert.equal(inspect({ copy: '' })['missing-copy'].severity, 'Review')
  assert.equal(inspect({ copy: '了解更多。' }).language.severity, 'Check')
})

test('sensitive language, credit declaration and implied product have separate signals on Meta', () => {
  const copy = 'Are you in debt? Guaranteed approval! Product-specific private phrase'
  const report = reviewPolicy({ ...normal, channel: 'meta', product: 'Personal loan', copy })
  const flags = inspect({ channel: 'meta', product: 'Personal loan', copy })
  assert.equal(flags.attributes.excerpt, 'Are you in debt')
  assert.equal(flags.attributes.severity, 'High')
  assert.equal(flags.profit.excerpt, 'Guaranteed approval')
  assert.equal(flags['sector-credit'].scope, 'Possible sector')
  assert.equal(flags.special.link, guidance.special)
  assert.equal(inspect({ copy }).special, undefined)
  assert.ok(!JSON.stringify(report).includes('private phrase'))
  const order = report.findings.map((f) => levels.indexOf(f.severity))
  assert.deepEqual(order, [...order].sort())
})

test('channel and country specific prompts stay scoped', () => {
  assert.equal(
    inspect({ sector: 'housing', market: 'CA' })['google-opportunity'].link,
    guidance.personalization,
  )
  assert.equal(inspect({ sector: 'housing', market: 'GB' })['google-opportunity'], undefined)
  assert.equal(inspect({ copy: 'Guaranteed 15% returns.' }).profit.severity, 'High')
  const political = { channel: 'tiktok', sector: 'politics' }
  assert.equal(inspect(political).political.link, guidance.politics)
  assert.equal(inspect({ ...political, channel: 'google' }).political, undefined)
  assert.equal(inspect({ copy: 'CLICK HERE!!!' }).editorial.link, guidance.editorial)
  assert.equal(inspect({ channel: 'tiktok', copy: 'CLICK HERE!!!' }).editorial, undefined)
  assert.equal(inspect({ market: 'GB', sector: 'alcohol' }).cap.link, guidance.cap)
  assert.equal(inspect({ market: 'US', sector: 'alcohol' }).cap, undefined)
  assert.equal(inspect({ channel: 'rakuten-rpp', market: 'US' }).coverage.scope, 'Catalog')
})

test('audience context distinguishes minors, sensitive targeting and conditional legal prompts', () => {
  assert.equal(inspect({ age: 'child' }).coppa.link, guidance.coppa)
  assert.equal(inspect({ market: 'GB', age: 'child' }).coppa, undefined)
  assert.equal(
    inspect({ market: 'DE', age: 'teen', audience: 'custom' })['eu-profiling'].severity,
    'High',
  )
  assert.equal(inspect({ market: 'DE', age: 'teen', audience: 'broad' })['eu-profiling'], undefined)
  assert.equal(inspect({ market: 'IE', audience: 'sensitive' })['eu-profiling'].link, guidance.dsa)
  assert.equal(inspect({ market: 'CA', audience: 'sensitive' })['eu-profiling'], undefined)
  assert.equal(inspect({ sector: 'gambling', age: 'teen' }).age.severity, 'High')
})

test('unsafe URLs are screened without storing raw values in findings or exports', () => {
  for (const destination of [
    'javascript:alert(1)',
    'not a link',
    'https://alice:private@site.test/',
  ]) {
    const result = inspect({ destination })
    assert.equal(result['invalid-url'].severity, 'High')
    assert.ok(!JSON.stringify(result).includes('private@'))
  }
  const destination =
    'http://127.0.0.1/path?dest=redacted&redirect=https%3A%2F%2Fexample.com#access_token=verysecret'
  const result = inspect({ destination })
  for (const id of ['private-host', 'insecure', 'redirect', 'sensitive-url']) assert.ok(result[id])
  assert.equal(result.redirect.link, guidance.destination)
  assert.ok(!JSON.stringify(result).includes('verysecret'))
  assert.ok(
    inspect({ destination: 'https://example.com/?e%6Dail=alice%40example.com' })['sensitive-url'],
  )
  assert.ok(inspect({ destination: 'https://bit.ly/123' }).shortener)
})

test('affiliate and sponsorship disclosure detection requires manual placement review', () => {
  assert.equal(inspect({ copy: 'Shop with my referral code' }).disclosure.severity, 'Review')
  assert.equal(reviewPolicy({ ...normal, copy: 'Affiliate link' }).context.Partnership, 'Possible')
  assert.equal(inspect({ channel: 'awin' }).disclosure.severity, 'Review')
  assert.equal(
    inspect({ paid: true, copy: 'I may earn a commission on purchases.' }).disclosure.severity,
    'Check',
  )
  assert.equal(
    inspect({ paid: true, copy: '#ad Explore the collection.' }).disclosure.link,
    guidance.ftc,
  )
  assert.equal(
    inspect({ market: 'JP', paid: true, copy: '#adventure starts now.' }).disclosure.severity,
    'Review',
  )
  assert.notEqual(inspect({ market: 'JP', paid: true }).disclosure.link, guidance.ftc)
})

test('manual checks reflect assets and report exports omit private material', () => {
  const report = reviewPolicy({
    ...normal,
    format: 'video',
    channel: 'tiktok',
    paid: true,
    copy: 'Secret copy today only',
    product: 'Secret product',
    destination: 'https://example.com/?token=Secret',
  })
  for (const id of ['media', 'audio', 'spark', 'disclosure'])
    assert.ok(report.checks.some((c) => c.id === id))
  const rows = policyRows(report, { audio: true })
  assert.equal(rows.length, report.findings.length + report.checks.length)
  assert.equal(rows.filter((r) => r.Status === 'Self-reported complete').length, 1)
  assert.ok(!JSON.stringify(rows).includes('Secret'))
  assert.ok(!JSON.stringify(rows).includes('today only'))
  assert.ok(reviewPolicy({ ...normal, format: 'image' }).checks.every((c) => c.id !== 'audio'))
})

test('saved brief snapshots preserve approved affiliate links and use final UTM links for ads', () => {
  const fields = {
    country: 'US',
    currency: 'USD',
    name: 'Book',
    days: '7',
    budget: '50',
    notes: 'Ad headline',
    destination: 'https://example.com/?id=5%20v#part',
    goal: 'Sales',
  }
  const paid = policyInputs('tiktok', { channel: 'google', fields })
  assert.equal(paid.copy, fields.notes)
  assert.equal(new URL(paid.destination).searchParams.get('utm_source'), 'google')
  assert.equal(policyInputs(null, { channel: 'awin', fields }).destination, fields.destination)
  assert.equal(policyInputs('rakuten-rpp').market, 'JP')
  assert.equal(policyInputs('google-adsense').channel, 'google')
  assert.throws(() => reviewPolicy({ ...normal, channel: 'google-adsense' }))
})

test('all sectors and eligible channels yield usable references', () => {
  for (const [key] of Object.entries(sectors)) {
    if (key === 'general') continue
    assert.ok(inspect({ sector: key })['sector-' + key].action)
  }
  for (const item of catalog.filter((i) => !isPublisher(i))) {
    const report = reviewPolicy(policyInputs(item.id))
    for (const row of policyRows(report)) {
      assert.equal(new URL(row.URL).protocol, 'https:')
      assert.ok(row.Action && row.Scope && row.Channel)
    }
  }
})
