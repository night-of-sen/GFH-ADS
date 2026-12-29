export function validateUrl(raw) {
  const trimmed = raw.trim()
  if (!/^https?:\/\//i.test(trimmed) || /[\u0000-\u001f\\]/.test(trimmed))
    throw new Error('Enter a complete HTTP or HTTPS URL.')
  const url = new URL(trimmed)
  if (url.username || url.password) throw new Error('Remove login details from the URL.')
  return url
}

export function inspectLink(raw) {
  const url = validateUrl(raw)
  const warnings = []
  const keys = [...url.searchParams.keys()]
  if (url.protocol !== 'https:') warnings.push('Prefer a secure HTTPS landing page.')
  if (/(^|[?&])utm_/i.test(url.hash.slice(1)))
    warnings.push('Tracking tags in the fragment may be missed.')
  if (keys.some((k) => /^(gclid|fbclid|msclkid|ttclid|gbraid|wbraid)$/i.test(k)))
    warnings.push('Remove copied click IDs. They belong to individual visits.')
  if (
    keys.some((k) =>
      /^(e-?mail|phone|user_?id|token|password|api_key|access_token|signature)$/i.test(k),
    ) ||
    /\S+@\S+\.\S+/.test([...url.searchParams.values()].join(' '))
  )
    warnings.push('Check for personal data or secret tokens before sharing.')
  const tags = keys.filter((k) => k.toLowerCase().startsWith('utm_'))
  if (tags.some((k) => k !== k.toLowerCase())) warnings.push('Use lowercase parameter names.')
  if (new Set(tags.map((k) => k.toLowerCase())).size < tags.length)
    warnings.push('Duplicate tracking parameters can change attribution.')
  const missing = ['source', 'medium', 'campaign'].filter(
    (k) => !url.searchParams.get('utm_' + k)?.trim(),
  )
  if (missing.length) warnings.push('Missing UTM ' + missing.join(', ') + '.')
  if (url.href.length > 2048) warnings.push('Check the platform’s URL length limit.')
  return warnings
}
export function buildLinks(fields) {
  const urls = fields.destinations
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!urls.length || urls.length > 100) throw new Error('Enter 1 to 100 URLs, one per line.')
  const edit = fields.mode === 'build'
  if (edit && [fields.source, fields.medium, fields.campaign].some((v) => !v?.trim()))
    throw new Error('Enter a source, medium and campaign.')
  return urls.map((raw, index) => {
    try {
      const url = validateUrl(raw)
      const warnings = []
      if (edit) {
        for (const key of ['source', 'medium', 'campaign', 'content', 'term']) {
          const name = 'utm_' + key,
            value = fields[key]?.trim()
          if (!value) continue
          const existing = [...url.searchParams.keys()].filter((k) => k.toLowerCase() === name)
          if (existing.length && !fields.replace) {
            warnings.push('Kept existing ' + name + '.')
            continue
          }
          existing.forEach((k) => url.searchParams.delete(k))
          url.searchParams.set(name, value)
        }
      }
      const href = edit ? url.href : raw
      return { row: index + 1, href, warnings: [...warnings, ...inspectLink(href)] }
    } catch {
      return {
        row: index + 1,
        href: '',
        warnings: ['Invalid HTTP(S) address or embedded login details. Fix this line.'],
      }
    }
  })
}
