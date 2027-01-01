export const dailyRoot='/daily-reports/'
export const reportPath = issue => dailyRoot + issue.report_date + '/'
export const issueNumber = issue => issue.issue_id.slice(8)
export const dateLabel = day => new Date(day+'T00:00:00Z').toLocaleDateString('en-US',{
  month:'short',day:'numeric',year:'numeric',timeZone:'UTC',
})
export function figure({value, unit}) {
  const prefix=value<0?'−':''
  return prefix + Math.abs(value).toLocaleString('en-US',{maximumSignificantDigits:12}) +
    (unit==='x'?'×':(unit==='%'?'':' ')+unit)
}
export function summary({issue_id,report_date,title,intro,findings}) {
  const {market,platform,metric,value,unit,evidence_grade}=findings[0]
  return {issue_id,report_date,title,intro,
    topics:[...new Set(findings.flatMap(f=>[f.market,f.platform,f.industry]))],
    lead:{market,platform,metric,value,unit,evidence_grade},
  }
}
