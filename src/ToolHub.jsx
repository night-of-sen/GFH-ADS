import React, { useState } from 'react'
import { ArrowRight, Plus, ChartColumn, Globe2 } from 'lucide-react'
import { byId, country } from './catalog'
import { Mark } from './ui'
import { checksFor } from './Checklist.jsx'
import references from './referenceIndex.json'

const groups = ['Before launch', 'Running campaigns']
function Campaigns({ campaigns, plan }) {
  const [deleting, confirmDelete] = useState(null)
  return (
    <section className="panel wk-campaigns">
      <div className="wk-row">
        <h2>My campaign briefs</h2>
        <button className="outline" onClick={() => plan()}>
          <Plus size={16} />
          New brief
        </button>
      </div>
      <p className="wk-note">
        Generate a brief and choose “Save brief on this device” to keep it here with its checklist.
        Clearing browser data removes saved briefs.
      </p>
      {campaigns.error && <p role="alert">{campaigns.error}</p>}
      {campaigns.list.map((row) => {
        const item = byId.get(row.channel)
        const tasks = checksFor(item, row.fields.goal)
        return (
          <article className="wk-row wk-campaign" key={row.id}>
            <div className="identity">
              <Mark item={item} />
              <div>
                <h3>{row.fields.name}</h3>
                <p className="wk-note">
                  {item.name} · {country(row.fields.country)} · {row.fields.goal} ·{' '}
                  {tasks.filter(([key]) => row.checks[key]).length}/{tasks.length} checked
                </p>
              </div>
            </div>
            <div className="actions">
              {deleting?.id === row.id ? (
                <>
                  <button className="outline" onClick={() => confirmDelete(null)}>
                    Cancel
                  </button>
                  <button
                    className="outline"
                    onClick={() => {
                      campaigns.remove(row.id, deleting)
                      confirmDelete(null)
                    }}
                  >
                    Confirm deletion
                  </button>
                </>
              ) : (
                <>
                  <a className="outline" href={'/tools/checklist/?draft=' + row.id}>
                    Checklist
                  </a>
                  {row.fields.budget ? (
                    <a className="outline" href={'/tools/performance/?draft=' + row.id}>
                      Audit spend
                    </a>
                  ) : (
                    <a className="outline" href="/tools/reconcile/">
                      Review orders
                    </a>
                  )}
                  <button className="outline" onClick={() => plan(item, row.fields, row.id)}>
                    Edit brief
                  </button>
                  <button className="text-button" onClick={() => confirmDelete(row)}>
                    Delete
                  </button>
                </>
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}

export default function ToolHub({ features, ...props }) {
  return (
    <>
      <div className="rate-entries">
        <a href="/tools/rates/" className="panel bench-entry">
          <Globe2 size={30} />
          <div>
            <h2>Global ad costs &amp; commissions</h2>
            <p className="wk-note">
              Browse rates for {references.marketCount} countries and territories, app installs,
              affiliate payouts and niche placements.
            </p>
          </div>
          <ArrowRight size={20} />
        </a>
        <a href="/tools/benchmarks/" className="panel bench-entry">
          <ChartColumn size={30} />
          <div>
            <h2>Ad cost benchmarks</h2>
            <p className="wk-note">
              Explore {references.studyCount} datasets across paid search, Meta, TikTok and Amazon.
              Estimate click, lead and purchase costs by industry.
            </p>
          </div>
          <ArrowRight size={20} />
        </a>
      </div>
      {groups.map((label, i) => (
        <section key={label} className="wk-group">
          <h2>{label}</h2>
          <div className="wk-grid">
            {features
              .filter((t) => t.group === i)
              .map(({ href, title, description, Icon }) => (
                <a key={href} href={href} className="panel wk-card">
                  <div className="wk-row">
                    <Icon size={25} />
                    <ArrowRight size={18} />
                  </div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </a>
              ))}
          </div>
        </section>
      ))}
      <Campaigns {...props} />
    </>
  )
}
