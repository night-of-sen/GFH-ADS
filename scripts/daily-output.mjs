import { writeFile } from 'node:fs/promises'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dailyRoot, reportPath, summary } from '../src/dailyFormat.js'
import { buildTopics, topicIndex, scopeIndex } from '../src/dailyTopics.js'
import { validateVideo, videoObject } from '../src/dailyVideo.js'
import { readArchive, parse } from './daily-intake.mjs'
import { byId, isAffiliate, isPublisher } from '../src/catalog.js'

const issues=readArchive()
if (!issues.length) throw Error('At least one reviewed daily issue is required.')
const cards=issues.map(summary)
const scopes=scopeIndex(issues)
const articles=new Map(issues.map(i=>[reportPath(i),i]))
const topics=buildTopics(issues)
const links=topicIndex(topics)
const byPath=new Map(topics.map(t=>[t.path,t]))
const folder=new URL('../content/videos/',import.meta.url)
const videos=new Map()
if(existsSync(folder)) for (const entry of readdirSync(folder,{withFileTypes:true})) {
  if(!entry.name.endsWith('.json')) continue
  const issue=issues.find(i=>entry.name===i.issue_id+'.json')
  if(!entry.isFile() || !issue) throw Error('An English video must match a published issue.')
  const v=parse(readFileSync(new URL(entry.name,folder),'utf8'))
  videos.set(issue.issue_id,validateVideo(v,issue))
}
for(const issue of issues) if(issue.english_video.status!=='unavailable')
  throw Error('Public videos require an independently reviewed video file.')

export function reportVideos() { return new Map(videos) }
function viewFor(path,item,topic) {
  if (path==='/') return {archive:cards.slice(0,1)}
  if (item) return {archive:[{...item,scopes:scopes.get(item.issue_id),video:videos.get(item.issue_id),
    links:links.filter((_,i)=>topics[i].items.some(row=>row.issue===item))}]}
  if (topic) return {links,topic:{...topic,items:topic.items.map(({issue,findings})=>({
    issue:{issue_id:issue.issue_id,report_date:issue.report_date},findings,
  }))}}
  return {links,archive:cards.map(card=>({...card,scopes:scopes.get(card.issue_id)}))}
}
const scriptData=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const name='GlobalFactHub Ads'
const title='Daily Advertising Data Reports'
export function dailyHead(path,site) {
  const channel=byId.get(path.match(/^\/channels\/([\w-]+)\/$/)?.[1])
  if(channel && !isAffiliate(channel) && !isPublisher(channel)) {
    const matched=links.filter(t=>t.kind==='platform' && t.name===channel.name)
    if(matched.length) return ['<script type="application/json" id="daily-data">'+scriptData({links:matched})+'</script>']
  }
  if(path!=='/' && !path.startsWith(dailyRoot)) return []
  const item=articles.get(path)
  const topic=byPath.get(path)
  if(path!=='/' && path!==dailyRoot && !item && !topic) throw Error('Missing reviewed report '+path)
  const view=viewFor(path,item,topic)
  const tags=[
    '<link rel="alternate" type="application/rss+xml" title="'+title+'" href="'+site+dailyRoot+'feed.xml">',
    '<script type="application/json" id="daily-data">'+scriptData(view)+'</script>',
  ]
  if(path==='/') return tags
  tags.push('<meta property="og:url" content="'+site+path+'">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="robots" content="index,follow,max-image-preview:large">',
    '<meta property="og:type" content="'+(item?'article':'website')+'">')
  const video=videos.get(item?.issue_id)
  const heading=item?.title || topic?.title || title
  const trail=[['Ads',site+'/'],['Daily Reports',site+dailyRoot]]
  if(path!==dailyRoot) trail.push([heading,site+path])
  const breadcrumb={'@context':'https://schema.org','@type':'BreadcrumbList',
    itemListElement:trail.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))}
  tags.push('<script type="application/ld+json">'+scriptData(breadcrumb)+'</script>')
  const list=topic?topic.items.map(({issue,findings})=>({
    report_date:issue.report_date,title:topic.name+' · '+findings[0].metric+' · '+issue.report_date,
  })):cards
  const schema=item?{
    '@context':'https://schema.org','@type':'Article',inLanguage:'en',
    headline:item.title,description:item.intro,datePublished:item.report_date,
    mainEntityOfPage:site+path,author:{'@type':'Organization',name,url:site+'/'},
    image:[video?.thumbnail_url || site+'/lumiere/ads-social.webp'],
    ...(video?{video:videoObject(video),dateModified:video.upload_date}:{}),
    publisher:{'@type':'Organization',name},citation:[...new Set(item.findings.map(f=>f.source_url))],
  }:{
    '@context':'https://schema.org','@type':'CollectionPage',name:heading,url:site+path,inLanguage:'en',
    mainEntity:{'@type':'ItemList',numberOfItems:list.length,
      itemListElement:list.map((row,i)=>({'@type':'ListItem',position:i+1,url:site+reportPath(row),name:row.title}))},
  }
  tags.push('<script type="application/ld+json">'+scriptData(schema)+'</script>')
  return tags
}
export function dailyLastmod(path) {
  const issue=path===dailyRoot?issues[0]:articles.get(path)
  const day=byPath.get(path)?.updated || (path!==dailyRoot && videos.get(issue?.issue_id)?.upload_date) || issue?.report_date
  return day?'<lastmod>'+day+'</lastmod>':''
}
export async function writeDailyFeeds(site) {
  const rows=cards.map(row=>({...row,url:site+reportPath(row)}))
  const feed=rows.slice(0,40).map(row=>[
    '<item><title>'+xml(row.title)+'</title>',
    '<link>'+row.url+'</link><guid isPermaLink="true">'+row.url+'</guid>',
    '<description>'+xml(row.intro)+'</description>',
    '<pubDate>'+new Date(row.report_date+'T00:00:00Z').toUTCString()+'</pubDate></item>',
  ].join('')).join('\n')
  await writeFile('dist'+dailyRoot+'feed.xml','<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<rss version="2.0"><channel><title>'+name+' | '+title+'</title><link>'+site+dailyRoot+
    '</link><description>Cross-border advertising research and field tests</description><language>en</language>\n'+feed+'\n</channel></rss>')
  await writeFile('dist'+dailyRoot+'index.json',JSON.stringify({language:'en',control_code:'editorial_only',reports:rows}))
  await writeFile('dist'+dailyRoot+'topics.json',JSON.stringify(links.map(t=>({...t,url:site+t.path}))))
}
