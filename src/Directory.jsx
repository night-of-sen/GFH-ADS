import React, { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Calculator,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Globe2,
  Layers,
  LayoutGrid,
  List,
  Search,
  Target,
  X,
} from 'lucide-react'
import {
  catalog,
  country,
  marketsOf,
  categoriesOf,
  pricesOf,
  isAffiliate,
  isPublisher,
  filterCatalog,
} from './catalog'
import { Mark, Flag, Filter, Save, channelHref } from './ui'
import Globe from './Globe'
import AdExhibit from './AdExhibit'

const workflow = [
  ['match', 'Channel finder', 'Match your audience', Target],
  ['rates', 'Ad costs by market', 'Compare channel rates', CircleDollarSign],
  ['forecast', 'Budget forecast', 'Estimate leads and sales', Calculator],
  ['performance', 'Performance audit', 'Review campaign results', ChartNoAxesCombined],
]

function QuickTools() {
  return (
    <nav className="wrap quick-tools" aria-label="Featured ad tools">
      {workflow.map(([tool, label, hint, Icon]) => (
        <a href={'/tools/' + tool + '/'} key={tool}>
          <span className="quick-icon"><Icon size={23} /></span>
          <span>{label}<small>{hint}</small></span>
          <ArrowUpRight size={16} />
        </a>
      ))}
    </nav>
  )
}

const directories = {
  '/': {
    heading: 'Global Ad',
    accent: 'Directory',
    summary: 'ad platforms and affiliate networks',
    title: 'All channels',
    shortcuts: ['E-commerce', 'Mobile apps', 'B2B', 'Native ads'],
  },
  '/affiliates/': {
    heading: 'Affiliate',
    accent: 'Networks',
    summary: 'affiliate networks and brand programs',
    title: 'Affiliate directory',
    shortcuts: ['Travel', 'Hosting', 'Software', 'Retail'],
    include: isAffiliate,
  },
  '/publishers/': {
    heading: 'Publisher',
    accent: 'Networks',
    summary: 'ad monetization partners',
    title: 'Publisher directory',
    shortcuts: ['Web', 'Mobile', 'Video', 'CPM'],
    include: isPublisher,
  },
  '/saved/': { title: 'Saved channels' },
}
const PAGE_SIZE = 12
const empty = { q: '', market: '', category: '', price: '', page: 1, view: 'grid' }
function Card({ item, market, saved, toggle }) {
  const codes = market ? [market, ...item.codes.filter((code) => code !== market)] : item.codes
  return (
    <article className="card">
      <div className="identity">
        <Mark item={item} />
        <div>
          <h3>
            <a href={channelHref(item)}>{item.name}</a>
          </h3>
          <span className="category">{item.category}</span>
        </div>
      </div>
      <Save item={item} saved={saved} toggle={toggle} />
      <p>{item.description}</p>
      <div className="card-bottom">
        <span className="market-flags">
          {codes.slice(0, 3).map((code) => (
            <Flag code={code} key={code} />
          ))}
        </span>
        <span>{codes.length === 1 ? country(codes[0]) : codes.length + ' markets'}</span>
        <div className="tags">
          {item.prices.slice(0, 2).map((price) => (
            <span key={price} className="tag">
              {price}
            </span>
          ))}
        </div>
        <ArrowRight size={18} />
      </div>
    </article>
  )
}
function fromLocation() {
  const params = new URLSearchParams(window.location.search)
  const filters = { ...empty }
  for (const key of ['q', 'market', 'category', 'price']) filters[key] = params.get(key) || ''
  if (!marketsOf(catalog).includes(filters.market)) filters.market = ''
  filters.page = Math.max(1, parseInt(params.get('page')) || 1)
  filters.view = params.get('view') === 'list' ? 'list' : 'grid'
  return filters
}
function pageLinks(current, total) {
  return Array.from({ length: total }, (_, i) => i + 1).filter(
    (n) =>
      n === 1 ||
      n === total ||
      Math.abs(n - current) <= 1 ||
      (current <= 3 && n <= 4) ||
      (current >= total - 2 && n >= total - 3),
  )
}
export default function Directory({ path, saved, toggle }) {
  const { heading, accent, summary, title, shortcuts, include } = directories[path]
  const favorites = path === '/saved/'
  const DirectoryTitle = favorites ? 'h1' : 'h2'
  const items = favorites
    ? catalog.filter((i) => saved.includes(i.id))
    : include
      ? catalog.filter(include)
      : catalog
  const markets = marketsOf(items)
  const categories = categoriesOf(items)
  const [text, setText] = useState('')
  const [filters, setFilters] = useState(empty)
  const directory = useRef(null)
  const cards = useRef(null)
  const pageTurn = useRef(0)
  useEffect(() => {
    function load() {
      const next = fromLocation()
      setText(next.q)
      setFilters(next)
    }
    load()
    window.addEventListener('popstate', load)
    return () => window.removeEventListener('popstate', load)
  }, [])
  function change(patch, scroll = false) {
    const next = { ...filters, page: 1, ...patch }
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(next))
      if (value !== empty[key]) params.set(key, value)
    history.pushState(null, '', path + (params.size ? '?' + params : ''))
    setFilters(next)
    if ('q' in patch) setText(patch.q)
    if (scroll) directory.current.scrollIntoView({ block: 'start' })
  }
  const results = filterCatalog(items, filters)
  const pages = Math.ceil(results.length / PAGE_SIZE)
  const page = Math.min(filters.page, pages || 1)
  function turnTo(next) {
    if (next === page) return
    pageTurn.current = next > page ? 1 : -1
    change({ page: next }, true)
  }
  useEffect(() => {
    const direction = pageTurn.current
    pageTurn.current = 0
    if (!direction || !cards.current) return
    directory.current.focus({ preventScroll: true })
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const origin = direction === 1 ? 'left top' : 'right top'
    const turn = cards.current.animate?.(
      [
        {
          transformOrigin: origin,
          transform: `perspective(2400px) rotateY(${direction * 24}deg)`,
          opacity: 0.35,
        },
        { transformOrigin: origin, transform: 'perspective(2400px) rotateY(0deg)', opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.74,.26,1)' },
    )
    return () => turn?.cancel()
  }, [page])
  const links = pageLinks(page, pages)
  const active = filters.q || filters.category || filters.market || filters.price
  const clear = () => change({ ...empty, view: filters.view })
  return (
    <>
      {!favorites && (
        <section className="hero directory-hero">
          <div className="wrap">
            <div className="directory-eyebrow">
              {path === '/' ? 'Advertising intelligence' : 'Partner directory'}
            </div>
            <h1>
              {heading} <em>{accent}</em>
            </h1>
            <p>
              Explore <strong>{items.length}</strong> {summary} across{' '}
              <strong>{markets.length}</strong> markets.
            </p>
            {path === '/' ? <AdExhibit /> : <Globe />}
            <div className="directory-search">
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault()
                  change({ q: text.trim() }, true)
                }}
              >
                <Search className="search-icon" size={22} />
                <input
                  type="text"
                  aria-label="Search channels"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Platform or country"
                />
                {text && (
                  <button
                    type="button"
                    className="icon"
                    aria-label="Clear search"
                    onClick={() => change({ q: '' })}
                  >
                    <X size={18} />
                  </button>
                )}
                <button className="primary">Search <ArrowRight size={17} /></button>
              </form>
              <div className="popular">
                <span>Popular</span>
                {shortcuts.map((label) => (
                  <button key={label} onClick={() => change({ ...empty, q: label }, true)}>
                    {label}
                  </button>
                ))}
              </div>
              {path === '/affiliates/' && (
                <div className="affiliate-actions">
                  <a href="/tools/commissions/">
                    Compare earnings <ArrowRight size={14} />
                  </a>
                  <a href="/tools/rates/?category=Affiliates">
                    Commission rates <ArrowRight size={14} />
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
      {path === '/' && <QuickTools />}
      <main
        className="wrap directory"
        ref={directory}
        id="directory"
        tabIndex={-1}
        aria-label={pages ? `${title}, page ${page} of ${pages}` : title}
      >
        <div className="toolbar">
          <DirectoryTitle>
            {active ? 'Results' : title}{' '}
            <span className="count" aria-live="polite">
              {results.length}
            </span>
          </DirectoryTitle>
          {!!items.length && (
            <div className="controls">
              <Filter
                title="All countries"
                icon={Globe2}
                countries
                options={markets}
                value={filters.market}
                onChange={(market) => change({ market })}
              />
              {categories.length > 1 && (
                <Filter
                  title="All categories"
                  icon={Layers}
                  options={categories}
                  value={filters.category}
                  onChange={(category) => change({ category })}
                />
              )}
              <Filter
                title="Pricing model"
                icon={CircleDollarSign}
                options={pricesOf(items)}
                value={filters.price}
                onChange={(price) => change({ price })}
              />
              <div className="view-tabs">
                {[
                  ['grid', LayoutGrid],
                  ['list', List],
                ].map(([view, Icon]) => (
                  <button
                    key={view}
                    aria-label={view === 'grid' ? 'Grid view' : 'List view'}
                    aria-pressed={filters.view === view}
                    onClick={() => change({ page, view })}
                  >
                    <Icon size={18} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {active && (
          <div className="active-filters">
            {filters.q && (
              <button className="tag" onClick={() => change({ q: '' })}>
                “{filters.q}” <X size={14} />
              </button>
            )}
            <button onClick={clear}>Clear filters</button>
          </div>
        )}
        {results.length ? (
          <div className={'cards ' + filters.view} ref={cards}>
            {results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
              <Card
                item={item}
                key={item.id}
                market={filters.market}
                saved={saved.includes(item.id)}
                toggle={toggle}
              />
            ))}
          </div>
        ) : (
          <section className="empty">
            {favorites && !items.length ? (
              <>
                <Bookmark />
                <h2>No saved channels yet</h2>
                <p>Use the bookmark on any channel to save it in this browser.</p>
                <a href="/" className="primary">
                  Explore channels
                </a>
              </>
            ) : (
              <>
                <Search />
                <h2>No channels match these filters</h2>
                <p>Try another market, pricing model or keyword.</p>
                <button onClick={clear} className="outline">
                  View all channels
                </button>
              </>
            )}
          </section>
        )}
        {pages > 1 && (
          <nav className="pagination" aria-label="Channel pages">
            <button
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => turnTo(page - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            {links.map((n, i) => (
              <React.Fragment key={n}>
                {n - links[i - 1] > 1 && <span>…</span>}
                <button aria-current={page === n ? 'page' : undefined} onClick={() => turnTo(n)}>
                  {n}
                </button>
              </React.Fragment>
            ))}
            <button
              aria-label="Next page"
              disabled={page === pages}
              onClick={() => turnTo(page + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </nav>
        )}
      </main>
    </>
  )
}
