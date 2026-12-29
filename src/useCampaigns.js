import { useEffect, useState } from 'react'
import { byId, isPublisher } from './catalog'
import { createPlan } from './campaign'

const STORE = 'gfh-campaigns-v1'
function read() {
  const raw = JSON.parse(localStorage.getItem(STORE) || '[]')
  if (!Array.isArray(raw)) throw new Error('Unable to read saved campaigns.')
  return raw.filter(({ id, channel, fields }) => {
    const item = byId.get(channel)
    if (
      !item ||
      isPublisher(item) ||
      !item.codes.includes(fields?.country) ||
      !/^[a-z0-9-]+$/.test(id)
    )
      return false
    try {
      createPlan(item, fields)
      return true
    } catch {
      return false
    }
  })
}
export function useCampaigns() {
  const [list, setList] = useState([])
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    function load() {
      try {
        setList(read())
        setError('')
      } catch {
        setError('Local campaign storage is unavailable. You can still export your work.')
      }
      setReady(true)
    }
    load()
    window.addEventListener('storage', load)
    return () => window.removeEventListener('storage', load)
  }, [])
  function update(fn) {
    try {
      const next = fn(read())
      localStorage.setItem(STORE, JSON.stringify(next))
      setList(next)
      setError('')
      return true
    } catch {
      setError('Could not save changes on this device. Check local storage or export a copy.')
      return false
    }
  }
  function save(id, channel, fields) {
    const key = id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
    const ok = update((rows) => {
      const previous = rows.find((row) => row.id === id)
      const keep =
        previous?.channel === channel && JSON.stringify(previous?.fields) === JSON.stringify(fields)
      const row = {
        id: key,
        channel,
        fields,
        updated: new Date().toISOString(),
        checks: keep ? previous.checks : {},
      }
      return [row, ...rows.filter((r) => r.id !== key)]
    })
    return ok ? key : null
  }
  function check(id, name, done, updated) {
    return update((rows) => {
      const draft = rows.find((r) => r.id === id)
      if (!draft || draft.updated !== updated) throw new Error('The draft changed.')
      draft.checks = { ...draft.checks, [name]: done }
      return rows
    })
  }
  const remove = (id) => update((rows) => rows.filter((r) => r.id !== id))
  return { list, save, remove, check, ready, error }
}

export function useQuery() {
  const [search, setSearch] = useState('')
  useEffect(() => {
    const read = () =>
      setSearch(
        window.location.hash.startsWith('#/')
          ? window.location.hash.split('?')[1] || ''
          : window.location.search,
      )
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  return new URLSearchParams(search)
}
