import { normalize } from './catalog.js'

// A link identifies the offer, regardless of its current price or position.
export function rateKey(row) {
  const scope = [row.market, row.industry, row.metric, row.format, row.currency]
  return row.id + '-' + normalize(scope.join(' ')).replaceAll(' ', '-')
}
