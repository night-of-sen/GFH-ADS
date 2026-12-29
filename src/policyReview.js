import { byId, country, isAffiliate, isPublisher } from './catalog.js'
import { createPlan } from './campaign.js'
import { validateUrl } from './links.js'
import { ages, copyRules, euMarkets, formats, guidance, sectors, targeting } from './policyRules.js'

export const levels = ['High', 'Review', 'Check']
export const blankPolicy = {
  channel: 'google',
  market: 'US',
  sector: 'general',
  product: '',
  age: 'unknown',
  audience: 'broad',
  format: 'text',
  copy: '',
  destination: '',
  paid: false,
}

export function policyInputs(id, draft) {
  const item = byId.get(draft?.channel || id)
  if (!item || isPublisher(item)) return { ...blankPolicy }
  return {
    ...blankPolicy,
    channel: item.id,
    market: draft?.fields.country || (item.codes.includes('US') ? 'US' : item.codes[0]),
    copy: draft?.fields.notes || '',
    destination: draft ? createPlan(item, draft.fields)['Landing page'] : '',
  }
}

export function policySource(item) {
  if (item.id === 'youtube') return guidance.google
  return (
    guidance[item.id] || [
      item.name + (item.policy ? ' guidance' : ' official site'),
      item.policy || item.url,
    ]
  )
}

function reviewDestination(raw, add, google) {
  const source = google ? guidance.destination : undefined
  const warn = (id, severity, title, why, action) =>
    add(id, severity, 'URL check', title, why, action, '', source)
  if (!raw.trim()) {
    warn(
      'missing-url',
      'Check',
      'No destination provided',
      'The destination was left blank.',
      'Add the final URL or inspect the in-app experience and any lead form manually.',
    )
    return
  }
  let url
  try {
    url = validateUrl(raw)
  } catch {
    warn(
      'invalid-url',
      'High',
      'Invalid or credentialed destination',
      'This is not a complete HTTP or HTTPS address without login details.',
      'Use an approved public URL. Remove credentials and test the destination in a signed-out browser.',
    )
    return
  }
  if (url.protocol === 'http:')
    warn(
      'insecure',
      'Review',
      'Unencrypted destination',
      'The supplied address starts with HTTP.',
      'Use HTTPS throughout the redirect chain and check that forms submit securely.',
    )
  if (
    /^(?:localhost|0\.0\.0\.0|\[::1\]|(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[\d.]+)$/i.test(
      url.hostname,
    ) ||
    /\.(?:localhost|local|invalid|test)$/i.test(url.hostname)
  )
    warn(
      'private-host',
      'High',
      'Potentially unreachable page',
      'The address looks like a local, private or test destination.',
      'Replace it with a publicly reachable campaign page and verify it from your target market.',
    )
  if (/^(?:www\.)?(?:bit\.ly|t\.co|tinyurl\.com|goo\.gl|shorturl\.at|ow\.ly)$/i.test(url.hostname))
    warn(
      'shortener',
      'Review',
      'Shortened link',
      'A shortened address can conceal the actual destination.',
      'Confirm the allowed tracking setup and verify the final domain. Keep approved partner links intact.',
    )
  const params = [...url.searchParams, ...new URLSearchParams(url.hash.slice(1).split('?').pop())]
  if (
    params.some(
      ([key, value]) =>
        /^(?:e[-_]?mail|phone|mobile|first_?name|last_?name|user_?id|ssn|pass(?:word)?|(?:access_|auth_|id_)?token|api[-_]?key|secret|signature)$/i.test(
          key,
        ) ||
        (value.includes('@') && value.includes('.')),
    )
  )
    warn(
      'sensitive-url',
      'High',
      'Possible personal data or secret in URL',
      'Query or fragment fields resemble personal identifiers or credentials.',
      'Remove private values before sharing. Revoke any exposed credential and use a provider-approved attribution method.',
    )
  if (
    params.some(
      ([key, value]) =>
        /^(?:url|redirect(?:_uri)?|next|return_url|destination|target)$/i.test(key) &&
        /^(?:https?:)?\/\//i.test(value),
    )
  )
    warn(
      'redirect',
      'Review',
      'Embedded redirect',
      'The link points to another URL in a parameter.',
      'Check every redirect for destination consistency, consent and provider authorization.',
    )
}

function manualChecks(f, partner) {
  const checks = [
    [
      'rights',
      'Evidence',
      'Keep dated evidence for prices, results, comparisons and endorsements. Verify permission for all names and trademarks.',
    ],
    [
      'market',
      'Eligibility',
      'Verify business identity, local licenses, age restrictions and channel approval for this offer in ' +
        country(f.market) +
        '.',
    ],
    [
      'page',
      'Destination',
      'Test on mobile and desktop from the target market. Check redirects, the final domain, navigation and the actual purchase or signup flow.',
    ],
    [
      'terms',
      'Destination',
      'Compare the offer with the live page or in-app form. Verify stock, fees, renewal, refund and cancellation terms.',
    ],
    [
      'privacy',
      'Privacy',
      'Review consent, tracking, contact permission and privacy notices before collecting or sharing data.',
    ],
  ]
  if (f.format !== 'text') {
    checks.push([
      'media',
      'Creative',
      'Check ownership, likeness releases and synthetic media disclosures. Review every frame or slide for misleading edits and simulated controls.',
    ])
  }
  if (f.format === 'video') {
    checks.push([
      'audio',
      'Creative',
      'Verify commercial rights for the soundtrack, voice and clips. Check spoken claims, captions and how long disclosures remain legible.',
    ])
    if (f.channel === 'tiktok')
      checks.push([
        'spark',
        'Creative',
        'For Spark Ads, verify creator authorization covers the exact post and the entire campaign period.',
      ])
  }
  if (partner)
    checks.push([
      'disclosure',
      'Partnership',
      'Preview the disclosure before any truncation, close to the endorsement and link. Verify paid traffic and trademark terms with the program.',
    ])
  return checks.map(([id, scope, action]) => ({ id, scope, action }))
}

export function reviewPolicy(fields) {
  const f = { ...blankPolicy, ...fields }
  const item = byId.get(f.channel)
  if (
    !item ||
    isPublisher(item) ||
    !/^[A-Z]{2}$/.test(f.market) ||
    !Object.hasOwn(sectors, f.sector) ||
    !Object.hasOwn(ages, f.age) ||
    !Object.hasOwn(targeting, f.audience) ||
    !Object.hasOwn(formats, f.format)
  )
    throw new Error('Select a channel, market, sector, format and audience.')
  const source = policySource(item)
  const google = ['google', 'youtube'].includes(item.id)
  const young = ['child', 'teen'].includes(f.age)
  const copy = f.copy.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
  const possiblePartner =
    /\b(?:affiliate (?:link|code)|my referral (?:link|code)|paid partnership)\b|(?:^|\s)#(?:affiliate|sponsored)\b/i.test(
      copy,
    )
  const partner = isAffiliate(item) || f.paid || possiblePartner
  const findings = []
  const add = (id, severity, scope, title, why, action, excerpt = '', link = source) =>
    findings.push({ id, severity, scope, title, why, action, excerpt, link })

  if (!item.codes.includes(f.market))
    add(
      'coverage',
      'Review',
      'Catalog',
      'Market outside profile examples',
      'This profile does not list the selected market. Coverage is illustrative.',
      'Confirm audience reach, advertiser eligibility and local support with the provider.',
    )
  if (!copy)
    add(
      'missing-copy',
      'Review',
      'Copy check',
      'No public wording supplied',
      'There is no text to screen.',
      'Include the headline, body, call to action, disclaimers and any spoken or on-screen words.',
    )
  if (/[^\p{Script=Latin}\p{P}\p{N}\p{Z}\p{S}]/u.test(copy))
    add(
      'language',
      'Check',
      'Copy check',
      'Additional language review',
      'The text includes characters outside the main English checks.',
      'Have a fluent reviewer assess the original wording and local meaning in context.',
    )
  for (const rule of copyRules) {
    const match = rule.pattern.exec(copy)
    if (match)
      add(
        rule.id,
        rule.high ? 'High' : 'Review',
        'Copy signal',
        rule.title,
        rule.why,
        rule.action,
        match[0],
        rule.id === 'cure' && f.market === 'US'
          ? guidance.health
          : google
            ? guidance.claims
            : source,
      )
  }
  const personal =
    /\b(?:(?:are you|you are|you're) (?:in debt|bankrupt|pregnant|diabetic|overweight|depressed|unemployed|disabled|gay|muslim)|(?:do you have|you have|your|suffering from|struggling with) (?:diabetes|depression|anxiety|debt|cancer|obesity|bad credit|mental illness|arthritis|disability))\b/i.exec(
      copy,
    )
  if (personal)
    add(
      'attributes',
      item.id === 'meta' ? 'High' : 'Review',
      item.id === 'meta' ? 'Meta' : 'Copy signal',
      'Sensitive personal attribute',
      'The ad appears to identify a viewer’s health, finances, identity or other personal circumstances.',
      'Describe the service neutrally. Avoid assertions about an individual and review the audience criteria.',
      personal[0],
      google ? guidance.personalization : source,
    )
  const punctuation = /[!?]{3,}|\b(?:BUY NOW|CLICK HERE|LIMITED OFFER|FREE TODAY)\b/.exec(copy)
  if (google && punctuation)
    add(
      'editorial',
      'Review',
      'Google Ads',
      'Editorial emphasis',
      'Repeated punctuation or all-capital calls to action may breach editorial standards.',
      'Use ordinary sentence case and punctuation. Check brand-name exceptions separately.',
      punctuation[0],
      guidance.editorial,
    )
  reviewDestination(f.destination, add, google)

  // A word in the copy is only a possible sector. Do not infer a sale or
  // promote a keyword match to a legal finding.
  const offer = (f.product + ' ' + copy).normalize('NFKC').replace(/\s+/g, ' ')
  const relevant = new Set([f.sector])
  for (const [key, rule] of Object.entries(sectors)) {
    const match = rule.term?.exec(offer)
    const declared = key === f.sector
    if (!rule.action || (!declared && !match)) continue
    relevant.add(key)
    add(
      'sector-' + key,
      declared && ['tobacco', 'weapons'].includes(key) ? 'High' : 'Review',
      declared ? 'Declared sector' : 'Possible sector',
      rule.label,
      declared
        ? 'The selected offer may be restricted by market or provider.'
        : 'This phrase may refer to a restricted offer. Check its context before classifying the product.',
      rule.action,
      match?.[0],
      google && rule.google ? ['Google Ads · ' + rule.label, rule.google] : source,
    )
  }
  if (
    item.id === 'meta' &&
    ['credit', 'finance', 'housing', 'jobs', 'politics'].some((k) => relevant.has(k))
  )
    add(
      'special',
      'Review',
      'Meta',
      'Special ad category assessment',
      'Some financial, housing, employment and political ads require a special declaration in applicable markets.',
      'Verify the applicable category in Ads Manager and review available audience controls before launch.',
      '',
      guidance.special,
    )
  if (
    google &&
    ['US', 'CA'].includes(f.market) &&
    ['credit', 'finance', 'housing', 'jobs'].some((k) => relevant.has(k))
  )
    add(
      'google-opportunity',
      'Review',
      'Google Ads · ' + country(f.market),
      'Access to opportunities',
      'In the US and Canada, Google limits targeting for covered housing, employment and consumer finance ads.',
      'Check whether the offer is covered. Review age, gender, parental and marital status, and ZIP code targeting against the current policy.',
      '',
      guidance.personalization,
    )
  if (item.id === 'tiktok' && relevant.has('politics'))
    add(
      'political',
      'High',
      'TikTok',
      'Paid political content',
      'TikTok prohibits paid political advertising. The declared offer or wording suggests a possible political campaign.',
      'Stop any paid political promotion. Check the scope of the policy for public information and authorized government communications.',
      '',
      guidance.politics,
    )
  if (item.id === 'tiktok' && /\bbefore\s*(?:and|&|\/)\s*after\b/i.test(copy))
    add(
      'before-after',
      'Review',
      'TikTok',
      'Results comparison',
      'Before-and-after imagery can suggest unrealistic results.',
      'Review the actual sequence and remove misleading transformations. Check product-specific creative restrictions.',
    )

  const restricted = ['alcohol', 'tobacco', 'gambling', 'dating', 'weapons'].some((k) =>
    relevant.has(k),
  )
  if (f.age === 'unknown' || young || restricted)
    add(
      'age',
      restricted && (young || f.age === 'unknown')
        ? 'High'
        : young || restricted
          ? 'Review'
          : 'Check',
      'Audience',
      'Verify audience age',
      ages[f.age] +
        '. ' +
        (restricted
          ? 'A potentially age-restricted product is present.'
          : 'Minors may require different placements and data practices.'),
      'Confirm the youngest eligible viewers in the account and on the destination. Verify product-specific age rules for the market.',
    )
  if (
    f.audience === 'sensitive' ||
    f.audience === 'custom' ||
    (young && f.audience === 'profiling')
  )
    add(
      'targeting',
      f.audience === 'sensitive' ? 'High' : 'Review',
      'Audience',
      'Personalized targeting',
      targeting[f.audience] + ' requires review of audience sources, permissions and exclusions.',
      'Do not target sensitive traits. Check data provenance, permission and retention. Use permitted contextual placements where appropriate.',
      '',
      google ? guidance.personalization : source,
    )
  if (euMarkets.has(f.market) && (f.audience === 'sensitive' || (young && f.audience !== 'broad')))
    add(
      'eu-profiling',
      'High',
      'EU market',
      'Profiling limits for online platforms',
      'The DSA restricts profiling-based ads using special categories of personal data and profiling-based ads to viewers known with reasonable certainty to be minors.',
      'Pause this audience setup. Verify platform scope and whether profiling is involved under Articles 26 and 28.',
      '',
      guidance.dsa,
    )
  if (f.market === 'US' && f.age === 'child')
    add(
      'coppa',
      'Review',
      'United States',
      'Children’s data',
      'A child-directed service or an operator with actual knowledge of collecting personal information from under-13s may have COPPA duties.',
      'Check audience classification, trackers and parental notice and consent requirements before collecting data.',
      '',
      guidance.coppa,
    )
  if (f.market === 'GB' && (partner || relevant.has('alcohol') || relevant.has('gambling')))
    add(
      'cap',
      'Review',
      'United Kingdom',
      'UK non-broadcast advertising',
      'The CAP Code covers recognizability and product-specific restrictions for ads within its scope.',
      'Check Section 2 for ad identification, Section 16 for gambling or Section 18 for alcohol as applicable.',
      '',
      guidance.cap,
    )
  if (partner) {
    const disclosure =
      /(?:^|\s)#ad\b|\b(?:sponsored(?: by)?|paid partnership|paid advertisement|paid promotion|(?:i|we) (?:may |will )?(?:earn|receive|get) (?:a )?(?:small )?commissions?)\b/i.exec(
        copy,
      )
    add(
      'disclosure',
      disclosure ? 'Check' : 'Review',
      f.market === 'US' ? 'US endorsement' : 'Partnership',
      disclosure ? 'Verify disclosure placement' : 'No clear disclosure detected',
      disclosure
        ? 'The wording suggests a disclosure. Visibility and adequacy need manual review.'
        : 'A declared or possible affiliate relationship has no recognized English disclosure in the copy.',
      'Explain the relationship clearly beside the recommendation, before the link. In video, make the disclosure visible and audible. Check local and partner requirements.',
      disclosure?.[0].trim(),
      f.market === 'US' ? guidance.ftc : f.market === 'GB' ? guidance.cap : source,
    )
  }
  findings.sort((a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity))
  return {
    findings,
    checks: manualChecks(f, partner),
    source,
    context: {
      Channel: item.name,
      Market: country(f.market),
      Sector: sectors[f.sector].label,
      Audience: targeting[f.audience],
      Age: ages[f.age],
      Format: formats[f.format],
      Partnership:
        isAffiliate(item) || f.paid ? 'Declared' : possiblePartner ? 'Possible' : 'Unspecified',
    },
  }
}

export function policyRows(report, checked = {}) {
  const row = (severity, scope, title, why, action, link, status) => ({
    ...report.context,
    Severity: severity,
    Scope: scope,
    Finding: title,
    Reason: why,
    Action: action,
    Status: status,
    Reference: link[0],
    URL: link[1],
    Limit: 'Local screening only. Verify current rules with the provider.',
  })
  return [
    ...report.findings.map((f) =>
      row(f.severity, f.scope, f.title, f.why, f.action, f.link, 'Open'),
    ),
    ...report.checks.map((c) =>
      row(
        'Manual',
        c.scope,
        'Manual check',
        '',
        c.action,
        report.source,
        checked[c.id] ? 'Self-reported complete' : 'Pending',
      ),
    ),
  ]
}
