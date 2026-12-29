// Use the same list in the generated HTML and in browsers with different ICU releases.
export const currencies =
  'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG'.split(
    ' ',
  )

export function decimals(code) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions()
    .maximumFractionDigits
}

// Daily budgets must be payable in whole minor units. CPC is an average and can
// legitimately be more precise than the billing currency.
export function plannedSpend({ currency, budget, days }) {
  if (!currencies.includes(currency) || !Number.isInteger(+days) || +days < 1 || +days > 365)
    return null
  const scale = 10 ** decimals(currency)
  const units = Math.round(+budget * scale)
  if (units < 1 || +budget > 100000000 || units / scale !== +budget) return null
  return (units * +days) / scale
}

export function forecast(f) {
  const affiliate = f.mode === 'affiliate'
  const leads = f.mode === 'leads'
  const spend = plannedSpend(f)
  const valid = (v, low, high) =>
    String(v ?? '').trim() !== '' && Number.isFinite(Number(v)) && +v >= low && +v <= high
  if (
    !['sales', 'leads', 'affiliate'].includes(f.mode) ||
    spend == null ||
    !valid(f.cpc, 0.0001, 1000000) ||
    !valid(f.rate, 0, 100) ||
    !valid(f.value, Math.min(0.01, 10 ** -decimals(f.currency)), 1e9) ||
    (!affiliate && !valid(f.margin, 0.01, 100)) ||
    ((leads || affiliate) && !valid(f.success, 0, 100))
  )
    return null
  const clicks = spend / +f.cpc
  const actionValue = +f.value * (affiliate || leads ? +f.success / 100 : 1)
  const contribution = actionValue * (affiliate ? 1 : +f.margin / 100)
  const scenarios = [0.75, 1, 1.25].map((factor) => {
    const rate = Math.min(100, +f.rate * factor)
    const actions = (clicks * rate) / 100
    const revenue = actions * actionValue
    return {
      rate,
      clicks,
      actions,
      revenue,
      roas: revenue / spend,
      cpa: actions ? spend / actions : null,
      net: actions * contribution - spend,
    }
  })
  return {
    spend,
    clicks,
    breakEvenCPA: contribution,
    breakEvenCPC: (contribution * f.rate) / 100,
    breakEvenRate: contribution ? (100 * f.cpc) / contribution : null,
    breakEvenROAS: affiliate ? 1 : 100 / f.margin,
    scenarios,
  }
}

// A fixed-horizon, two-sided score test for independent binary outcomes.
export function compareRates(a, x, b, y) {
  if (
    ![a, x, b, y].every((v) => /^\d+$/.test(String(v)) && Number.isSafeInteger(+v) && +v <= 1e10) ||
    +a < 1 ||
    +b < 1 ||
    +x > +a ||
    +y > +b
  )
    return null
  const control = x / a,
    variant = y / b
  const pooled = (+x + +y) / (+a + +b)
  const enough =
    Math.min(a * pooled, a * (1 - pooled), b * pooled, b * (1 - pooled), +x, +y, a - x, b - y) >= 10
  const delta = variant - control
  const z = enough ? Math.abs(delta) / Math.sqrt(pooled * (1 - pooled) * (1 / a + 1 / b)) : null
  const se = Math.sqrt((control * (1 - control)) / a + (variant * (1 - variant)) / b)
  // Abramowitz & Stegun 26.2.17, normal upper tail.
  const t = 1 / (1 + 0.2316419 * z)
  const p =
    z === 0
      ? 1
      : enough
        ? Math.min(
            1,
            ((2 * Math.exp(-0.5 * z * z)) / Math.sqrt(2 * Math.PI)) *
              t *
              (0.31938153 +
                t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))),
          )
        : null
  return {
    control,
    variant,
    delta,
    lift: control ? delta / control : null,
    low: delta - 1.96 * se,
    high: delta + 1.96 * se,
    p,
  }
}
