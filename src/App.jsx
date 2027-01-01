import React, { useEffect, useState } from 'react'
import { catalog, byId, isPublisher } from './catalog'
import { Header, Footer, channelHref } from './ui'
import Directory from './Directory'
import { Profile, Collection, Article, collections } from './Reading'
import Planner from './Planner'
import Tools, { toolPages } from './Tools'
import { useCampaigns } from './useCampaigns'
import { DailyReports, LatestReport } from './DailyReports'
import { archive, dailyRoot, reportPath, topics } from './dailyData'

const homes = {
  '/': [
    'Global Ad Directory',
    'Find advertising channels and affiliate networks by country, category and pricing. Compare account rules and plan campaigns.',
  ],
  '/affiliates/': [
    'Affiliate Networks',
    'Compare affiliate networks and brand programs by market and payment model.',
  ],
  '/publishers/': [
    'Publisher Networks',
    'Explore website and app monetization partners, entry requirements and payout models.',
  ],
  '/saved/': ['Saved channels', 'Your saved advertising platforms and affiliate networks.'],
}
export const paths = [
  ...Object.keys(homes),
  dailyRoot, ...archive.map(reportPath), ...topics.map(t=>t.path),
  ...Object.keys(toolPages),
  ...catalog.map(channelHref),
  ...Object.keys(collections).flatMap((section) => [
    '/' + section + '/',
    ...collections[section].entries.map((item) => '/' + section + '/' + item.id + '/'),
  ]),
]
const validPaths = new Set(paths)
export function pageInfo(path) {
  if (!validPaths.has(path))
    return { title: 'Page not found', description: 'Return to the directory.', missing: true }
  const [section, id] = path.split('/').filter(Boolean)
  const collection = collections[section]
  if (section === 'daily-reports') {
    const topic = topics.find(t=>t.path===path)
    if (topic) return {daily:true,topic,title:topic.title,description:topic.description}
    const issue = archive.find(row => reportPath(row) === path)
    return {
      daily: true, issue,
      title: issue?.title ?? 'Daily Advertising Data Reports',
      description: issue?.intro ?? 'Explore daily cross-border advertising reports with sourced campaign results, market data and practical tests for advertisers.',
    }
  }
  if (toolPages[path]) return { ...toolPages[path], tool: true }
  if (homes[path]) return { title: homes[path][0], description: homes[path][1] }
  if (section === 'channels' && byId.has(id)) {
    const item = byId.get(id)
    return {
      item,
      title: item.name + ' – markets, pricing and account setup',
      description: item.description,
    }
  }
  if (collection) {
    if (!id)
      return {
        section,
        title: collection.heading + ' ' + collection.name,
        description: collection.subtitle,
      }
    const entry = collection.entries.find((entry) => entry.id === id)
    if (entry) return { section, entry, title: entry.title, description: entry.summary }
  }
  return { title: 'Page not found', description: 'Return to the directory.', missing: true }
}

const storageKey = 'gfh-bookmarks'
export default function App({ path, Page }) {
  const [saved, setSaved] = useState([])
  const [planning, setPlanning] = useState(null)
  const campaigns = useCampaigns()
  function plan(channel = catalog[0], defaults = {}, id = null) {
    setPlanning({ channel, defaults, id })
  }
  const [unavailable, setUnavailable] = useState(false)
  const { item, section, entry, tool, missing, daily, issue, topic } = pageInfo(path)
  useEffect(() => {
    function read() {
      try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || '[]')
        if (Array.isArray(stored)) setSaved(stored.filter((id) => byId.has(id)))
      } catch {
        setUnavailable(true)
      }
    }
    read()
    window.addEventListener('storage', read)
    return () => window.removeEventListener('storage', read)
  }, [])
  function toggle(id) {
    const next = saved.includes(id) ? saved.filter((code) => code !== id) : [...saved, id]
    setSaved(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      setUnavailable(true)
    }
  }
  return (
    <>
      <Header
        path={path}
        count={saved.length}
        plan={() =>
          plan(
            item && !isPublisher(item)
              ? item
              : path === '/affiliates/'
                ? byId.get('awin')
                : catalog[0],
          )
        }
      />
      {unavailable && (
        <p className="wrap" role="status">
          Browser storage is unavailable. Bookmarks will only last until you leave this page.
        </p>
      )}
      {missing && (
        <main className="wrap empty">
          <h1>Page not found</h1>
          <a href="/">Explore channels</a>
        </main>
      )}
      {path === '/' && <LatestReport />}
      {daily && <DailyReports issue={issue} topic={topic} />}
      {homes[path] && <Directory path={path} saved={saved} toggle={toggle} />}
      {section && !entry && <Collection section={section} />}
      {entry && <Article entry={entry} section={section} />}
      {item && <Profile item={item} saved={saved} toggle={toggle} plan={plan} />}
      {tool && <Tools {...{ Page, path, saved, toggle, plan, campaigns }} />}
      {planning && (
        <Planner
          initial={planning.channel}
          defaults={planning.defaults}
          draftId={planning.id}
          save={campaigns.save}
          close={() => setPlanning(null)}
        />
      )}
      <Footer />
    </>
  )
}
