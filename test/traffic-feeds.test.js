import assert from 'node:assert/strict'
import test from 'node:test'
import { trafficFeeds } from '../scripts/traffic-feeds.mjs'

const sha = 'a'.repeat(40)
const source = (file) => trafficFeeds.find((feed) => feed.file === file)
const load = (file, text, previous) =>
  source(file).load(() => text, sha, '2026-12-29', previous)
const prepare = (file, currency, metric = 'CPM') => source(file).ids.map((id) => ({
  id, currency, rows: [{ metric, value: 1 }],
}))

test('Traffic adapters resolve a distinct repository and path per feed', () => {
  assert.equal(new Set(trafficFeeds.map((feed) => feed.repo + '/' + feed.path)).size, 7)
  assert.equal(new Set(trafficFeeds.flatMap((feed) => feed.ids)).size, 24)
})

test('Mandeta maps by format and preserves local market scope on source edits', async () => {
  const before = prepare('mandeta', 'EUR')
  const text = [
    '### Local Markets', '- Kosovo, Albania, North Macedonia, Montenegro',
    '### Wow Formats (~€1.30 CPM)', '### Core Formats (~€0.70 CPM)',
  ].join('\r\n')
  const groups = await load('mandeta', text, before)
  assert.deepEqual(groups.map((g) => g.rows[0].value), [0.7, 1.3])
  assert.ok(groups[0].table.endsWith(sha + '/README.md#L4'))
  for (const other of [text.replace('CPM', 'CPC'), text.replace('€', '$'),
    text.replace('Kosovo', 'Canada'), text + '\n### Wow Formats (~€1.45 CPM)']) {
    await assert.rejects(load('mandeta', other, before))
  }
})

test('Carbon reads advertiser CPMs only and matches the creator and developer labels', async () => {
  const before = prepare('carbon-ads', 'USD')
  before[0].rows = ['Creators', 'Software development'].map((industry) => ({ industry, metric: 'CPM' }))
  const text = [
    'Research date: 2026-10-02.', 'https://www.carbonads.net/media-kit',
    '| **Advertiser pays, Developer audience** | **$7 CPM** | ex. $20 CPM |',
    '| Advertiser pays, Creator audience | $5.50 CPM | network |',
    '| Publisher earns | $1 CPM | separate |',
  ].join('\n')
  const [group] = await load('carbon-ads', text, before)
  assert.deepEqual(group.rows.map((r) => r.value), [5.5, 7])
  await assert.rejects(load('carbon-ads', text.replace('Creator', 'Publisher'), before))
})

test('Kakao and NAVER read the KRW floor, independently of defaults and budget limits', async () => {
  const before = prepare('kakao-ads', 'KRW')
  before[0].rows[0].metric = 'CPC'
  const text = [
    '확인 시점: 2026-08-22.', '| 입찰가 | **미포함** |', '방문 CPC·CPM',
    '| 항목 | 최소 | 기본값 | 최대 |', '| 디스플레이 CPM | 120원 | 2,000원 | — |',
    '| CPC | 12원 | 150원 | — |', '| 비즈보드 CPM | 1,250원 | 3,000원 | — |',
  ].join('\n')
  const groups = await load('kakao-ads', text, before)
  assert.deepEqual(groups.map((g) => g.rows[0].value), [12, 1250, 120])
  await assert.rejects(load('kakao-ads', text.replace('최소 | 기본값', '기본값 | 최소'), before))
  const powerlink = 'verified_on: "2026-08-22"\n- 파워링크 입찰가 범위는 **80원~10만 원(부가세 제외)**. 50원'
  const [naver] = await load('naver-ads', powerlink, prepare('naver-ads', 'KRW', 'CPC'))
  assert.equal(naver.rows[0].value, 80)
})

test('Crypto network rates distinguish deposits, minimum bids and averages', async () => {
  const before = prepare('crypto-ads', 'USD')
  before[0].rows.push({ metric: 'CPC' })
  before[1].rows[0].metric = 'CPC'
  before[2].currency = before[3].currency = 'EUR'
  const text = [
    '| Network | Published minimum deposit | Published bid floor | Formats | Checked |',
    '| Bitmedia | $300 card or crypto equivalent | $0.27 CPC / $0.45 CPM | ads | 22 Aug 2026 |',
    '| Mintfunnel | $50 | From $0.21 CPC; details | Native ads, PR distribution | Dec 2026 |',
    '| Coinzilla | €80 | €0.33 CPM brand awareness, €4 CPM premium | ads | 22 Aug 2026 |',
    '| A-ADS | $100 | No floor published; own ad page cited ~$0.07 average CPM | CPD/CPA banner units | 8 Oct 2026 |',
  ].join('\n')
  const groups = await load('crypto-ads', text, before)
  assert.deepEqual(groups.flatMap((g) => g.rows.map((r) => r.value)), [0.45, 0.27, 0.21, 0.33, 4, 0.07])
  await assert.rejects(load('crypto-ads', text.replace('€4 CPM', '$4 CPM'), before))
})

test('Cointraffic retains the typical range and updates its wider display range separately', async () => {
  const before = prepare('cointraffic', 'EUR')
  for (const group of before) group.rows[0].high = 10
  const text = 'Typical Cointraffic CPMs are auction-set rather than fixed: display from about €5, ' +
    'usually €7 to €8, up to roughly €12 on premium Tier-1 placements; native €4 to €6; pop-under €1 to €2.'
  const groups = await load('cointraffic', text, before)
  assert.deepEqual(groups.map(({ rows: [r] }) => [r.value, r.high]), [[4, 6], [7, 8], [1, 2]])
  assert.match(groups[1].rows[0].detail, /€5.*€12/)
  await assert.rejects(load('cointraffic', text.replace('€4 to €6', '€7 to €6'), before))
})

test('WeChat keeps archival dates and distinguishes creative type, city tier and placement', async () => {
  const before = prepare('wechat-archive', 'CNY')
  for (const group of before) group.period = 'Feb 2022 archive'
  const rates = (n) => '核心城市：' + n + ' 元/千次曝光<br>重点城市：20 元/千次曝光<br>其他城市：10 元/千次曝光'
  const slots = ['朋友圈信息流', '公众号文章底部', '公众号文章中部', '小程序banner', '小程序插屏', '支付订单详情页']
  const text = [
    '<h2> 1. 按曝光排期购买</h2>',
    '<table><tr><th>广告位</th><th>售卖门槛</th><th>售卖定价</th><th>排期时间范围</th></tr>',
    ...slots.map((name, i) => {
      const price = [0, 1, 5].includes(i) ? '外层视频创意' + rates(80 + i) + '外层图片创意' + rates(50 + i) : rates(30 + i)
      const minimum = i ? '1000元起' : '5万元起'
      return '<tr><td>' + name + '</td><td>单次广告投放预算' + minimum + '</td><td>' + price + '</td><td>—</td></tr>'
    }), '</table>', '核心城市：包含北京和上海。',
    '重点城市：包含广州、成都、深圳、杭州、武汉、苏州、重庆、南京、天津、西安、沈阳、长沙、青岛、宁波、郑州、大连、厦门、济南、哈尔滨、福州等 20 个高活跃城市。',
  ].join('\n')
  const groups = await load('wechat-archive', text, before)
  assert.equal(groups.length, 27)
  assert.ok(groups.every((group) => group.period === 'Feb 2022 archive'))
  assert.deepEqual(groups.filter((g) => g.id.endsWith('core-2022')).map((g) => g.rows[0].value),
    [50, 80, 32, 51, 81, 33, 34, 55, 85])
  await assert.rejects(load('wechat-archive', text.replace('元/千次曝光', '元/点击'), before))
  await assert.rejects(load('wechat-archive', text.replace('北京和上海', '北京和广州'), before))
})
