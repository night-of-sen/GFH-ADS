import { summary } from './dailyFormat.js'
export { dailyRoot, reportPath } from './dailyFormat.js'

// Production clients only need the current article or the index summaries.
// The full archive stays in the build process, outside the shared client bundle.
let archive
if (import.meta.env.SSR || import.meta.env.DEV) {
  const issues=Object.values(import.meta.glob('../content/daily/*.json',{eager:true,import:'default'}))
  archive=issues.sort((a,b)=>b.report_date.localeCompare(a.report_date)).map(i=>({...i,...summary(i)}))
} else {
  archive=JSON.parse(document.getElementById('daily-data')?.textContent || '[]')
}
export { archive }
