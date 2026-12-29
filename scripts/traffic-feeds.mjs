import assert from 'node:assert/strict'

const readme = 'README.md'
const tencentPath = 'app/1微信广告帮助中心/selenium_version/all_in_one_html_dir/售卖策略150.html'
const tiers = ['core', 'priority', 'other']
const wechatIds = (slot) => tiers.map((tier) => 'wechat-' + slot + '-' + tier + '-2022')

function amount(token) {
  assert.match(token, /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,4})?$/, 'Invalid amount')
  const price = Number(token.replaceAll(',', ''))
  assert.ok(price > 0 && price <= 1e8, 'Out-of-range price')
  return price
}

// Return one labelled reference. A duplicated quote or a missing unit requires
// review. Locate the actual line after each change to the source document.
function quote(text, pattern, label) {
  const matches = [...text.matchAll(new RegExp(pattern.source, 'gm'))]
  assert.equal(matches.length, 1, 'Missing or ambiguous rate for ' + label)
  const [match] = matches
  const line = text.slice(0, match.index).split('\n').length
  return { line, values: match.slice(1).map(amount) }
}

function feed(file, repo, path, ids, parse) {
  return {
    file, repo, path, ids,
    async load(read, sha, day, previous) {
      assert.match(sha, /^[0-9a-f]{40}$/)
      const text = (await read(path)).replace(/\r\n/g, '\n')
      const base = 'https://github.com/' + repo + '/blob/' + sha + '/' + encodeURI(path)
      const snapshot = new Map(previous.map((group) => [group.id, group]))
      const groups = []
      function add(id, currency, line, observations, metadata = {}) {
        const original = snapshot.get(id)
        assert.equal(original?.currency, currency, 'Missing or incompatible scope ' + id)
        assert.equal(original.rows.length, observations.length)
        const rows = original.rows.map((row) => {
          const matched = observations.filter((o) => o.metric === row.metric &&
            (!o.industry || o.industry === row.industry))
          assert.equal(matched.length, 1, 'Ambiguous observation for ' + id)
          const [rate] = matched
          assert.equal(rate.high === undefined, row.high === undefined, 'Unexpected range for ' + id)
          if (rate.high !== undefined) assert.ok(rate.high >= rate.value, 'Inverted range in ' + id)
          return { ...row, ...rate }
        })
        groups.push({ ...original, ...metadata, table: base + '#L' + line, rows })
      }
      parse(text, add)
      assert.deepEqual(groups.slice(0, ids.length).map((g) => g.id), ids)
      return groups
    },
  }
}

const cpm = (value) => ({ metric: 'CPM', value })
const cpc = (value) => ({ metric: 'CPC', value })

function mandeta(text, add) {
  assert.match(text, /### Local Markets\n- Kosovo, Albania, North Macedonia, Montenegro\n/)
  const core = quote(text, /^### Core Formats \(~€([\d.]+) CPM\)$/, 'Mandeta Core')
  const wow = quote(text, /^### Wow Formats \(~€([\d.]+) CPM\)$/, 'Mandeta Wow')
  add('mandeta-core', 'EUR', core.line, [cpm(core.values[0])])
  add('mandeta-wow', 'EUR', wow.line, [cpm(wow.values[0])])
}

function carbon(text, add) {
  assert.match(text, /Research date: 2026-10-02\./)
  assert.ok(text.includes('https://www.carbonads.net/media-kit'))
  const plain = text.replaceAll('**', '')
  const dev = quote(plain, /^\| Advertiser pays, Developer audience \| \$([\d.]+) CPM \|/, 'Carbon developer')
  const creator = quote(plain, /^\| Advertiser pays, Creator audience \| \$([\d.]+) CPM \|/, 'Carbon creator')
  const from = Math.min(dev.line, creator.line)
  const to = Math.max(dev.line, creator.line)
  add('carbon-audiences', 'USD', from + '-L' + to, [
    { ...cpm(dev.values[0]), industry: 'Software development' },
    { ...cpm(creator.values[0]), industry: 'Creators' },
  ])
}

function kakao(text, add) {
  assert.match(text, /확인 시점: 2026-08-22\./)
  assert.ok(text.includes('| 입찰가 | **미포함** |') && text.includes('방문 CPC·CPM'))
  assert.ok(text.includes('| 항목 | 최소 | 기본값 | 최대 |'), 'Changed Kakao bid columns')
  const visits = quote(text, /^\| CPC \| ([\d,]+)원 \|/, 'Kakao minimum CPC')
  const board = quote(text, /^\| 비즈보드 CPM \| ([\d,]+)원 \|/, 'Bizboard minimum CPM')
  const display = quote(text, /^\| 디스플레이 CPM \| ([\d,]+)원 \|/, 'Kakao display minimum CPM')
  add('kakao-visits', 'KRW', visits.line, [cpc(visits.values[0])])
  add('kakao-bizboard', 'KRW', board.line, [cpm(board.values[0])])
  add('kakao-display', 'KRW', display.line, [cpm(display.values[0])])
}

function naver(text, add) {
  assert.match(text, /verified_on: "2026-08-22"/)
  const minimum = quote(text, /^- 파워링크 입찰가 범위는 \*\*([\d,]+)원~10만 원\(부가세 제외\)\*\*\./, 'NAVER Powerlink')
  add('naver-powerlink', 'KRW', minimum.line, [cpc(minimum.values[0])])
}

function cryptoNetworks(text, add) {
  assert.ok(text.includes('| Network | Published minimum deposit | Published bid floor | Formats | Checked |'))
  const bit = quote(text, /^\| Bitmedia \| \$300 card or crypto equivalent \| \$([\d.]+) CPC \/ \$([\d.]+) CPM \| [^|\n]+ \| 22 Aug 2026 \|$/, 'Bitmedia')
  const mint = quote(text, /^\| Mintfunnel \| \$50 \| From \$([\d.]+) CPC; [^|\n]+ \| Native ads, PR distribution \| Dec 2026 \|$/, 'Mintfunnel')
  const coin = quote(text, /^\| Coinzilla \| [^|\n]+ \| €([\d.]+) CPM brand awareness, €([\d.]+) CPM premium \| [^|\n]+ \| 22 Aug 2026 \|$/, 'Coinzilla')
  const banner = quote(text, /^\| A-ADS \| [^|\n]+ \| No floor published; own ad page cited ~\$([\d.]+) average CPM \| CPD\/CPA banner units \| 8 Oct 2026 \|$/, 'A-ADS')
  add('bitmedia-network', 'USD', bit.line, [cpc(bit.values[0]), cpm(bit.values[1])])
  add('mintfunnel-native', 'USD', mint.line, [cpc(mint.values[0])])
  add('coinzilla-awareness', 'EUR', coin.line, [cpm(coin.values[0])])
  add('coinzilla-premium', 'EUR', coin.line, [cpm(coin.values[1])])
  add('a-ads-banners', 'USD', banner.line, [cpm(banner.values[0])])
}

function cointraffic(text, add) {
  const { line, values } = quote(text, /^Typical Cointraffic CPMs are auction-set rather than fixed: display from about €([\d.]+), usually €([\d.]+) to €([\d.]+), up to roughly €([\d.]+) on premium Tier-1 placements; native €([\d.]+) to €([\d.]+); pop-under €([\d.]+) to €([\d.]+)\.$/, 'Cointraffic CPMs')
  const [min, display, displayHigh, max, native, nativeHigh, pop, popHigh] = values
  assert.ok(min <= display && displayHigh <= max, 'Inconsistent Cointraffic display range')
  const detail = 'The reviewer also quotes prices from about €' + min + ' to roughly €' + max +
    ' on the widest mix of inventory, including premium slots.'
  add('cointraffic-native', 'EUR', line, [{ ...cpm(native), high: nativeHigh }])
  add('cointraffic-banners', 'EUR', line, [{ ...cpm(display), high: displayHigh, detail }])
  add('cointraffic-pop', 'EUR', line, [{ ...cpm(pop), high: popHigh }])
}

// This fixed 2022 archive covers reserved impressions. Read each placement,
// creative and city tier independently from the pricing column.
function wechat(text, add) {
  const section = text.split(' 1. 按曝光排期购买</h2>')
  assert.equal(section.length, 2, 'Missing Tencent reserved placement section')
  const table = section[1].split('</table>')[0]
  const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, '')
  const headers = [...table.matchAll(/<th\b[^>]*>(.*?)<\/th>/g)].map(([, header]) => plain(header))
  assert.deepEqual(headers, ['广告位', '售卖门槛', '售卖定价', '排期时间范围'])
  assert.ok(section[1].includes('核心城市：包含北京和上海。'))
  assert.ok(section[1].includes('重点城市：包含广州、成都、深圳、杭州、武汉、苏州、重庆、南京、天津、西安、沈阳、长沙、青岛、宁波、郑州、大连、厦门、济南、哈尔滨、福州等 20 个高活跃城市。'))
  const slots = new Map()
  for (const match of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell]) => plain(cell))
    if (!cells.length) continue
    assert.equal(cells.length, 4)
    const [name, booking, prices] = cells
    assert.ok(!slots.has(name), 'Duplicate placement ' + name)
    assert.equal(booking, name === '朋友圈信息流' ? '单次广告投放预算5万元起' : '单次广告投放预算1000元起')
    const line = (section[0] + table.slice(0, match.index)).split('\n').length
    slots.set(name, { prices, line: line + '-L' + (line + match[0].split('\n').length - 1) })
  }
  function capture(name, creative, key, format) {
    const { prices, line } = slots.get(name)
    const segments = creative ? prices.split('外层' + creative + '创意') : [null, prices]
    assert.equal(segments.length, 2)
    const rates = segments[1].split('外层')[0]
    const match = rates.match(/核心城市：([\d.]+)元\/千次曝光重点城市：([\d.]+)元\/千次曝光其他城市：([\d.]+)元\/千次曝光$/)
    assert.ok(match, 'Missing city prices for ' + name)
    const titles = ['Beijing and Shanghai', '20 key cities', 'Other cities']
    wechatIds(key).forEach((id, i) => {
      const rate = [cpm(amount(match[i + 1]))]
      if (!format) return add(id, 'CNY', line, rate)
      add(wechatIds('mid-article')[i], 'CNY', line, rate, {
        id, format: 'WeChat ' + format + ' · ' + titles[i],
        notes: 'Historical price per 1,000 reserved impressions. The guide listed a CNY 1,000 minimum booking for this placement. Check current prices and city groups with Tencent before booking.',
      })
    })
  }
  capture('朋友圈信息流', '图片', 'moments-image')
  capture('朋友圈信息流', '视频', 'moments-video')
  capture('公众号文章中部', null, 'mid-article')
  capture('公众号文章底部', '图片', 'article-footer-image', 'Article footer image')
  capture('公众号文章底部', '视频', 'article-footer-video', 'Article footer video')
  capture('小程序banner', null, 'mini-program-banner', 'Mini Program banner')
  capture('小程序插屏', null, 'mini-program-interstitial', 'Mini Program interstitial')
  capture('支付订单详情页', '图片', 'payment-details-image', 'Payment details image')
  capture('支付订单详情页', '视频', 'payment-details-video', 'Payment details video')
}

export const trafficFeeds = [
  feed('mandeta', 'Mandeta-Media/mandeta-advertiser-kit', readme, ['mandeta-core', 'mandeta-wow'], mandeta),
  feed('carbon-ads', 'mrpmohiburrahman/rnui.dev', 'docs/research/react-native-dev-sponsorship-pricing.md',
    ['carbon-audiences'], carbon),
  feed('kakao-ads', 'svy04/rutter', 'skills/kakao-ads-kr/references/kakao-creative-specs.md',
    ['kakao-visits', 'kakao-bizboard', 'kakao-display'], kakao),
  feed('naver-ads', 'svy04/rutter', 'skills/naver-ads-kr/SKILL.md', ['naver-powerlink'], naver),
  feed('crypto-ads', 'mbuy3447/bitmedia-alternatives-deposit-thresholds', readme,
    ['bitmedia-network', 'mintfunnel-native', 'coinzilla-awareness', 'coinzilla-premium', 'a-ads-banners'], cryptoNetworks),
  feed('cointraffic', 'csdo20/mintfunnel-cointraffic-cpm-refunds', readme,
    ['cointraffic-native', 'cointraffic-banners', 'cointraffic-pop'], cointraffic),
  feed('wechat-archive', 'tianrking/dont_ban_me', tencentPath,
    ['moments-image', 'moments-video', 'mid-article'].flatMap(wechatIds), wechat),
]
