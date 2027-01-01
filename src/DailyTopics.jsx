import React from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Globe2, Layers3 } from 'lucide-react'
import { dailyRoot, dateLabel, figure, issueNumber, reportPath } from './dailyFormat.js'
import './dailyTopics.css'
import { catalog, isAffiliate, isPublisher } from './catalog.js'
import { channelHref } from './ui'

const grades={case:'Campaign case',study:'Research study',estimate:'Estimate',official:'Official data'}
const countLabel=n=>n+' '+(n===1?'report':'reports')
const date=day=><time dateTime={day}>{dateLabel(day)}</time>

function LinkGroup({links,label,Icon}) {
  if(!links.length) return null
  const list=rows=><ul>{rows.map(link=><li key={link.path}>
    <a href={link.path}>{link.name} <span aria-label={countLabel(link.count)}>{link.count}</span></a>
  </li>)}</ul>
  return <div className="dt-group">
    <h3><Icon size={17} aria-hidden="true"/>{label}</h3>
    {list(links.slice(0,8))}
    {links.length>8 && <details>
      <summary>Show {links.length-8} more</summary>
      {list(links.slice(8))}
    </details>}
  </div>
}

export function TopicLinks({links=[]}) {
  if (!links.length) return null
  return <nav className="dt-navigation" aria-label="Advertising report topics">
    <h2>Browse reports</h2>
    <LinkGroup links={links.filter(t=>t.kind==='country')} label="By country" Icon={Globe2}/>
    <LinkGroup links={links.filter(t=>t.kind==='platform')} label="By platform" Icon={Layers3}/>
  </nav>
}

function Evidence({finding:f,kind}) {
  const scope=kind==='country'?f.platform:f.market
  return <section className="dt-finding">
    <div>
      <p className="dt-kicker">{grades[f.evidence_grade]}</p>
      <strong className="dt-value">{figure(f)}</strong>
      <h3>{f.metric}</h3>
      <p className="dt-basis">{f.comparison_basis}</p>
    </div>
    <div className="dt-reading">
      <p className="dt-scope">{scope} · {f.industry}</p>
      <p>{f.implication}</p>
      <dl>
        <dt>Period</dt><dd>{f.measurement_period}</dd>
        <dt>Sample</dt><dd>{f.sample || 'The source does not specify the sample.'}</dd>
        <dt>Limits</dt><dd>{f.limitations}</dd>
        <dt>Source</dt><dd>
          <a href={f.source_url} rel="noreferrer" target="_blank">
            {f.source_name} <ArrowUpRight size={15} aria-hidden="true"/>
          </a> · {f.source_date?date(f.source_date):'Publication date unavailable'}
        </dd>
      </dl>
    </div>
  </section>
}

export function DailyTopic({topic,links=[]}) {
  const {kind,name,path,title,items,updated}=topic
  const heading=title.substring(name.length).trim()
  const dimensions=new Set(items.flatMap(row=>row.findings.map(f=>kind==='country'?f.platform:f.market)))
  const compact=[...dimensions].slice(0,4).join(' · ')
  const older=items.slice(12)
  const channel=kind==='platform' && catalog.find(c=>c.name===name && !isAffiliate(c) && !isPublisher(c))
  return <main className="daily-topic">
    <div className="dt-hero">
      <div className="wrap">
        <a href={dailyRoot}><ArrowLeft size={16} aria-hidden="true"/>Daily Reports</a>
        <p className="dt-kicker">{kind==='country'?'Country research':'Platform research'}</p>
        <h1>{name} <em>{heading}</em></h1>
        <p className="dt-coverage">{countLabel(items.length)} · Updated {date(updated)}</p>
        <p className="dt-dimensions">{compact}{dimensions.size>4?' · and more':''}</p>
      </div>
    </div>
    <div className="wrap dt-content">
      <p className="dt-explainer">{kind==='country'
        ? 'Check what each figure measures before planning a campaign. Retail demand alone cannot predict acquisition costs.'
        : 'Check each campaign’s baseline and attribution window. Differences between advertisers can affect the results.'}</p>
      {items.slice(0,12).map(({issue,findings})=><article key={issue.issue_id} className="dt-edition">
        <div className="dt-issue">
          <h2>{date(issue.report_date)} <span>· No. {issueNumber(issue)}</span></h2>
          <a href={reportPath(issue)} aria-label={'Read the full report for '+dateLabel(issue.report_date)}>
            Full report <ArrowRight size={16} aria-hidden="true"/>
          </a>
        </div>
        {findings.map((f,i)=><Evidence key={i} finding={f} kind={kind}/>)}
      </article>)}
      {older.length>0 && <section className="dt-earlier"><h2>Earlier reports</h2>
        <ul>{older.map(({issue,findings})=><li key={issue.issue_id}>
          <a href={reportPath(issue)}>{date(issue.report_date)} · {findings.map(f=>f.metric).join(' · ')}</a>
        </li>)}</ul>
      </section>}
      {channel && <div className="dt-issue">
        <h2>Planning a campaign?</h2>
        <a href={channelHref(channel)}>{name} setup and eligibility <ArrowRight size={16}/></a>
      </div>}
      <TopicLinks links={links.filter(t=>t.path!==path)}/>
    </div>
  </main>
}
