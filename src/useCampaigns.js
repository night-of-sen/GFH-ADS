import { useEffect, useState } from 'react'
import { byId, isAffiliate, isPublisher } from './catalog.js'
import { createPlan } from './campaign.js'

const STORE = 'gfh-campaigns-v1'
function read() {
  const raw = JSON.parse(localStorage.getItem(STORE) || '[]')
  if (!Array.isArray(raw)) throw new Error('Unable to read saved campaigns.')
  return raw
}

// Filter only for display. Writing the filtered list back would delete unrelated
// drafts when a channel or market becomes unavailable.
export function visibleCampaigns(rows) {
  const valid = []
  for (const row of rows) {
    const { id, channel, fields } = row || {}
    const item = byId.get(channel)
    if (!item || isPublisher(item) || !item.codes.includes(fields?.country)) continue
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) continue
    if (typeof fields.goal !== 'string' || typeof fields.name !== 'string' || !fields.name.trim())
      continue
    try {
      const form = { ...fields, notes: fields.notes ?? '' }
      if (!isAffiliate(item)) form.currency ||= 'USD'
      createPlan(item, form)
      valid.push({ ...row, fields: form, checks: row.checks || {} })
    } catch {
      continue
    }
  }
  return valid
}

function sameValues(left, right) {
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every((key) => left[key] === right[key])
  )
}

function sameBrief(row, snapshot) {
  return (
    row && snapshot && row.channel === snapshot.channel && sameValues(row.fields, snapshot.fields)
  )
}

// Compare with the version opened in the editor, independently of checklist
// progress that may have changed in another tab.
export function replaceCampaign(rows, next, original) {
  const previous = visibleCampaigns(rows).find((row) => row.id === next.id)
  if (original ? !sameBrief(previous, original) : rows.some((row) => row?.id === next.id))
    return null
  const checks = sameBrief(previous, next) ? previous.checks : {}
  return [{ ...next, checks }, ...rows.filter((row) => row?.id !== next.id)]
}

export function removeCampaign(rows, id, original) {
  const previous = visibleCampaigns(rows).find((row) => row.id === id)
  if (
    !sameBrief(previous, original) ||
    original.id !== id ||
    previous.updated !== original.updated ||
    !sameValues(previous.checks, original.checks)
  )
    return null
  return rows.filter((row) => row?.id !== id)
}

export function useCampaigns() {
  const [list, setList] = useState([])
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    function load() {
      try {
        setList(visibleCampaigns(read()))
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
      const rows = read()
      const next = fn(rows)
      if (!next) {
        setList(visibleCampaigns(rows))
        setError('This brief changed or was deleted in another tab. Review the latest version.')
        return false
      }
      localStorage.setItem(STORE, JSON.stringify(next))
      setList(visibleCampaigns(next))
      setError('')
      return true
    } catch {
      setError('Could not save changes on this device. Check local storage or export a copy.')
      return null
    }
  }
  function save(id, channel, fields, original) {
    const key = id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
    const row = { id: key, channel, fields, updated: new Date().toISOString() }
    const ok = update((rows) => replaceCampaign(rows, row, original))
    return ok ? key : ok
  }
  function check(id, name, done, updated) {
    return update((rows) => {
      const draft = rows.find((r) => r?.id === id)
      if (!draft || draft.updated !== updated) return null
      draft.checks = { ...draft.checks, [name]: done }
      return rows
    })
  }
  const remove = (id, original = list.find((row) => row.id === id)) =>
    update((rows) => removeCampaign(rows, id, original))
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
