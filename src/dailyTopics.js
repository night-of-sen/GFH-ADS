import { catalog, isAffiliate, isPublisher } from './catalog.js'
import { dailyRoot, dateLabel, issueNumber } from './dailyFormat.js'

// Restrict topics to countries and territories with a known two-letter code.
// Accepting arbitrary English labels would turn regional aggregates into countries.
const codes = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT ' +
  'JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ')
const marketAliases = {
  US:['USA','U.S.','U.S.A.','United States of America'],
  GB:['UK','U.K.'], AE:['UAE','U.A.E.'], KR:['Republic of Korea','Korea, Republic of'],
  TR:['Turkey','Türkiye'], CZ:['Czech Republic'], HK:['Hong Kong SAR China'], MO:['Macao SAR China','Macau'],
  VN:['Viet Nam'], CI:['Ivory Coast'],
}
const platformAliases = {
  'Google Ads':['Google AdWords','Google Search Ads','Google Shopping Ads','Google Ads Search'],
  'Meta Ads':['Meta advertising'], 'TikTok Ads':['TikTok Ads Manager'],
  'LinkedIn Ads':['LinkedIn Advertising'], 'Amazon Ads':['Amazon Advertising'],
  'Microsoft Ads':['Microsoft Advertising','Bing Ads'], 'X Ads':['Twitter Ads'],
  'Apple Ads':['Apple Search Ads'], 'YouTube Ads':['YouTube Advertising'],
  'TikTok Shop':['TikTok Shop Ads','TikTok Shop GMV Max'],
  'Facebook Ads':['Facebook Advertising'], 'Instagram Ads':['Instagram Advertising'],
}

const key = s => s.trim().toLowerCase().normalize('NFC').replace(/\s+/g,' ')
const slugify = s => key(s).normalize('NFKD').replace(/\p{Mark}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')

// Aliases are explicit. Never infer a platform from a publisher or split a
// combined-market observation. Slug collisions must not silently merge data.
function directory(kind,rows) {
  const keys=new Map(), slugs=new Map()
  for(const [name,...aliases] of rows) {
    const slug=slugify(name)
    if (!slug || (slugs.has(slug) && slugs.get(slug)!==name)) throw Error('Ambiguous topic URL for '+name)
    slugs.set(slug,name)
    const topic={kind,name,slug,path:dailyRoot+kind+'/'+slug+'/'}
    for(const label of [name,...aliases]) {
      const k=key(label)
      if (keys.has(k) && keys.get(k).slug!==slug) throw Error('Ambiguous topic alias '+label)
      keys.set(k,topic)
    }
  }
  return label => typeof label==='string' ? keys.get(key(label)) : undefined
}

// Run the lookups only at build time or in development. Production clients
// hydrate their own page from the compact topic data included in the HTML.
function makeDirectories() {
  const regionNames=new Intl.DisplayNames(['en'],{type:'region'})
  const overrides={HK:'Hong Kong',MO:'Macao',TR:'Türkiye',KR:'South Korea',US:'United States',GB:'United Kingdom'}
  // Require "Namibia" in full, as "NA" also denotes missing market data.
  const country=directory('country',codes.map(code=>[
    overrides[code] || regionNames.of(code),...(code==='NA'?[]:[code]),...(marketAliases[code] || []),
  ]))
  const channels=catalog.filter(item=>!isPublisher(item) && !isAffiliate(item)).map(item=>item.name)
  const platform=directory('platform',[...new Set([...channels,...Object.keys(platformAliases)])]
    .map(name=>[name,...(platformAliases[name] || [])]))
  return {country,platform}
}

function describe(topic) {
  const {kind,name,items}=topic
  const metric=items[0].findings[0].metric
  const marketOnly=kind==='country' && items.every(item=>item.findings.every(f=>key(f.platform || '')==='market data'))
  const title=name+(marketOnly?' market data for advertisers':kind==='country'?' advertising reports':' campaign reports')
  const subject=kind==='country'?name+' market data':name+' campaign results'
  const lead=metric && metric.length<=55 ? ' ('+metric+')' : ''
  const description='Review '+subject+lead+' with reporting periods, sample sizes where disclosed and links to original sources.'
  return {...topic,updated:items[0].issue.report_date,title,description}
}

export function buildTopics(issues=[]) {
  const {country,platform}=makeDirectories()
  const topics=new Map()
  const ordered=[...issues].sort((a,b)=>b.report_date.localeCompare(a.report_date))
  for (const issue of ordered) {
    for(const finding of issue.findings || []) {
      for(const t of [country(finding.market),platform(finding.platform)]) {
        if (!t) continue
        if (!topics.has(t.path)) topics.set(t.path,{...t,items:[]})
        const {items}=topics.get(t.path)
        if (items.at(-1)?.issue!==issue) items.push({issue,findings:[]})
        items.at(-1).findings.push(finding)
      }
    }
  }
  return [...topics.values()].map(describe).sort((a,b)=>
    a.kind.localeCompare(b.kind,'en') || a.name.localeCompare(b.name,'en'))
}

export function topicIndex(topics) {
  return topics.map(({kind,slug,name,path,items})=>({kind,slug,name,path,count:items.length}))
}

// Preserve each observation's country/platform pairing without sending the full
// text of every article to the archive. Unknown geography stays unclassified.
export function scopeIndex(issues) {
  const {country,platform}=makeDirectories()
  return new Map(issues.map(issue=>[issue.issue_id,issue.findings.map(f=>[
    country(f.market)?.slug || null,platform(f.platform)?.slug || null,
  ])]))
}

export function filterReports(rows,{query='',country='',platform=''}) {
  const search=key(query)
  const id=search.match(/^(?:#|no\.?\s*|gfh-ads-)\s*(\d{1,8})$/)?.[1]
    || (/^\d{1,8}$/.test(search) && !/^(19|20)\d{2}$/.test(search) ? search : null)
  return rows.filter(row=>{
    if ((country || platform) && !row.scopes.some(([c,p])=>(!country || country===c) && (!platform || platform===p))) return false
    if (!search) return true
    if (id) return Number(issueNumber(row))===Number(id)
    return [row.title,row.intro,row.issue_id,row.report_date,dateLabel(row.report_date),...row.topics,
      ...row.scopes.flat().filter(Boolean).map(slug=>slug.replaceAll('-',' '))].some(label=>key(label).includes(search))
  })
}
