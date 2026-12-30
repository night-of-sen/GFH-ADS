import assert from 'node:assert/strict'

// Country reports publish different metrics. Require the local edition, sample
// and column names so a new period or a conversion column cannot silently slip in.
const clean = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')
  .replace(/&ndash;|&#8211;/g, '–').replace(/\s+/g, ' ').trim().normalize('NFC')
const one = (items, context) => {
  assert.equal(items.length, 1, 'Missing or ambiguous ' + context)
  return items[0]
}
function page(html, required) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const text = clean(body)
  for (const phrase of required) assert.ok(text.includes(phrase), 'Missing sample evidence: ' + phrase)
  let end = 0
  const tables = [...body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map((match) => {
    const context = clean(body.slice(end, match.index))
    end = match.index + match[0].length
    const data = [...match[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, r]) =>
      [...r.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(([, c]) => clean(c)))
    return { context, data }
  })
  function table(columns, count, caption) {
    const { data: [head, ...rows] } = one(tables.filter(({ data, context }) =>
      data[0]?.join('|') === columns && (caption ? context.endsWith(caption) : data.length === count + 1)), columns)
    assert.equal(rows.length, count, 'Unexpected row count for ' + columns)
    assert.ok(rows.every((r) => r.length === head.length))
    assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'Duplicate category')
    return rows
  }
  return { table, text }
}

const row = (market, industry, value, format, detail, metric = 'CPC') =>
  ({ market, industry, metric, value, ...(format && { format }), ...(detail && { detail }) })
const get = (rows, name) => one(rows.filter((r) => r[0] === name), name)
function translated(labels, key) {
  assert.ok(Object.hasOwn(labels, key), 'Unknown source label ' + key)
  return labels[key]
}
function decimal(raw, currency) {
  const pattern = {
    USD: /^\$(\d+\.\d{2})$/, PLN: /^(\d+,\d{2}) zł$/, EUR: /^(\d+,\d{2}) €$/, BRL: /^R\$ (\d+,\d{2})$/,
    CLP: /^\$(\d{1,3}(?:\.\d{3})+)$/,
  }[currency]
  const match = pattern.exec(raw)
  assert.ok(match, 'Invalid ' + currency + ' price')
  const value = Number(currency === 'CLP' ? match[1].replaceAll('.', '') : match[1].replace(',', '.'))
  assert.ok(value > 0 && Number.isFinite(value))
  return value
}
const eur = (v) => decimal(v, 'EUR')
const pln = (v) => decimal(v, 'PLN')
const brl = (v) => decimal(v, 'BRL')
const all = 'All industries'
const attribution = (name, url) => ({ credit: name, creditUrl: url, license: 'https://creativecommons.org/licenses/by/4.0/' })

function feed(file, url, publisher, currency, period, required, extract) {
  return {
    file: 'google-' + file, url,
    async load(read) {
      const data = page(await read(), required)
      return extract(data, url).map(([id, format, stat, notes, rows, extra]) => ({
        id: 'google-' + file + '-' + id, name: publisher + ' · ' + format, category: 'Paid ads',
        channel: 'Google Ads', platform: 'google', publisher, currency, period, stat, format,
        url, table: url, notes, rows, ...extra,
      }))
    },
  }
}

const countries = {
  'United States': 'US', 'United Kingdom': 'GB', Ireland: 'IE', Canada: 'CA', Australia: 'AU',
  Germany: 'DE', France: 'FR', Slovakia: 'SK', India: 'IN', Brazil: 'BR', Poland: 'PL',
  Netherlands: 'NL', Sweden: 'SE', Norway: 'NO',
}
function middle(raw, range) {
  const value = decimal(raw, 'USD')
  const edges = range.split(' to ').map((v) => decimal(v, 'USD'))
  assert.ok(edges.length === 2 && edges[0] <= value && value <= edges[1], 'Inconsistent quartiles')
  return value
}
const adkit = feed('adkit', 'https://adkit.so/resources/how-much-do-google-ads-cost',
  'AdKit', 'USD', 'September 2026',
  ['1,000+ ad accounts running Google Search campaigns in September 2026', 'Each account counts once',
    'fewer than 10 advertisers', 'Where your audience lives', 'United States (6 industries)'],
  ({ table }) => {
    const prices = table('Country|Median cost per click|Typical range', 10, 'every country, with ranges')
    const rows = prices.map(([country, cpc, range]) =>
      row(translated(countries, country), all, middle(cpc, range), null, 'Middle half: ' + range + '.'))
    // The worldwide table repeats this header. Bind the US caption to its immediate table.
    const industries = table('Industry|Median cost per click|Typical range', 6, 'United States (6 industries)')
    for (const [industry, cpc, range] of industries) {
      assert.match(industry, /^[A-Za-z ]{3,54}$/)
      rows.push(row('US', industry, middle(cpc, range), null, 'Middle half: ' + range + '.'))
    }
    return [['search', 'Search', 'Median advertiser account',
      'AdKit reports over 1,000 Google Search advertisers, including about 390 in the US. Every account receives equal weight. Each published cell includes at least ten advertisers.', rows]]
  })

const scaley = feed('scaley', 'https://scaleyai.com/google-ads-benchmarks',
  'Scaley AI / ZenoX Media', 'USD', '26 Oct – 24 Nov 2026',
  ['CPC by market and campaign type, 26 October to 24 November 2026', '100+ clicks for CPC',
    'A store that sells in more than one country has no country row', '1.0963), fixed on 24 November 2026'],
  ({ table }) => {
    const data = table('Group|Median CPC|Middle half (25th to 75th percentile)|Accounts', 14)
    const rows = data.map(([label, cpc, range, n]) => {
      const [, country, format] = label.match(/^(.+), (Shopping|PMax)$/) ?? []
      assert.ok(/^\d+$/.test(n) && Number(n) >= 10)
      return row(translated(countries, country), 'Ecommerce', middle(cpc, range),
        format === 'PMax' ? 'Performance Max · Product listings' : 'Other Shopping product ads',
        n + ' accounts. Middle half: ' + range + '.')
    })
    return [['products', 'Product listings', 'Median account',
      'Single-market stores managed by ZenoX Media. Each account had 100+ clicks. Shopping can include Demand Gen product ads. Reporting uses the fixed ECB rate on 24 November 2026.', rows]]
  })

const brazil = feed('br', 'https://www.marktech.tech/blog/benchmark-google-ads-brasil/',
  'Marktech', 'BRL', 'July 2026',
  ['Google Ads no Brasil', '65 contas da carteira Marktech em julho de 2026', '1.000 impressões', 'CC BY 4.0'],
  ({ table }, url) => {
    const summary = table('Métrica|P25|Mediana|P75|Ponderado', 3)
    const devices = table('Mediana por dispositivo|Computador|Celular', 3)
    const rows = []
    for (const metric of ['CPC', 'CPM']) {
      const [, low, median, high] = get(summary, metric)
      assert.ok(brl(low) <= brl(median) && brl(median) <= brl(high))
      const [, desktop, mobile] = get(devices, metric)
      for (const [format, raw] of [['Search', median], ['Search · Desktop', desktop], ['Search · Mobile', mobile]]) {
        rows.push(row('BR', all, brl(raw), format, null, metric))
      }
    }
    return [['search', 'Search', 'Median account',
      '65 Brazilian client accounts, each with at least 1,000 impressions. Keyword search excludes search partners, Display and Performance Max. CPM measures spend per thousand impressions on click-billed campaigns.',
      rows, attribution('Marktech, Google Ads Brazil benchmark. Selected columns translated.', url)]]
  })

const poland = feed('pl', 'https://1stplace.pl/raporty/benchmark-google-ads/',
  '1stplace.pl', 'PLN', 'Dec 2025 – Nov 2026',
  ['105 kont · grudzień 2025 do listopada 2026', 'polskim rynku', 'CC BY 4.0',
    'co najmniej 200 kliknięciami i 1000 zł kosztu', 'Grupy z mniej niż 5 kontami pomijamy'],
  ({ table, text }, url) => {
    const labels = {
      'E-commerce': 'Ecommerce', 'Medycyna i zdrowie': 'Medicine and health',
      'Usługi prawne i finansowe': 'Legal and financial services',
      'Dom, budownictwo i instalacje': 'Home, construction and installation',
      'Turystyka, gastronomia i eventy': 'Tourism, dining and events', 'Przemysł i B2B': 'Industry and B2B',
    }
    const data = table('Grupa branż|Konta|CPC|CTR|Współczynnik konwersji|Koszt konwersji', 6)
    const rows = data.map(([label, n, raw]) => {
      const [, value, min, max] = raw.match(/^(\d+,\d+ zł) (\d+,\d+ zł) do (\d+,\d+ zł)$/) ?? []
      assert.ok(/^\d+$/.test(n) && Number(n) >= 5 && Number(n) <= 105 &&
        pln(min) <= pln(value) && pln(value) <= pln(max))
      return row('PL', translated(labels, label), pln(value), null, n + ' accounts.')
    })
    rows.push(row('PL', all, pln(text.match(/Mediana CPC (\d+,\d+ zł) Mediana CTR/)?.[1])))
    return [['sector', 'All campaign types', 'Median account',
      '105 managed accounts in the Polish market. Each had at least 200 clicks and PLN 1,000 in spend. Published sectors require at least five accounts. The overall median includes accounts outside these sectors.',
      rows, attribution('1stplace.pl. Selected Google Ads CPC figures translated from Polish.', url)]]
  })

const premium = feed('pl2', 'https://premiumads.pl/premiumblog/benchmark-koszt-konwersji-google-ads-polska/',
  'PremiumAds', 'PLN', '18 Jul 2025 – 17 Jul 2026',
  ['Google Ads w Polsce', 'minimum 100 kliknięciami', '4 976 kampanii'],
  ({ table }) => {
    const formats = {
      'Generowanie popytu (Demand Gen)': 'Demand Gen', Wyszukiwarka: 'Search',
      'Performance Max': 'Performance Max', 'Sieć reklamowa': 'Display', Zakupy: 'Shopping', Wideo: 'Video',
    }
    const base = table('Metryka|Wartość (18.07.2025-17.07.2026)', 8)
    assert.equal(get(base, 'Konta klientów w MCC')[1], '114')
    const average = table('Typ kampanii|CTR|Śr. CPC|Koszt konwersji|Współczynnik konwersji', 6)
    const rows = average.map(([label, , value]) => row('PL', all, pln(value), translated(formats, label)))
    rows.push(row('PL', all, pln(get(base, 'Średni CPC')[1]), 'All campaigns'))
    const medians = table('Typ kampanii|Liczba kampanii|Mediana CTR|Mediana CPC|Mediana kosztu konwersji', 3)
    const campaigns = medians.map(([label, count, , value]) => {
      assert.match(count, /^[1-9]\d+$/)
      return row('PL', all, pln(value), translated(formats, label), count + ' campaigns.')
    })
    return [
      ['weighted', 'Campaign type', 'Click-weighted average',
        '114 Polish client accounts and 4,976 campaigns. Video CPC reflects spend per recorded click even where billing is based on views.', rows],
      ['median', 'Campaign type', 'Median campaign',
        'From 114 Polish client accounts. The campaign medians include only campaigns with at least 100 clicks in the year.', campaigns],
    ]
  })

const ozog = feed('pl3', 'https://www.piotrozog.pl/blog/ile-kosztuje-reklama-w-google/',
  'Piotr Ożóg', 'PLN', 'Apr – Sep 2026', ['kwiecień–wrzesień 2026', 'Dane dotyczą rynku polskiego'],
  ({ table }) => {
    const labels = {
      'gabinet zdrowotny (usługa lokalna)': 'Local healthcare practice',
      'usługi B2B, technologia': 'B2B technology services',
      'szkoła sportowa (sport i rekreacja)': 'Sports school',
      'pralnie przemysłowe (B2B)': 'Industrial laundry', 'rolety i osłony okienne (sklep)': 'Window coverings',
      'bramy garażowe (dom i budownictwo)': 'Garage doors', 'produkty przemysłowe (B2B)': 'Industrial products',
      'części maszyn (B2B)': 'Machinery parts', 'awaryjne otwieranie drzwi (usługa lokalna)': 'Emergency locksmith',
      'pomoc drogowa i holowanie (usługa lokalna)': 'Roadside assistance and towing',
    }
    const rows = table('Branża|Średni koszt kliknięcia', 10)
      .map(([label, value]) => row('PL', translated(labels, label), pln(value)))
    return [['search', 'Search', 'Client campaign average',
      'Examples from one practitioner’s managed search accounts in Poland. Client counts per industry are undisclosed. Individual accounts can drive these results.', rows]]
  })

const slovakia = feed('sk', 'https://prezart.sk/google-ads-benchmark-slovensko-2026/',
  'Prezart', 'EUR', '4 Nov – 3 Dec 2026',
  ['od 4. novembra do 3. decembra 2026', '8 účtov zameraných na slovenský trh', '25 593 klikov'],
  ({ table }) => {
    const [, overall, stores, services] = get(table('Metrika|Všetky účty|E-shopy|Služby a leadgen', 5),
      'Priemerná cena za klik (CPC)')
    const rows = [row('SK', all, eur(overall)), row('SK', 'Ecommerce', eur(stores)),
      row('SK', 'Services and lead generation', eur(services))]
    const labels = { Mobil: 'Mobile', Desktop: 'Desktop', Tablet: 'Tablet' }
    for (const [device, , price] of table('Zariadenie|Podiel klikov|CPC|Konverzný pomer', 3))
      rows.push(row('SK', all, eur(price), translated(labels, device)))
    return [['campaigns', 'Mixed campaigns', 'Weighted average',
      'Eight accounts targeting Slovakia, four stores and four service businesses. The 11 campaigns recorded 25,593 clicks. Brand campaigns were excluded. The study window includes Black Friday.', rows]]
  })

const kocur = feed('sk2', 'https://peterkocur.sk/kolko-stoji-reklama-na-google/',
  'Peter Kocúr', 'EUR', 'Nov 2025 – Oct 2026', ['slovenských kampaní', 'november 2025 až október 2026'],
  ({ table }) => {
    const labels = {
      'Predaj kníh (2 e-shopy)': 'Books (two stores)', 'Kozmetická značka': 'Cosmetics brand',
      'Kozmetický a vlasový salón': 'Beauty and hair salon', 'SaaS služba': 'Software as a service',
      'Módna značka': 'Fashion brand', 'Značka stavebných materiálov': 'Construction materials',
    }
    const formats = { 'Performance Max': 'Performance Max', 'Vyhľadávanie': 'Search',
      'Vyhľadávanie a Performance Max': 'Search and Performance Max',
      'Performance Max a Vyhľadávanie': 'Performance Max and Search' }
    const rows = table('Typ firmy|Typ kampaní|Priemerná cena za klik', 6)
      .map(([label, format, value]) => row('SK', translated(labels, label), eur(value), translated(formats, format)))
    return [['examples', 'Managed campaigns', 'Client campaign average',
      'Six examples of Slovak campaigns from one practitioner. Each industry can represent a single business. The book category spans two stores.', rows]]
  })

const spain = feed('es', 'https://semmanager.es/cpc-coste-por-lead-google-ads-por-sector/',
  'SEM Manager', 'EUR', 'Jan – Oct 2026',
  ['72 cuentas con campañas de captación en España', 'Enero a octubre de 2026',
    'clics de usuarios en España', 'al menos 5 cuentas', 'Usamos la mediana'],
  ({ table }) => {
    const labels = {
      'B2B e industria': 'B2B and industry', 'Servicios locales (reformas, instaladores, limpieza)': 'Local services',
      'Salud y clínicas': 'Health and clinics', 'Despachos (abogados y asesorías)': 'Legal and advisory services',
      Formación: 'Education and training', 'Total de las cuentas': all,
    }
    const sectors = table('Sector|CPC mediano|Tasa de conversión|Coste por lead', 6)
    const types = table('Tipo de campaña|CPC mediano|Tasas de conversión mediana|Coste por lead', 2)
    const rows = []
    for (const [key, cpc, , cpl] of [...sectors, ...types]) {
      const format = { 'Búsqueda': 'Search', 'Performance Max': 'Performance Max' }
      const category = Object.hasOwn(format, key) ? all : translated(labels, key)
      const placement = Object.hasOwn(format, key) ? format[key] : 'Lead acquisition'
      rows.push(row('ES', category, eur(cpc), placement), row('ES', category, eur(cpl), placement, null, 'CPL'))
    }
    return [['leads', 'Lead acquisition', 'Median account',
      '72 accounts with clicks in Spain. Published sectors have at least five accounts. CPL requires a recorded lead, including a submitted form, a call over 60 seconds or a conversation started. Contact button clicks are excluded.', rows]]
  })

const hungary = feed('hu', 'https://csabaionlinemarketing.hu/google-ads-benchmark/',
  'Csabai Online Marketing', 'HUF', '1 Jan – 16 Nov 2026',
  ['8 magyar webshop', '2026. január 1. és november 16.', 'A CPC 7 fiókból jön', 'Google Ads API'],
  ({ table }) => {
    const [, overall, pmax] = get(table('Mutató|Minden kampány|Performance Max', 4), 'CPC (kattintásár)')
    const rows = [overall, pmax].map((value, i) => {
      const [, price, count] = value.match(/^(\d+) Ft, sáv \d+-\d+ Ft \((\d+)\)$/) ?? []
      assert.ok(Number(price) > 0 && Number(count) === (i ? 6 : 7))
      return row('HU', 'Ecommerce', Number(price), i ? 'Performance Max' : 'All campaigns', count + ' accounts.')
    })
    return [['shops', 'Ecommerce', 'Median account',
      'Small portfolio of Hungarian online stores. Seven accounts contributed click costs, six for Performance Max. The report describes businesses in Hungary and does not give user locations.', rows]]
  })

const chile = feed('cl', 'https://agencia.mulleryperez.cl/investigacion/estudio-performance-marketing-chile-2026',
  'Muller y Pérez', 'CLP', '2024 – partial Q1 2026',
  ['+200 campañas activas en Chile', 'Período: 2024 — Q1 2026', '3 de marzo, 2026', 'Valores en CLP',
    'Los benchmarks son promedios P25-P75', 'El CPL y ROAS se recalculan mensualmente en base al portfolio de clientes activos'],
  ({ table }) => {
    const labels = {
      'E-commerce': 'Ecommerce', Inmobiliaria: 'Real estate', Fintech: 'Fintech',
      'Tecnología / SaaS': 'Technology and SaaS', 'Salud / Clínicas': 'Health and clinics',
      Educación: 'Education', 'Servicios Legales': 'Legal services', Automotriz: 'Automotive',
      Turismo: 'Travel', Construcción: 'Construction', 'Moda / Retail': 'Fashion and retail',
      Seguros: 'Insurance', Gastronomía: 'Food service', 'Deportes / Fitness': 'Sports and fitness',
      Veterinaria: 'Veterinary care',
    }
    // Both CPL columns come from the client portfolio. Keyword-calibrated CPC is excluded.
    const data = table('Industria|CPL Google|CPL Meta|CAC|ROAS Google|ROAS Meta|CPC Google', 15)
    const observations = (column) => data.map((record) =>
      row('CL', translated(labels, record[0]), decimal(record[column], 'CLP'), null, null, 'CPL'))
    const notes = 'Published 3 March 2026, before the quarter ended. Muller y Pérez describes averages over the middle 50% of its Chilean portfolio of 200+ campaigns across platforms. The exact cutoff, counts by platform and lead definitions by sector are undisclosed.'
    return [
      ['leads', 'Lead acquisition', 'Reported portfolio benchmark', notes, observations(1)],
      ['meta-leads', 'Lead acquisition', 'Reported portfolio benchmark', notes, observations(2),
        { id: 'meta-cl-leads', platform: 'meta', channel: 'Meta Ads', name: 'Muller y Pérez · Meta lead acquisition' }],
    ]
  })

const france = feed('fr', 'https://www.talyco.io/blog/media/observatoire-cout-google-ads-france-2026/',
  'Talyco', 'EUR', 'Dec 2025 – Nov 2026',
  ['Coût Google Ads en France', '16 comptes Google Ads pilotés par Talyco',
    'du 1er décembre 2025 au 30 novembre 2026', 'Search : le coût mois par mois'],
  ({ table }) => {
    const labels = { Formation: 'Education and training', 'Services B2B': 'B2B services',
      'E-commerce': 'Ecommerce', Investissement: 'Investment', 'Local et loisirs': 'Local services and leisure' }
    const data = table('Secteur|Coût par clic, tout type|Coût par clic en Search|Taux de clic en Search', 5)
    const rows = data.flatMap(([label, overall, search]) => [
      row('FR', translated(labels, label), eur(overall), 'Mixed campaigns'),
      row('FR', translated(labels, label), eur(search), 'Search'),
    ])
    const notes = 'Talyco’s France report covers 16 client accounts. The main averages exclude one app account. Some sectors reflect one business. Individual user locations are not disclosed.'
    const groups = [['sectors', 'Sector averages', 'Reported average', notes, rows]]
    const months = ['déc.', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.']
    const monthly = table('Mois|Comptes actifs|Dépense|Coût par clic|Coût par conversion', 12)
    for (const [i, [month, n, , cost]] of monthly.entries()) {
      assert.equal(month, months[i] + (i ? ' 2026' : ' 2025'))
      assert.ok(/^\d+$/.test(n) && Number(n) > 0 && Number(n) <= 16)
      const period = i ? '2026-' + String(i).padStart(2, '0') : '2025-12'
      groups.push(['search-' + period, 'Search', 'Reported monthly average', notes,
        [row('FR', all, eur(cost), null, n + ' active accounts.')], { period }])
    }
    return groups
  })

export const googleCountryFeeds = [
  adkit, scaley, brazil, poland, premium, ozog, slovakia, kocur, spain, hungary, chile, france,
]
