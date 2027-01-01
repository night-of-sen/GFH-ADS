import { summary } from './dailyFormat.js'
import { buildTopics, topicIndex, scopeIndex } from './dailyTopics.js'
export { dailyRoot, reportPath } from './dailyFormat.js'

// Production clients only need the current article or the index summaries.
// The full archive stays in the build process, outside the shared client bundle.
let archive,topics,links
if (import.meta.env.SSR || import.meta.env.DEV) {
  const issues=Object.values(import.meta.glob('../content/daily/*.json',{eager:true,import:'default'}))
  const videos=Object.values(import.meta.glob('../content/videos/*.json',{eager:true,import:'default'}))
  topics=buildTopics(issues)
  links=topicIndex(topics)
  const scopes=scopeIndex(issues)
  archive=issues.sort((a,b)=>b.report_date.localeCompare(a.report_date)).map(i=>({
    ...i,...summary(i),scopes:scopes.get(i.issue_id),video:videos.find(v=>v.issue_id===i.issue_id),
    links:links.filter((_,idx)=>topics[idx].items.some(row=>row.issue===i)),
  }))
} else {
  const data=JSON.parse(document.getElementById('daily-data')?.textContent || '{}')
  archive=data.archive || []
  topics=data.topic?[data.topic]:[]
  links=data.links || []
}
export { archive,topics,links }
