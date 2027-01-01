// Google reporting for the Ads host only. Never log OAuth, sheet IDs, rows or raw API errors.
import { readArchive } from './daily-intake.mjs'
import { buildTopics } from '../src/dailyTopics.js'
import { reportPath, dailyRoot } from '../src/dailyFormat.js'
import { pathToFileURL } from 'node:url'

const origin='https://ads.globalfacthub.com'
const resource=origin+'/'
const prefix=origin+dailyRoot
const gsc='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(resource)
const day=(date,zone)=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(date)
const shift=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10)
const has=n=>typeof n==='number' && Number.isFinite(n)
const count=n=>Number.isSafeInteger(n) && n>=0
const format=n=>has(n)?n:''
const total=(values)=>values.some(has)?values.reduce((s,n)=>s+(has(n)?n:0),0):null
const ratio=(n,d)=>has(n)&&d>0?n/d:null

// Weekly anchor stays fixed if a delayed Monday run is retried later in the week.
export function windowFor(now) {
  const date=day(now,'Asia/Shanghai')
  const monday=shift(date,-((new Date(date).getUTCDay()+6)%7))
  const end=shift(monday,-4)
  return {date,start:shift(end,-6),end,previous:shift(end,-13)}
}
export function inventory(issues=readArchive()) {
  return [{type:'归档',name:'Daily Reports',url:prefix},
    ...issues.map(i=>({type:'日报',name:i.issue_id,url:origin+reportPath(i),published:i.report_date})),
    ...buildTopics(issues).map(t=>({type:t.kind==='country'?'国家':'平台',name:t.name,url:origin+t.path,
      published:t.items.at(-1).issue.report_date}))]
}
function pageURL(raw) {
  try {
    const url=new URL(raw)
    if(url.origin!==origin || url.username || url.password || !url.pathname.startsWith(dailyRoot)) return null
    return origin+url.pathname
  } catch { return null }
}

export function analytics(rows,known) {
  const map=new Map()
  for(const r of rows) {
    const url=pageURL(r.keys?.[0])
    if(!known.has(url)) continue
    if(!count(r.impressions)||!count(r.clicks)||r.clicks>r.impressions||
      (r.impressions>0 && (!has(r.position)||r.position<=0))) throw Error('invalid GSC row')
    const item=map.get(url)||{impressions:0,clicks:0,weight:0}
    item.impressions+=r.impressions
    item.clicks+=r.clicks
    item.weight+=r.impressions*(r.position||0)
    map.set(url,item)
  }
  for(const item of map.values()) {
    item.ctr=ratio(item.clicks,item.impressions)
    item.position=ratio(item.weight,item.impressions)
  }
  return map
}
async function search(api,known,startDate,endDate) {
  const rows=[]
  for(let startRow=0;startRow<100000;startRow+=25000) {
    const r=await api(gsc+'/searchAnalytics/query',{startDate,endDate,type:'web',dataState:'final',
      dimensions:['page'],aggregationType:'byPage',rowLimit:25000,startRow,
      dimensionFilterGroups:[{filters:[{dimension:'page',operator:'includingRegex',expression:'^https://ads[.]globalfacthub[.]com/daily-reports/'}]}]})
    rows.push(...(r.rows||[]))
    if((r.rows||[]).length<25000) return analytics(rows,known)
  }
  throw Error('GSC pagination limit')
}
async function traffic(api,id,known,dates) {
  if(!/^\d{1,16}$/.test(id||'')) return null
  const filter=(fieldName,value,matchType='EXACT')=>({filter:{fieldName,stringFilter:{matchType,value,caseSensitive:true}}})
  const data=await api('https://analyticsdata.googleapis.com/v1beta/properties/'+id+':runReport',{
    dateRanges:[{startDate:dates.start,endDate:dates.end}],
    dimensions:[{name:'landingPage'}],metrics:[{name:'sessions'}],limit:'100000',
    dimensionFilter:{andGroup:{expressions:[filter('hostName','ads.globalfacthub.com'),
      filter('sessionDefaultChannelGroup','Organic Search'),filter('landingPage',dailyRoot,'BEGINS_WITH')]}}
  })
  const rows=data.rows||[]
  if(data.rowCount>rows.length || data.metadata?.subjectToThresholding ||
    data.metadata?.dataLossFromOtherRow || data.metadata?.samplingMetadatas?.length) throw Error('partial GA4 result')
  const out=new Map()
  for(const r of rows) {
    const url=pageURL(origin+r.dimensionValues[0].value)
    const value=r.metricValues?.[0]?.value
    if(!known.has(url)) continue
    if(!/^\d+$/.test(value) || !count(Number(value))) throw Error('invalid GA4 row')
    out.set(url,(out.get(url)||0)+Number(value))
  }
  return out
}
export function indexStatus(result,url) {
  const code=result?.verdict
  if(code==='PASS' && result.googleCanonical && result.googleCanonical!==url) return 'Google 另选规范页'
  if(code==='PASS') return '已收录'
  if(code==='FAIL' || code==='NEUTRAL') return '未收录'
  return '未知'
}
async function inspect(api,url) {
  const data=await api('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
    {inspectionUrl:url,siteUrl:resource,languageCode:'zh-CN'})
  const index=data?.inspectionResult?.indexStatusResult
  return {index:indexStatus(index,url),reason:index?.coverageState||''}
}
const safe=async fn=>{try {return await fn()} catch {return null}}
export async function collect({now=new Date(),api,ga4,pages=inventory()}) {
  const dates=windowFor(now)
  const urls=new Set(pages.map(p=>p.url))
  if(urls.size!==pages.length||pages.some(p=>pageURL(p.url)!==p.url)) throw Error('Unexpected page')
  const access=api && await safe(()=>api(gsc))
  const ready=!!access && access.siteUrl===resource &&
    ['siteOwner','siteFullUser','siteRestrictedUser'].includes(access.permissionLevel)
  const query=(a,b)=>ready?safe(()=>search(api,urls,a,b)):null
  const [current,previous,ga]=await Promise.all([query(dates.start,dates.end),
    query(dates.previous,shift(dates.start,-1)),api?safe(()=>traffic(api,ga4,urls,dates)):null])
  const details=[]
  let checked=0,failures=0
  // Always cover recent stories and topic hubs first, rotate older URLs for large archives.
  const priority=pages.filter(p=>p.type!=='日报'||p.published>=shift(dates.date,-14))
  const backlog=pages.filter(p=>!priority.includes(p))
  const queue=[...priority,...backlog]
  const offset=Math.floor(Date.parse(dates.end)/604800000)*180%Math.max(1,queue.length)
  const sample=new Set([...priority.slice(0,60),...queue.slice(offset),...queue.slice(0,offset)].filter(Boolean))
  const selected=new Set([...sample].slice(0,240))
  for(const p of pages) {
    const nowRow=current?.get(p.url),before=previous?.get(p.url)
    let inspection
    if(ready && selected.has(p) && failures<4) {
      inspection=await safe(()=>inspect(api,p.url))
      if(!inspection) failures++
      else checked++
    }
    const notes=[]
    if(p.published>dates.end) notes.push('发布晚于统计期末')
    if(inspection?.reason) notes.push(inspection.reason)
    if(nowRow && before) notes.push('曝光环比增减 '+(nowRow.impressions-before.impressions)+'，点击增减 '+(nowRow.clicks-before.clicks))
    const advice=inspection?.index==='Google 另选规范页'?'检查重复页和规范链接':
      inspection?.index==='未收录'?'复查抓取、内链与页面差异':
      nowRow?.impressions>=100 && nowRow.ctr<0.02 && nowRow.position<=10?'抽查查询意图，测试更具体的标题':
      nowRow?.impressions>=100 && nowRow.position>10 && nowRow.position<=20?'补充相关数据对比及正文内链':''
    if(advice) notes.push(advice)
    details.push([dates.end,dates.start,dates.date,p.type,p.name,p.url,
      inspection?.index||(!ready?'待授权':!selected.has(p)?'轮查待检':'检查失败'),
      format(nowRow?.impressions),format(nowRow?.clicks),format(nowRow?.ctr),format(nowRow?.position),
      format(ga?.get(p.url)),!ready?'待核对授权':!current?'查询失败':nowRow?'已返回':'无返回行',
      !ga4?'未配置':!ga?'不可用':ga.has(p.url)?'已返回':'无返回行',notes.join('。')])
  }
  const sum=n=>total(details.map(row=>row[n]))
  const impressions=sum(7),clicks=sum(8),sessions=sum(11)
  const decided=details.filter(row=>['已收录','未收录','Google 另选规范页'].includes(row[6]))
  const passed=decided.filter(row=>row[6]==='已收录').length
  const flags=[]
  if(!ready) flags.push('GSC 权限待确认')
  else if(!current || !previous || failures) flags.push('部分查询失败')
  if(!ga) flags.push(ga4?'GA4 请求失败':'GA4 未配置')
  const summary=[dates.end,dates.start,dates.date,pages.length,decided.length?passed:'',format(impressions),
    format(clicks),format(ratio(clicks,impressions)),format(sessions),flags.join('，')||'已查询',
    '收录结论 '+decided.length+'/'+pages.length+'，有曝光数据的页面 '+(current?.size??'未知')+'。汇总仅含返回行。',
    !ready?'核对 Ads 网址前缀访问权限':passed<decided.length?'优先检查未收录和规范页差异':'按曝光及排名复核页面标题和内链']
  return {dates,summary,details,ready,checked,partial:!!api&&(!ready||!current||!previous||!!failures||!!ga4&&!ga)}
}

export function googleClient(token,fetchImpl=fetch) {
  if(!token) throw Error('Authorization required')
  return async (url,body)=>{
    const dest=new URL(url)
    if(dest.protocol!=='https:' || !['www.googleapis.com','analyticsdata.googleapis.com','searchconsole.googleapis.com',
      'sheets.googleapis.com'].includes(dest.host) || dest.username || dest.password) throw Error('Unexpected destination')
    const response=await fetchImpl(url,{method:body?'POST':'GET',redirect:'error',credentials:'omit',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      signal:AbortSignal.timeout(15000),body:body?JSON.stringify(body):undefined})
    if(!response.ok) throw Error('Google request unavailable')
    return response.json()
  }
}

export function additions(report,priorWeeks,priorDetails) {
  const exists=priorWeeks.some(row=>row[0]===report.dates.end)
  const keys=new Set(priorDetails.filter(row=>row[0]===report.dates.end).map(row=>row[5]))
  const details=report.details.filter(r=>!keys.has(r[5]))
  return {summary:exists?[]:[report.summary],details}
}

export async function writePrivate(api,sheet,report) {
  if(!/^[\w-]{20,120}$/.test(sheet)||!report.ready) throw Error('An authorized private output is required')
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+sheet+'/values/'
  const read=async range=>(await api(base+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE')).values||[]
  const [weeks,details]=await Promise.all([read('周报!A1:L'),read('页面明细!A1:F')])
  if(weeks[0]?.[0]!=='周末日期'||details[0]?.[5]!=='URL') throw Error('Check the private workbook template')
  const data=additions(report,weeks,details)
  const weekIndex=weeks.findIndex(r=>r[0]===report.dates.end)
  // A cloud checklist can precede API access. Fill its empty metrics while
  // keeping K/L (the analyst's notes) intact, even on a late retry.
  const upgrade=weekIndex>0 && weeks[weekIndex][9]==='仅技术核验' &&
    weeks[weekIndex].slice(4,9).every(v=>v==='' || v==null)
  for(const [range,values] of [['页面明细!A:O',data.details],['周报!A:L',data.summary]]) {
    if(!values.length) continue
    const result=await api(base+encodeURIComponent(range)+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{values})
    if(result.updates?.updatedRows!==values.length) throw Error('Worksheet did not confirm the append')
  }
  if(upgrade) {
    const number=weekIndex+1
    const result=await api(base.slice(0,-1)+':batchUpdate',{valueInputOption:'RAW',
      data:[{range:'周报!C'+number+':J'+number,values:[report.summary.slice(2,10)]}]})
    if(result.totalUpdatedRows!==1) throw Error('Worksheet did not confirm the update')
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const api=googleClient(process.env.ADS_GOOGLE_TOKEN)
    const report=await collect({api,ga4:process.env.ADS_GA4_PROPERTY})
    if(report.partial) throw Error('Incomplete response')
    await writePrivate(api,process.env.ADS_PRIVATE_SHEET_ID,report)
    console.log('Private weekly Ads report synchronized.')
  } catch {
    console.error('Ads search synchronization incomplete. Check Google API access, ownership, quotas and private workbook permissions.')
    process.exitCode=1
  }
}
