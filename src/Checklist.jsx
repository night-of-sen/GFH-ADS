import React, { useState } from 'react'
import { byId, catalog, isAffiliate, isPublisher } from './catalog'
import { External, channelHref } from './ui'
import { useQuery } from './useCampaigns'
import { createPlan } from './campaign'
import { Csv, ChannelSelect } from './ToolFields'

export function checksFor(item, goal) {
  const affiliate = isAffiliate(item)
  const commerce = goal === 'Sales' || item.category === 'Retail media'
  return [
    [
      'eligibility',
      'Access',
      'Confirm the account country, business entity, verification and required permissions in the provider portal.',
    ],
    [
      'market',
      'Access',
      'Check that the audience country, language and offer are available together. Verify any required licenses.',
    ],
    [
      'policy',
      'Access',
      'Read the channel rules and the restrictions for this industry, claim and destination.',
    ],
    ...(affiliate
      ? [
          [
            'permission',
            'Partner terms',
            'Confirm program acceptance, approved sites and traffic sources. Check paid search and trademark terms before buying traffic.',
          ],
          [
            'disclosure',
            'Partner terms',
            'Place a clear affiliate disclosure near the recommendation. Confirm the offer and its expiry.',
          ],
          [
            'payout',
            'Partner terms',
            'Verify payout currency, validation window, exclusions, reversals and minimum payout.',
          ],
          [
            'link',
            'Measurement',
            'Test the original partner link with an approved click reference. Confirm a click appears and redirects preserve the referral.',
          ],
        ]
      : [
          [
            'billing',
            'Budget',
            'Match account currency and time zone to the plan. Check tax, daily budget behavior, total limit, start and end dates.',
          ],
          [
            'stop',
            'Budget',
            'Record a spending limit, review date and stop condition. Keep the campaign paused during setup.',
          ],
          [
            'placements',
            'Creative',
            'Preview each language and placement. Check the objective, format, call to action and destination work together.',
          ],
          [
            'tracking',
            'Measurement',
            'Open the final link on mobile and desktop. Confirm redirects preserve tags and the intended variant loads.',
          ],
          ...(commerce
            ? [
                [
                  'feed',
                  'Store',
                  'For catalog campaigns, exclude ineligible products and verify shipping, price, stock and tax for this market. For direct sales, verify checkout.',
                ],
                [
                  'order',
                  'Store',
                  'Place a test order. Match the order ID, item or variant ID, value and currency to the feed and conversion event.',
                ],
              ]
            : []),
          ...(goal === 'Lead generation'
            ? [
                [
                  'lead',
                  'Measurement',
                  'Send a test lead. Check form permissions, consent, CRM delivery and duplicate handling.',
                ],
              ]
            : []),
          ...(goal === 'App installs'
            ? [
                [
                  'app',
                  'Measurement',
                  'Test the store and deep link on each device. Validate an install or first-open event in the measurement tool.',
                ],
              ]
            : []),
          [
            'event',
            'Measurement',
            'Test the primary outcome once. Check browser and server deduplication, reporting delay and the attribution window.',
          ],
        ]),
    [
      'consent',
      'Measurement',
      'Review consent and disclosure requirements. Confirm analytics honors the visitor’s choices and URLs contain no personal data.',
    ],
    [
      'review',
      'Final review',
      'Have the account owner review the actual settings and approvals in the portal before going live.',
    ],
  ]
}

function CheckForm({ draft, channel, campaigns, plan }) {
  const [selected, setItem] = useState(channel)
  const item = draft ? channel : selected
  const [manual, setManual] = useState({})
  const [goal, setGoal] = useState('Sales')
  const affiliate = isAffiliate(item)
  const currentGoal = draft?.fields.goal || (affiliate ? 'Affiliate sales' : goal)
  const list = checksFor(item, currentGoal)
  const checked = draft?.checks || manual
  const count = list.filter(([key]) => checked[key]).length
  const update = (key, done) =>
    draft
      ? campaigns.check(draft.id, key, done, draft.updated)
      : setManual({ ...manual, [key]: done })
  const brief = draft && createPlan(item, draft.fields)
  return (
    <div className="wk-twin">
      <div>
        <section className="panel wk-pane">
          <h2>{draft ? draft.fields.name : 'Campaign setup'}</h2>
          {draft ? (
            <>
              <p>
                {item.name} · {brief.Market} · {brief.Objective}
              </p>
              {brief.Days && (
                <p>
                  {brief.Days} days · {draft.fields.currency}{' '}
                  {brief['Planned spend (' + draft.fields.currency + ')']} planned
                </p>
              )}
              <p className="wk-note">{brief['Landing page']}</p>
              <button className="outline" onClick={() => plan(item, draft.fields, draft.id)}>
                Edit brief
              </button>
            </>
          ) : (
            <div className="wk-inputs">
              <ChannelSelect
                value={item}
                set={(v) => {
                  setItem(v)
                  setManual({})
                }}
              />
              {!affiliate && (
                <label>
                  Objective
                  <select
                    value={goal}
                    onChange={(e) => {
                      setGoal(e.target.value)
                      setManual({})
                    }}
                  >
                    {[
                      'Sales',
                      'Website traffic',
                      'Lead generation',
                      'App installs',
                      'Awareness',
                      'Engagement',
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              )}
              <button className="outline" onClick={() => plan(item, { goal: currentGoal })}>
                Plan this campaign
              </button>
            </div>
          )}
          <h3>Channel rules</h3>
          <p>{item.rules}</p>
          <div className="actions">
            <a href={channelHref(item)} className="external">
              Account guide
            </a>
            <External href={item.policy || item.url}>Provider guidance</External>
            <a
              className="external"
              href={'/tools/policy/?' + (draft ? 'draft=' + draft.id : 'channel=' + item.id)}
            >
              Review ad policy
            </a>
          </div>
        </section>
        {campaigns.list.length > 0 && (
          <section className="panel wk-pane">
            <h2>Saved briefs</h2>
            {campaigns.list.map((r) => (
              <a className="row-link" key={r.id} href={'/tools/checklist/?draft=' + r.id}>
                {r.fields.name} · {byId.get(r.channel).name}
              </a>
            ))}
          </section>
        )}
      </div>
      <section className="panel wk-pane">
        <div className="wk-row">
          <h2>Launch review</h2>
          <strong role="status">
            {count} of {list.length} checked
          </strong>
        </div>
        <progress max={list.length} value={count} aria-label="Reviewed launch checks" />
        <p className="wk-note">
          {draft
            ? 'Changes save to this brief on this device.'
            : 'Checks here are temporary. Open a saved brief to track progress across visits.'}{' '}
          These checks are self-reported. Only the provider can verify approval.
        </p>
        {campaigns.error && <p role="alert">{campaigns.error}</p>}
        {list.map(([key, group, label], i) => (
          <React.Fragment key={key}>
            {list[i - 1]?.[1] !== group && <h3>{group}</h3>}
            <label className="wk-check">
              <input
                type="checkbox"
                checked={!!checked[key]}
                onChange={(e) => update(key, e.target.checked)}
              />
              {label}
            </label>
          </React.Fragment>
        ))}
        <div className="actions">
          <Csv
            filename={item.id + '-review.csv'}
            rows={list.map(([key, group, task]) => ({
              Campaign: draft?.fields.name || '',
              Channel: item.name,
              Goal: currentGoal,
              Group: group,
              Task: task,
              Status: checked[key] ? 'Checked' : 'Pending',
            }))}
          >
            Export checklist
          </Csv>
          <External className="primary" href={item.launch || item.url}>
            Open {item.name}
          </External>
        </div>
      </section>
    </div>
  )
}
export default function Checklist({ campaigns, plan }) {
  const query = useQuery()
  const draft = campaigns.list.find((r) => r.id === query.get('draft'))
  const selected = byId.get(draft?.channel || query.get('channel'))
  const channel = selected && !isPublisher(selected) ? selected : catalog[0]
  return (
    <>
      {campaigns.ready && query.has('draft') && !draft && (
        <p role="alert">
          This saved brief is unavailable on this device. Showing an unsaved review.
        </p>
      )}
      <CheckForm key={draft?.id || channel.id} {...{ campaigns, draft, channel, plan }} />
    </>
  )
}
