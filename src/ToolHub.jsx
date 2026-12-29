import React, { useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { byId, country } from './catalog'
import { Mark } from './ui'
import { checksFor } from './Checklist.jsx'
import references from './referenceIndex.json'

const groups = [
  [3, 'Research & optimization'],
  [0, 'Before launch'],
  [1, 'Running campaigns'],
]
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
                  <a className="outline" href={'/tools/policy/?draft=' + row.id}>
                    Review policy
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
        {features
          .filter((tool) => tool.group === 2)
          .map(({ href, title, Icon, description }) => (
            <a key={href} href={href} className="panel bench-entry">
              <Icon size={30} />
              <div>
                <h2>{title}</h2>
                <p className="wk-note">
                  {href === '/tools/rates/'
                    ? 'Browse rates for ' +
                      references.marketCount +
                      ' countries and territories, app installs, affiliate payouts and niche placements.'
                    : href === '/tools/benchmarks/'
                      ? 'Explore ' +
                        references.studyCount +
                        ' datasets across paid search, Meta, TikTok and Amazon. Estimate click, lead and purchase costs by industry.'
                      : description}
                </p>
              </div>
              <ArrowRight size={20} />
            </a>
          ))}
      </div>
      {groups.map(([i, label]) => (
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
