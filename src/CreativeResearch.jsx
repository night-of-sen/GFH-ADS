import React, { useEffect, useRef, useState } from 'react'
import { Plus, Upload, X, ArrowUpRight, Lightbulb } from 'lucide-react'
import { useQuery } from './useCampaigns'
import { byId, country } from './catalog'
import { External, Mark } from './ui'
import { Csv } from './ToolFields'
import {
  libraries,
  advertiserDomain,
  channels,
  markets,
  formats,
  angles,
  referenceFields,
  referenceKey,
  cleanReference,
  combineReferences,
  importReferences,
  referenceRows,
  filterReferences,
  emptyReference,
  fileLimit,
  maxReferences,
  today,
  patterns,
  testIdea,
} from './creativeResearch.js'

const store = 'gfh-creative-library-v1'
const examples = [
  {
    brand: 'Fern & Fold',
    channel: 'meta',
    market: 'US',
    format: 'Video',
    angle: 'Product demo',
    hook: 'A flat backpack unfolds into a weekend bag.',
    offer: 'Free delivery on the first order',
    proof: 'Packing demo with a timer',
    cta: 'Shop now',
  },
  {
    brand: 'Fieldnote Carry',
    channel: 'tiktok',
    market: 'GB',
    format: 'Video',
    angle: 'Product demo',
    hook: 'A commuter shows what fits under a train seat.',
    offer: 'Two sizes at the same price',
    proof: 'Side-by-side size test',
    cta: 'See sizes',
  },
  {
    brand: 'Fern & Fold',
    channel: 'google',
    market: 'US',
    format: 'Static image',
    angle: 'Lifestyle',
    hook: 'A carry-on beside an open train door at sunrise.',
    offer: 'Weekend collection',
    cta: 'Shop now',
  },
]
const displayMarket = (code) => (code ? country(code) : 'Market unknown')
const options = (items, label = (v) => v) =>
  items.map((v) => (
    <option value={v} key={v}>
      {label(v)}
    </option>
  ))
const channelOptions = (list) => options(list, (id) => byId.get(id).name)

function Library({ site }) {
  return (
    <article className="cr-library" aria-label={site.name}>
      <div>
        <Mark item={byId.get(site.id)} />
        <h3>{site.name}</h3>
      </div>
      <p className="wk-note">{site.note}</p>
      <div className="actions">
        <External href={site.url}>{site.manual ? 'Open site' : 'Open search'}</External>
        {site.alternate && <External href={site.alternate}>By keyword</External>}
      </div>
    </article>
  )
}

function Finder({ search, setSearch }) {
  const sites = libraries(search)
  const field = (key) => ({
    value: search[key],
    onChange: (e) => setSearch({ ...search, [key]: e.target.value }),
  })
  return (
    <section className="panel wk-inputs wk-pane">
      <h2>Search official ad libraries</h2>
      {!sites.some((site) => site.id === search.channel) && (
        <p className="wk-note">
          We have no dedicated library link for {byId.get(search.channel).name}. You can still save
          public references from this channel.
        </p>
      )}
      <div className="cr-search">
        <label>
          Brand or keyword
          <input
            type="search"
            placeholder="Company or product"
            maxLength={120}
            {...field('keyword')}
          />
        </label>
        <label>
          Advertiser domain
          <input placeholder="example.com" maxLength={2048} {...field('domain')} />
        </label>
        <label>
          Research market
          <select {...field('market')}>
            <option value="">All available markets</option>
            {options(markets, country)}
          </select>
        </label>
      </div>
      {advertiserDomain(search.domain) === null && (
        <p role="alert">Enter a valid domain. Google will open without a domain filter.</p>
      )}
      <p className="wk-note">
        Open a link to send the supported search fields to that library. Google uses just the domain
        and market. Check the filters on arrival. Availability varies by market and some sites
        require sign-in.{' '}
        <a className="external" href="/guides/creative-testing/">
          Design a creative test
        </a>
      </p>
      <div className="cr-libraries">
        {sites.slice(0, 4).map((site) => (
          <Library key={site.id} site={site} />
        ))}
      </div>
      <details>
        <summary>More official libraries ({sites.length - 4})</summary>
        <p className="wk-note">
          For links marked “Open site”, set filters on the platform. Several repositories cover only
          European placements.
        </p>
        <div className="cr-libraries">
          {sites.slice(4).map((site) => (
            <Library key={site.id} site={site} />
          ))}
        </div>
      </details>
    </section>
  )
}

// Decode a local raster file and store only a compact re-encoded preview without metadata.
async function thumbnail(file) {
  if (file.size > 4 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('Use a PNG, JPEG or WebP up to 4 MiB.')
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 480 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.72)
  } finally {
    image.close()
  }
}

function Editor({ draft, close, save }) {
  const ref = useRef(null)
  const [image, setImage] = useState(draft.image || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  async function attach(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setLoading(true)
    setError('')
    try {
      setImage(await thumbnail(file))
    } catch {
      setError('Could not create the preview. Try a smaller PNG, JPEG or WebP up to 4 MiB.')
    } finally {
      setLoading(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    try {
      const next = cleanReference({ ...Object.fromEntries(new FormData(e.currentTarget)), image })
      save(next, draft.source ? referenceKey(draft) : '')
      close()
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <dialog className="cr-dialog" aria-labelledby="cr-heading" ref={ref} onCancel={close}>
      <form className="wk-inputs" onSubmit={submit}>
        <div className="wk-row">
          <h2 id="cr-heading">{draft.source ? 'Edit reference' : 'Add reference'}</h2>
          <button className="icon" type="button" aria-label="Close editor" onClick={close}>
            <X size={19} />
          </button>
        </div>
        <p className="wk-note">
          Paste an individual ad’s public link. Describe the creative in your own words. Keep
          personal data, tracking IDs and private links out of this file.
        </p>
        <div className="cr-two">
          <label>
            Advertiser *
            <input required name="brand" defaultValue={draft.brand} maxLength={200} />
          </label>
          <label>
            Channel *
            <select name="channel" defaultValue={draft.channel}>
              {channelOptions(channels.map((c) => c.id))}
            </select>
          </label>
          <label>
            Market
            <select name="market" defaultValue={draft.market}>
              <option value="">Unknown</option>
              {options(markets, country)}
            </select>
          </label>
          <label>
            Date observed *
            <input name="seen" type="date" required defaultValue={draft.seen} max={today()} />
          </label>
        </div>
        <label>
          Ad reference URL *
          <input
            type="url"
            name="source"
            required
            defaultValue={draft.source}
            placeholder="https://"
            maxLength={2048}
          />
        </label>
        <div className="cr-two">
          <label>
            Format
            <select name="format" defaultValue={draft.format}>
              <option value="">Unknown</option>
              {options(formats)}
            </select>
          </label>
          <label>
            Creative angle
            <select name="angle" defaultValue={draft.angle}>
              <option value="">Unknown</option>
              {options(angles)}
            </select>
          </label>
          {['hook', 'offer', 'proof', 'cta'].map((key) => (
            <label key={key}>
              {referenceFields[key]}
              <input name={key} maxLength={200} defaultValue={draft[key]} />
            </label>
          ))}
        </div>
        <label>
          Research notes
          <textarea
            name="notes"
            maxLength={1000}
            rows={2}
            placeholder="Visual sequence, audience clues, landing page and test ideas"
            defaultValue={draft.notes}
          />
        </label>
        <label>
          Local thumbnail (optional)
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={loading}
            onChange={attach}
          />
        </label>
        <p className="wk-note">
          Use an image you have permission to save, up to 4 MiB. Only a small preview stays in this
          browser. CSV exports exclude images.
        </p>
        {image && (
          <div className="actions">
            <img src={image} alt="Reference preview" width={100} />
            <button type="button" className="text-button" onClick={() => setImage('')}>
              Remove thumbnail
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" disabled={loading}>
            {loading ? 'Preparing thumbnail…' : 'Save reference'}
          </button>
          <button type="button" className="outline" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  )
}

function Reference({ row, demo, edit, remove, marked, mark, full }) {
  const [confirm, setConfirm] = useState(false)
  return (
    <article className="cr-card" aria-label={row.brand + ' · ' + byId.get(row.channel).name}>
      <div className="wk-row">
        <label className="cr-check">
          <input type="checkbox" checked={marked} disabled={!marked && full} onChange={mark} />{' '}
          Compare
        </label>
        <span className="wk-note">{demo ? 'Fictional example' : row.seen}</span>
      </div>
      {row.image && (
        <img
          className="cr-thumb"
          src={row.image}
          alt={'Creative saved for ' + row.brand}
          loading="lazy"
        />
      )}
      <h3>{row.brand}</h3>
      <p className="wk-note">
        {byId.get(row.channel).name} · {displayMarket(row.market)}
        {row.source && ' · ' + new URL(row.source).hostname}
      </p>
      <div className="cr-tags">
        {[row.format, row.angle].filter(Boolean).map((value, i) => (
          <span key={i}>{value}</span>
        ))}
      </div>
      {row.hook && <p>{row.hook}</p>}
      {row.cta && (
        <p>
          <b>CTA</b> · {row.cta}
        </p>
      )}
      {(row.offer || row.proof || row.notes) && (
        <details>
          <summary>Observation notes</summary>
          {[row.offer, row.proof, row.notes].map(
            (value, i) =>
              value && (
                <p key={i}>
                  <b>{['Offer', 'Evidence', 'Notes'][i]}</b> · {value}
                </p>
              ),
          )}
        </details>
      )}
      {!demo &&
        (confirm ? (
          <div className="actions">
            <button className="outline" onClick={remove}>
              Confirm delete
            </button>
            <button className="text-button" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="actions">
            <External href={row.source}>View ad</External>
            <button className="text-button" onClick={() => edit(row)}>
              Edit
            </button>
            <button className="text-button" onClick={() => setConfirm(true)}>
              Delete
            </button>
          </div>
        ))}
    </article>
  )
}

function Comparison({ rows }) {
  return (
    <section className="wk-pane panel">
      <h2>Creative comparison</h2>
      <div className="cr-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Observation</th>
              {rows.map((row) => (
                <th key={referenceKey(row)}>
                  {row.brand}
                  {row.source && <External href={row.source}>Source</External>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.some((row) => row.image) && (
              <tr>
                <th scope="row">Thumbnail</th>
                {rows.map((row) => (
                  <td key={referenceKey(row)}>
                    {row.image ? (
                      <img
                        className="cr-thumb"
                        src={row.image}
                        alt={'Reference for ' + row.brand}
                      />
                    ) : (
                      '—'
                    )}
                  </td>
                ))}
              </tr>
            )}
            {[
              'channel',
              'market',
              'seen',
              'format',
              'angle',
              'hook',
              'offer',
              'proof',
              'cta',
              'notes',
            ].map((key) => (
              <tr key={key}>
                <th scope="row">{referenceFields[key]}</th>
                {rows.map((row) => (
                  <td key={referenceKey(row)}>
                    {key === 'channel'
                      ? byId.get(row.channel).name
                      : key === 'market'
                        ? displayMarket(row.market)
                        : row[key] || '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Patterns({ rows, selected, plan }) {
  const [angle, setAngle] = useState('')
  const ideaAngle = angle || patterns(rows, 'angle')[0]?.value || 'Other'
  const idea = testIdea(ideaAngle)
  const item = byId.get(rows[0].channel)
  function planTest() {
    const defaults = { name: 'Creative test · ' + ideaAngle, notes: idea }
    if (item.codes.includes(rows[0].market)) defaults.country = rows[0].market
    plan(item, defaults)
  }
  return (
    <section className="panel wk-pane cr-patterns">
      <h2>
        Patterns in {rows.length} {selected ? 'selected' : 'visible'}{' '}
        {rows.length === 1 ? 'reference' : 'references'}
      </h2>
      <p className="wk-note">
        Counts reflect your observations only. Repetition and time in market cannot establish spend,
        sales or profitability.
      </p>
      <div className="cr-trio">
        {['angle', 'format', 'cta'].map((key) => {
          const tally = patterns(rows, key)
          return (
            <div key={key}>
              <h3>{referenceFields[key]}</h3>
              {tally.length === 0 && <p className="wk-note">No observations</p>}
              {tally.slice(0, 3).map((p) => (
                <div className="cr-tally" key={p.value}>
                  <span>{p.value}</span>
                  <small>
                    {p.count} across {p.brands} {p.brands === 1 ? 'brand' : 'brands'}
                  </small>
                </div>
              ))}
              {tally.length > 3 && <small>Showing 3 of {tally.length} patterns</small>}
            </div>
          )
        })}
      </div>
      <div className="cr-idea wk-inputs">
        <label>
          <span>
            <Lightbulb size={16} /> Original test idea
          </span>
          <select value={ideaAngle} onChange={(e) => setAngle(e.target.value)}>
            {options(angles)}
          </select>
        </label>
        <p>{idea}</p>
        <div className="actions">
          {plan && (
            <button className="primary" onClick={planTest}>
              Plan test on {item.name}
            </button>
          )}
          <a className="external" href={'/tools/policy/?channel=' + item.id}>
            Check ad policy <ArrowUpRight size={15} />
          </a>
          <a className="external" href="/tools/experiment/">
            Review A/B results <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </section>
  )
}

const noFilters = { query: '', channel: '', market: '', angle: '', format: '' }

function Board({ rows, demo, edit, remove, plan }) {
  const [filters, filter] = useState(noFilters)
  const [selected, select] = useState([])
  const [limit, show] = useState(6)
  const top = useRef(null)
  const visible = filterReferences(rows, filters)
  const marked = visible.filter((row) => selected.includes(referenceKey(row)))
  const codes = (key) => [...new Set(rows.map((row) => row[key]).filter(Boolean))]
  const reset = (next) => {
    filter(next)
    show(6)
    select([])
  }
  const field = (key) => ({
    value: filters[key],
    onChange: (event) => reset({ ...filters, [key]: event.target.value }),
  })
  return (
    <>
      <section className="panel wk-pane">
        {demo && (
          <p className="cr-example">
            Fictional examples for learning the workflow. These stay separate from your saved
            research.
          </p>
        )}
        <div className="cr-filters wk-inputs">
          <label>
            Search references
            <input type="search" placeholder="Advertiser or note" {...field('query')} />
          </label>
          <label>
            Channel
            <select {...field('channel')}>
              <option value="">All channels</option>
              {channelOptions(codes('channel'))}
            </select>
          </label>
          <label>
            Market
            <select {...field('market')}>
              <option value="">All markets</option>
              {options(codes('market'), country)}
            </select>
          </label>
          <label>
            Format
            <select {...field('format')}>
              <option value="">All formats</option>
              {options(codes('format'))}
            </select>
          </label>
          <label>
            Creative angle
            <select {...field('angle')}>
              <option value="">All angles</option>
              {options(codes('angle'))}
            </select>
          </label>
        </div>
        <div className="wk-row">
          <p className="wk-note" role="status">
            {visible.length} of {rows.length} · Choose 2–4 references to compare
          </p>
          <div className="actions">
            {marked.length >= 2 && (
              <button className="primary" onClick={() => top.current?.focus()}>
                Compare selected ({marked.length})
              </button>
            )}
            <button className="text-button" onClick={() => reset(noFilters)}>
              Reset filters
            </button>
            {!demo && (
              <Csv filename="creative-research.csv" rows={referenceRows(visible)}>
                Export CSV
              </Csv>
            )}
          </div>
        </div>
        {visible.length ? (
          <div className="cr-trio">
            {visible.slice(0, limit).map((row) => {
              const key = referenceKey(row)
              const checked = selected.includes(key)
              return (
                <Reference
                  key={key}
                  row={row}
                  demo={demo}
                  edit={edit}
                  remove={() => remove(row)}
                  marked={checked}
                  full={marked.length >= 4}
                  mark={() =>
                    select(checked ? selected.filter((item) => key !== item) : [...selected, key])
                  }
                />
              )
            })}
          </div>
        ) : (
          <p>No matching references. Try another keyword or reset the filters.</p>
        )}
        {limit < visible.length && (
          <button className="outline" onClick={() => show(limit + 12)}>
            Show more ({visible.length - limit} remaining)
          </button>
        )}
      </section>
      {marked.length >= 2 && (
        <div ref={top} tabIndex={-1}>
          <Comparison rows={marked} />
        </div>
      )}
      {visible.length > 0 && (
        <Patterns
          rows={marked.length ? marked : visible}
          selected={marked.length > 0}
          plan={plan}
        />
      )}
    </>
  )
}

function Research({ channel, plan }) {
  const [search, setSearch] = useState({ channel, keyword: '', domain: '', market: '' })
  const [rows, setRows] = useState([])
  const [draft, setDraft] = useState(null)
  const [demo, setDemo] = useState(false)
  const [status, setStatus] = useState('')
  const [problem, setProblem] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [reading, setReading] = useState(false)
  const [version, setVersion] = useState(0)
  const original = useRef(null)
  const file = useRef(null)
  const edit = (row) => setDraft(row && { ...row, savedAt: original.current })

  useEffect(() => {
    function load() {
      try {
        const raw = localStorage.getItem(store)
        const list = raw === null ? [] : JSON.parse(raw)
        if (!Array.isArray(list) || list.length > maxReferences) throw new Error()
        const saved = list.map(cleanReference)
        if (new Set(saved.map(referenceKey)).size !== saved.length) throw new Error()
        original.current = raw
        setRows(saved)
        setLoaded(true)
        setProblem('')
      } catch {
        setLoaded(false)
        setProblem(
          'Saved references could not be read. Check browser storage before saving changes.',
        )
      }
    }
    load()
    function changed(event) {
      if (event.key !== null && event.key !== store) return
      load()
      setVersion((v) => v + 1)
      setStatus('References changed in another tab. Review the latest saved entries.')
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])

  function commit(next) {
    const data = JSON.stringify(next)
    if (!loaded || original.current !== localStorage.getItem(store))
      throw new Error('The saved file changed. Reload before continuing.')
    try {
      localStorage.setItem(store, data)
    } catch {
      throw new Error('Browser storage is full or unavailable. Try saving without an image.')
    }
    original.current = data
    setRows(next)
    setProblem('')
    setVersion((v) => v + 1)
  }
  function save(next, previous) {
    if (draft.savedAt !== original.current)
      throw new Error(
        'The library changed in another tab. Copy your edits and reopen the latest reference.',
      )
    const merged = combineReferences(rows, [next], previous)
    if (merged.skipped)
      throw new Error(
        'This URL is already saved for this channel and market. Edit the existing reference.',
      )
    commit(merged.rows)
    setStatus(previous ? 'Reference updated.' : 'Reference saved on this device.')
  }
  function remove(row) {
    try {
      commit(rows.filter((item) => item !== row))
      setStatus('Reference removed from this device.')
    } catch (error) {
      setProblem(error.message)
    }
  }
  async function upload(event) {
    const csv = event.target.files?.[0]
    if (!csv) return
    event.target.value = ''
    setReading(true)
    setStatus('')
    const base = original.current
    try {
      if (csv.size > fileLimit) throw new Error('Choose a CSV up to 2 MiB.')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await csv.arrayBuffer())
      const imported = importReferences(text)
      if (base !== original.current) throw new Error('References changed during import. Try again.')
      const merged = combineReferences(rows, imported)
      commit(merged.rows)
      setStatus(
        'Added ' +
          (imported.length - merged.skipped) +
          ' references. Skipped ' +
          merged.skipped +
          ' duplicates.',
      )
    } catch (error) {
      setProblem(error.message)
    } finally {
      setReading(false)
    }
  }
  return (
    <div className="cr-page">
      <Finder search={search} setSearch={setSearch} />
      <section className="panel wk-pane">
        <div className="wk-row">
          <h2>{demo ? 'Example references' : 'Saved references · ' + rows.length}</h2>
          <div className="actions">
            <button
              className="text-button"
              disabled={reading}
              onClick={() => {
                setDemo(!demo)
                setStatus('')
              }}
            >
              {demo ? 'Back to saved references' : 'Try examples'}
            </button>
            {!demo && (
              <>
                <input type="file" hidden ref={file} accept=".csv,text/csv" onChange={upload} />
                <button
                  className="outline"
                  disabled={!loaded || reading}
                  onClick={() => file.current.click()}
                >
                  <Upload size={16} /> {reading ? 'Reading…' : 'Import CSV'}
                </button>
                <button
                  className="primary"
                  disabled={!loaded || reading}
                  onClick={() =>
                    edit({
                      ...emptyReference,
                      brand: search.keyword,
                      market: search.market,
                      channel,
                      seen: today(),
                    })
                  }
                >
                  <Plus size={16} /> Add reference
                </button>
              </>
            )}
          </div>
        </div>
        {!demo && (
          <>
            <p className="wk-note">
              Collect individual ad links, hooks and offers here. Save up to {maxReferences}{' '}
              observations in this browser. Clearing site data removes them. Export your notes for
              backup.
            </p>
            <details>
              <summary>CSV format and limits</summary>
              <p className="wk-note">
                Use UTF-8 CSV up to 2 MiB with brand, channel, source and seen (YYYY-MM-DD). Use a
                channel name or ID, a public HTTPS link and an optional two-letter market code. Keep
                the template’s headings. Format and angle values must match the editor. Existing
                references stay intact. Repeated URLs in the same channel and market are skipped.
              </p>
              <p className="wk-note">
                Exports include all filtered rows and exclude local thumbnails.
              </p>
              <Csv filename="creative-research-template.csv" rows={[emptyReference]}>
                Download CSV template
              </Csv>
            </details>
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
        {status && <p role="status">{status}</p>}
      </section>
      {(demo || rows.length > 0) && (
        <Board
          key={String(demo) + version}
          rows={demo ? examples : rows}
          demo={demo}
          edit={edit}
          remove={remove}
          plan={plan}
        />
      )}
      {draft && <Editor draft={draft} close={() => edit(null)} save={save} />}
    </div>
  )
}

export default function CreativeResearch({ plan }) {
  const requested = useQuery().get('channel')
  const channel = channels.some((item) => item.id === requested) ? requested : 'meta'
  return <Research key={channel} channel={channel} plan={plan} />
}
