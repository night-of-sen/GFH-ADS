import { writeFile } from 'node:fs/promises'
import { dailyRoot, reportPath, summary } from '../src/dailyFormat.js'
import { readArchive } from './daily-intake.mjs'

const issues=readArchive()
if (!issues.length) throw Error('At least one reviewed daily issue is required.')
const cards=issues.map(summary)
const articles=new Map(issues.map(i=>[reportPath(i),i]))
const scriptData=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const name='GlobalFactHub Ads'
const title='Daily Advertising Data Reports'
export function dailyHead(path,site) {
  if(path!=='/' && !path.startsWith(dailyRoot)) return []
  const item=articles.get(path)
  if(path!=='/' && path!==dailyRoot && !item) throw Error('Missing reviewed report '+path)
  const view=item?[item]:path===dailyRoot?cards:cards.slice(0,1)
  const tags=[
    '<link rel="alternate" type="application/rss+xml" title="'+title+'" href="'+site+dailyRoot+'feed.xml">',
    '<script type="application/json" id="daily-data">'+scriptData(view)+'</script>',
  ]
  if(path==='/') return tags
  tags.push('<meta property="og:url" content="'+site+path+'">',
    '<meta property="og:type" content="'+(item?'article':'website')+'">')
  const schema=item?{
    '@context':'https://schema.org','@type':'Article',inLanguage:'en',
    headline:item.title,description:item.intro,datePublished:item.report_date,
    mainEntityOfPage:site+path,author:{'@type':'Organization',name,url:site+'/'},
    publisher:{'@type':'Organization',name},citation:[...new Set(item.findings.map(f=>f.source_url))],
  }:{
    '@context':'https://schema.org','@type':'ItemList',name:title,
    itemListElement:cards.map((row,i)=>({'@type':'ListItem',position:i+1,url:site+reportPath(row),name:row.title})),
  }
  tags.push('<script type="application/ld+json">'+scriptData(schema)+'</script>')
  return tags
}
export function dailyLastmod(path) {
  const issue=path===dailyRoot?issues[0]:articles.get(path)
  return issue?'<lastmod>'+issue.report_date+'</lastmod>':''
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
}
