import { country, isAffiliate } from './catalog.js'

export function createPlan(item, form) {
  const url = new URL(form.destination)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use a public HTTP or HTTPS address without login details.')
  }
  const affiliate = isAffiliate(item)
  const medium =
    {
      Search: 'paid_search',
      Social: 'paid_social',
      'Retail media': 'paid_shopping',
      Display: 'display',
      'Video & audio': 'paid_video',
      'Mobile apps': 'paid_app',
    }[item.category] || 'paid_media'
  if (!affiliate) {
    url.searchParams.set('utm_source', item.id)
    url.searchParams.set('utm_medium', medium)
    url.searchParams.set('utm_campaign', form.name.trim())
  }
  return {
    Channel: item.name,
    Campaign: form.name.trim(),
    Market: country(form.country),
    Objective: form.goal,
    ...(affiliate
      ? {}
      : {
          'Daily budget (USD)': Number(form.budget).toFixed(2),
          Days: Number(form.days),
          'Planned spend (USD)': (Number(form.budget) * Number(form.days)).toFixed(2),
        }),
    'Landing page': affiliate ? form.destination.trim() : url.href,
    'Creative notes': form.notes.trim(),
  }
}

export function exportCSV(plan) {
  function escape(value) {
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value
    return '"' + String(safe).replaceAll('"', '""') + '"'
  }
  return [Object.keys(plan), Object.values(plan)]
    .map((row) => row.map(escape).join(','))
    .join('\r\n')
}
