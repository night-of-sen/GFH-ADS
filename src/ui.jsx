import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Bookmark, Check, ChevronDown, Menu, Plus, Search, X } from 'lucide-react'
import logoIds from './logos.json'
import { country, countryOptions, normalize } from './catalog.js'

export const site = 'https://ads.globalfacthub.com'
export const channelHref = (item) => '/channels/' + item.id + '/'
export const nav = [
  ['/', 'Directory'],
  ['/daily-reports/', 'Daily Reports'],
  ['/tools/', 'Ad tools'],
  ['/affiliates/', 'Affiliates'],
  ['/publishers/', 'Publishers'],
  ['/reports/', 'Platform Reports'],
  ['/guides/', 'Guides'],
]

export function Brand() {
  return (
    <div className="brand">
      <a className="brand-main" href="https://globalfacthub.com/" aria-label="GlobalFactHub home">
        <picture>
          <source media="(prefers-reduced-motion: no-preference)" type="image/webp" srcSet="/lumiere/mark-motion.webp" />
          <img src="/mark.svg" alt="" width="34" height="34" />
        </picture>
        GlobalFactHub
      </a>
      <a className="word-ads" href="/" aria-label="GlobalFactHub Ads directory">Ads</a>
    </div>
  )
}
export function Header({ path, count, plan }) {
  const [open, setOpen] = useState(false)
  const bar = useRef(null)
  const menu = useRef(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event) => {
      if (!bar.current?.contains(event.target)) setOpen(false)
    }
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        menu.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <header className="header" ref={bar}>
      <div className="wrap header-inner">
        <Brand />
        <nav id="ads-menu" aria-label="Main" className={open ? 'open' : ''}>
          {nav.map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={
                path === href || (href === '/' ? path.startsWith('/channels/') : path.startsWith(href)) ? 'page' : undefined
              }
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="tools">
          <a
            href="/saved/"
            className={'save-link' + (path === '/saved/' ? ' active' : '')}
            aria-label={'Saved channels (' + count + ')'}
          >
            <Bookmark size={18} />
            <span>Saved</span>
            {count > 0 && <b>{count}</b>}
          </a>
          <button className="primary" onClick={() => { setOpen(false); plan() }} aria-label="Plan a campaign">
            <Plus size={18} />
            <span>Plan campaign</span>
          </button>
          <button
            ref={menu}
            aria-controls="ads-menu"
            className="mobile-menu icon"
            onClick={() => setOpen(!open)}
            aria-label="Navigation"
            aria-expanded={open}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  )
}
export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="footer-line">
          <Brand />
          <nav className="network-links" aria-label="GlobalFactHub products">
            <a href="https://seo.globalfacthub.com/">Auto-SEO</a>
            <a href="https://data.globalfacthub.com/">Open Data</a>
            <a href="https://radar.globalfacthub.com/">Radar</a>
            <a href="/">Ads</a>
            <a href="https://news.globalfacthub.com/">Press Release</a>
          </nav>
          <a
            className="external"
            href="https://globalfacthub.com/"
            target="_blank"
            rel="noreferrer"
          >
            GlobalFactHub.com <ArrowUpRight size={16} />
          </a>
        </div>
        <p>
          Markets are examples of audience reach. Account eligibility, prices and policies vary by
          location and product. Confirm current terms with each provider before committing funds.{' '}
          <a href="/guides/account-data/">Account data and deletion</a>
        </p>
      </div>
    </footer>
  )
}
export function Mark({ item }) {
  const initials = item.name
    .replace(/[^a-z0-9 ]/gi, '')
    .split(' ')
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
  return logoIds.includes(item.id) ? (
    <img className={'mark logo-' + item.id} src={'/art/' + item.id + '.svg'} alt="" />
  ) : (
    <span className={'mark monogram tone-' + (item.name.charCodeAt(0) % 6)} aria-hidden="true">
      {initials}
    </span>
  )
}
export function Flag({ code }) {
  return (
    <img className="flag" loading="lazy" decoding="async" src={'/art/' + code + '.svg'} title={country(code)} alt={country(code)} />
  )
}
export function Save({ item, saved, toggle, full = false }) {
  return (
    <button
      className={'bookmark ' + (full ? 'outline ' : '') + (saved ? 'saved' : '')}
      aria-label={(saved ? 'Unsave ' : 'Save ') + item.name}
      aria-pressed={saved}
      onClick={() => toggle(item.id)}
    >
      <Bookmark size={19} fill={saved ? 'currentColor' : 'none'} strokeWidth={1.7} />
      {full && (saved ? 'Saved' : 'Save')}
    </button>
  )
}
export function External({ href, children, className = 'external' }) {
  return (
    <a href={href} className={className} rel="noreferrer" target="_blank">
      {children}
      <ArrowUpRight size={16} />
    </a>
  )
}
export function Filter({ title, icon: Icon, value, options, onChange, countries = false }) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const root = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!root.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  function close() {
    setOpen(false)
    trigger.current.focus()
  }
  function select(option) {
    onChange(option)
    close()
  }
  const show = (value) => (value && countries ? country(value) : value || title)
  const compact = {
    'All countries': 'Country',
    'All categories': 'Category',
    'Pricing model': 'Pricing',
  }
  const results = countries
    ? countryOptions(options, term)
    : options.filter((option) => normalize(option).includes(normalize(term)))
  return (
    <div
      className="filter"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <button
        ref={trigger}
        onClick={() => {
          setTerm('')
          setOpen(!open)
        }}
        className={'filter-button' + (value ? ' chosen' : '')}
        aria-expanded={open}
        aria-label={show(value)}
      >
        <Icon size={17} />
        <span className="filter-name">{show(value)}</span>
        <span className="short-label">{value ? show(value) : compact[title]}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="dropdown">
          <label>
            <Search size={15} />
            <input
              autoFocus
              value={term}
              placeholder={'Find ' + title.toLowerCase().replace(/^all /, '')}
              aria-label={'Filter ' + title}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && results.length) select(results[0])
              }}
            />
          </label>
          <div className="options">
            {['', ...results].map((option) => (
              <button
                key={option}
                onClick={() => select(option)}
                className={option === value ? 'chosen' : ''}
              >
                {countries && option && <Flag code={option} />} {show(option)}{' '}
                {option === value && <Check size={16} />}
              </button>
            ))}
            {!results.length && <p>No matching options</p>}
          </div>
        </div>
      )}
    </div>
  )
}
