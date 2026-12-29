import { icons as logos } from '@iconify-json/logos'
import * as simple from 'simple-icons'
import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs'
import { catalog, marketsOf } from '../src/catalog.js'

import { studies } from '../src/benchmarks.js'
import { marketCount, rates, ratePath } from '../src/rates.js'

// Channel pages need only links and totals, not the full historical data tables.
const rateLinks = {}
const benchmarks = {}
for (const r of rates) {
  if (r.platform && !r.benchmark) rateLinks[r.platform] ??= ratePath({ channel: r.channel })
}
for (const { id, network, platforms } of studies) {
  for (const platform of platforms) benchmarks[platform] ??= { id, network }
}
writeFileSync(
  'src/referenceIndex.json',
  JSON.stringify({ rateLinks, benchmarks, marketCount, studyCount: studies.length }),
)

const dir = 'public/art'
mkdirSync(dir, { recursive: true })
for (const code of marketsOf(catalog)) {
  copyFileSync(
    'node_modules/flag-icons/flags/1x1/' + code.toLowerCase() + '.svg',
    dir + '/' + code + '.svg',
  )
}
const colored = {
  google: 'google-ads',
  'google-adsense': 'google-adsense',
  'google-admob': 'google-admob',
  meta: 'meta-icon',
  tiktok: 'tiktok-icon',
  linkedin: 'linkedin-icon',
  microsoft: 'microsoft-icon',
  youtube: 'youtube-icon',
  reddit: 'reddit-icon',
  pinterest: 'pinterest',
  apple: 'apple',
  spotify: 'spotify-icon',
  telegram: 'telegram',
  adroll: 'adroll',
}
const slugMap = {
  weibo: 'sinaweibo',
  'yahoo-dsp': 'yahoo',
  'unity-ads': 'unity',
  'netflix-ads': 'netflix',
  'samsung-ads': 'samsung',
  'amazon-associates': 'amazon',
  'ebay-partner-network': 'ebay',
  'product-hunt': 'producthunt',
  'wp-engine-affiliates': 'wpengine',
  'booking-com-affiliates': 'bookingdotcom',
  'aliexpress-portals': 'aliexpress',
  lyads: 'line',
  'target-partners': 'target',
  'amazon-publisher-services': 'amazon',
  'unity-levelplay': 'unity',
  'baidu-union': 'baidu',
  'naver-adpost': 'naver',
  'kakao-adfit': 'kakao',
}
const icons = Object.values(simple).filter((icon) => icon.slug)
const available = []
for (const { id } of catalog) {
  const slug = slugMap[id] || id.replace(/-affiliates$/, '').replaceAll('-', '')
  const logo = logos.icons[colored[id]]
  const icon = icons.find((entry) => entry.slug === slug)
  if (!logo && !icon) continue
  const width = logo ? logo.width || logos.width : 24
  const height = logo ? logo.height || logos.height : 24
  let body = logo?.body || '<path fill="#' + icon.hex + '" d="' + icon.path + '"/>'
  if (slug === 'amazon') {
    const [smile, letter] = icon.path.split('zm6.565-6.218')
    if (letter)
      body =
        '<path fill="#ff9900" d="' +
        smile +
        'z"/><path fill="#172333" d="M6.61 11.802' +
        letter +
        '"/>'
  }
  writeFileSync(
    dir + '/' + id + '.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '">' +
      body +
      '</svg>',
  )
  available.push(id)
}
writeFileSync('src/logos.json', JSON.stringify(available))
const licenses = [
  'cobe/LICENSE',
  'papaparse/LICENSE',
  'flag-icons/LICENSE',
  '@fontsource-variable/dm-sans/LICENSE',
  'simple-icons/LICENSE.md',
].map((file) => file + '\n' + readFileSync('node_modules/' + file, 'utf8'))
writeFileSync(
  dir + '/credits.txt',
  'Logos via Iconify / SVG Logos and Simple Icons. All trademarks belong to their respective owners.\n\n' +
    licenses.join('\n\n'),
)
