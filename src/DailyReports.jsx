import React, { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Newspaper, Rss, Search } from 'lucide-react'
import { archive, dailyRoot, links, reportPath } from './dailyData'
import { DailyTopic, TopicLinks } from './DailyTopics.jsx'
import { filterReports } from './dailyTopics.js'
import DailyVideo from './DailyVideo.jsx'
import { dateLabel, figure, issueNumber } from './dailyFormat'
import './dailyReports.css'

const types = {case:'Campaign case',study:'Research study',estimate:'Estimate',official:'Official data'}
const stamp = i => <time dateTime={i.report_date}>{dateLabel(i.report_date)}</time>

export function LatestReport() {
  const latest=archive[0]
  if (!latest) return null
  return <aside className="daily-strip" aria-label="Latest advertising report">
    <div className="wrap">
      <a className="daily-label" href={dailyRoot}><Newspaper size={19}/> Daily Reports</a>
      <a className="daily-link" href={reportPath(latest)}>
        {stamp(latest)}
        <strong>{latest.title}</strong>
        <span>Read report <ArrowRight size={17}/></span>
      </a>
    </div>
  </aside>
}

function Feature({row}) {
  const f=row.lead
  return <a className="dr-feature" href={reportPath(row)}>
    <div className="dr-lead">
      <div className="dr-line"><b>Latest report</b> {stamp(row)} · No. {issueNumber(row)}</div>
      <h2>{row.title}</h2>
      <p>{row.intro}</p>
      <strong>Read full report <ArrowRight size={18}/></strong>
    </div>
    <div className="dr-panel">
      <span>{types[f.evidence_grade]} · {f.market}</span>
      <strong>{figure(f)}</strong>
      <span>{f.metric}</span>
    </div>
  </a>
}

function ScopeSelect({kind,value,onChange}) {
  const options=links.filter(link=>link.kind===kind)
  if (!options.length) return null
  return <select aria-label={kind==='country'?'Country':'Platform'} value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{kind==='country'?'All countries':'All platforms'}</option>
    {options.map(t=><option key={t.slug} value={t.slug}>{t.name}</option>)}
  </select>
}

function ReportIndex() {
  const input=useRef(null)
  const [query,setQuery]=useState('')
  const [country,setCountry]=useState('')
  const [platform,setPlatform]=useState('')
  const active=Boolean(query.trim() || country || platform)
  const matches=active?filterReports(archive,{query,country,platform}):archive.slice(1)
  function clear() {
    setCountry('')
    setPlatform('')
    setQuery('')
    input.current.focus()
  }
  return <main className="wrap daily-desk">
    <div className="dr-line"><b>GlobalFactHub Ads</b><a href="#find-reports"><Search size={16}/> Find a report</a>
      <a href={dailyRoot+'feed.xml'}><Rss size={16}/> RSS feed</a></div>
    <h1>Daily Ad <em>Reports</em></h1>
    <p className="dr-deck">Advertising results, market signals and tests for cross-border campaigns.</p>
    {archive[0] && <Feature row={archive[0]}/>}
    <TopicLinks links={links}/>
    <div className="dr-filter" id="find-reports" role="search" aria-label="All daily reports" tabIndex={-1}>
      <div className="dr-filter-title">
        <h2>{active?'Search results':'Past reports'}</h2>
        <button type="button" disabled={!active && !query} onClick={clear}>Clear filters</button>
      </div>
      <div className="dr-fields">
        <label><Search size={18} aria-hidden="true"/><input aria-label="Search reports" type="search" ref={input}
          placeholder="Topic, date or issue number" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <ScopeSelect kind="country" value={country} onChange={setCountry}/>
        <ScopeSelect kind="platform" value={platform} onChange={setPlatform}/>
      </div>
      <p role="status" aria-atomic="true">{active
        ? matches.length ? matches.length+(matches.length===1?' report found.':' reports found.') : 'No reports match. Try a broader search or clear the filters.'
        : 'Search all editions, including the latest report.'}
        {country && platform && ' Both filters must match the same finding.'}</p>
    </div>
    {matches.map(i=><a className="dr-row" key={i.issue_id} href={reportPath(i)}>
      <div>{stamp(i)}<span>No. {issueNumber(i)}</span></div>
      <div><h3>{i.title}</h3><p>{i.intro}</p></div>
      <ArrowRight size={22}/>
    </a>)}
    {!active && !matches.length && <p>The first edition is above.</p>}
    <p className="dr-foot">Looking for channel comparisons? <a href="/reports/">Browse platform reports <ArrowRight size={16}/></a></p>
  </main>
}

function ScopeLink({kind,slug,topics,children}) {
  const topic=slug && topics.find(t=>t.kind===kind && t.slug===slug)
  return topic?<a href={topic.path}>{children}<ArrowRight size={14} aria-hidden="true"/></a>:children
}

function Finding({item,scope,topics}) {
  const f=item
  return <section className="dr-finding">
    <div className="dr-number">
      <span>{types[f.evidence_grade]}</span>
      <strong>{figure(f)}</strong>
      <h3>{f.metric}</h3>
      <p>{f.comparison_basis}</p>
    </div>
    <div className="dr-evidence">
      <div className="dr-line">
        <ScopeLink kind="country" slug={scope[0]} topics={topics}>{f.market}</ScopeLink>
        <span>· {f.industry} ·</span>
        <ScopeLink kind="platform" slug={scope[1]} topics={topics}>{f.platform}</ScopeLink>
      </div>
      <p>{f.implication}</p>
      <dl>
        <dt>Period</dt><dd>{f.measurement_period}</dd>
        <dt>Sample</dt><dd>{f.sample || 'Not disclosed by the publisher.'}</dd>
        <dt>Limits</dt><dd>{f.limitations}</dd>
        <dt>Source</dt><dd><a href={f.source_url} target="_blank" rel="noreferrer">{f.source_name} <ArrowUpRight size={15}/></a> · {f.source_date?dateLabel(f.source_date):'Date unconfirmed'}</dd>
      </dl>
    </div>
  </section>
}

function Article({issue:i}) {
  return <main className="wrap daily-desk dr-article">
    <div className="dr-line"><a href={dailyRoot}><ArrowLeft size={16}/> Daily Reports</a> {stamp(i)} · No. {issueNumber(i)}</div>
    <article>
      <h1>{i.title}</h1>
      <p className="dr-deck">{i.intro}</p>
      <div className="dr-range">Research window · {dateLabel(i.research_window.start)} – {dateLabel(i.research_window.end)} · GlobalFactHub Ads</div>
      <DailyVideo video={i.video}/>
      <h2>What the numbers show</h2>
      {i.findings.map((f,j)=><Finding key={j} item={f} scope={i.scopes[j]} topics={i.links}/>)}
      <div className="dr-notes">
        <section><h2>Tests to consider</h2><ol>{i.recommended_tests.map((test,j)=><li key={j}>{test}</li>)}</ol></section>
        <section><h2>Evidence gaps</h2><ul>{i.data_gaps.map((gap,j)=><li key={j}>{gap}</li>)}</ul>
          <p>For research only. These figures never set your campaign budget.</p>
        </section>
      </div>
    </article>
    <TopicLinks links={i.links}/>
    <div className="dr-bottom"><a href={dailyRoot}><ArrowLeft size={16}/> All daily reports</a>
      <a href="/tools/">Explore ad tools <ArrowRight size={16}/></a></div>
  </main>
}

export function DailyReports({issue,topic}) {
  if (topic) return <DailyTopic topic={topic} links={links}/>
  return issue?<Article issue={issue}/>:<ReportIndex/>
}
