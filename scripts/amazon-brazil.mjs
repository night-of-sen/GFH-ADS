import assert from 'node:assert/strict'

const url = 'https://associados.amazon.com.br/help/node/topic/GRXPHT8U84RAYDXZ'

// An explicit vocabulary keeps translations stable across table reordering.
// Retain the original English labels and dataset ID to preserve saved links.
export const amazonBrazilCategories = Object.freeze({
  'Bebê': 'Baby products',
  'Beleza': 'Beauty',
  'Beleza de Luxo': 'Luxury beauty',
  'Saúde e Cuidados Pessoais': 'Health and personal care',
  'Aparelhos de Cuidados Pessoais': 'Personal care appliances',
  'Bebidas Alcoólicas': 'Alcoholic beverages',
  'Alimentos e Bebidas': 'Food and beverages',
  'Audiolivros': 'Audiobooks',
  'Roupas': 'Clothing',
  'Pet Shop': 'Pet supplies',
  'Livros': 'Books',
  'Livros Digitais': 'Ebooks',
  'Dispositivos Amazon (Echo, Fire TV e Kindle)': 'Amazon devices (Echo, Fire TV and Kindle)',
  'Aventura e Lazer': 'Adventure and leisure',
  'Esportes': 'Sports',
  'Brinquedos e Jogos': 'Toys and games',
  'Móveis': 'Furniture',
  'Casa': 'Home',
  'Construção e Reforma': 'Construction and home improvement',
  'Ferramentas': 'Tools',
  'Cozinha': 'Kitchen',
  'Jardim e Piscina': 'Garden and pool',
  'Eletrodomésticos': 'Home appliances',
  'Câmeras e Foto': 'Cameras and photography',
  'Eletrônicos': 'Electronics',
  'Informática': 'Computing',
  'Instrumentos Musicais': 'Musical instruments',
  'Papelaria e Escritório': 'Stationery and office supplies',
  'Celulares e Tecnologia Sem Fio': 'Mobile phones and wireless technology',
  'Games e Consoles': 'Video games and consoles',
  'TV e Áudio': 'TV and audio',
  'Bolsas': 'Bags',
  'Malas e Mochilas': 'Luggage and backpacks',
  'Calçados': 'Footwear',
  'Jóias': 'Jewelry',
  'Relógios': 'Watches',
  'CD e Vinil': 'CDs and vinyl',
  'DVD e Blu-ray': 'DVD and Blu-ray',
  'Automotivo': 'Automotive',
  'Bolsas, Malas e Mochilas': null,
  'Produtos Industriais e Científicos': 'Industrial and scientific supplies',
  'Coach': 'Coach',
  'Outros': 'Other categories',
})

const clean = (text) => text.replace(/<[^>]+>/g, ' ').replaceAll('&nbsp;', ' ')
  .replace(/\s+/g, ' ').trim().normalize('NFC')

function fixedRates(html) {
  const body = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const sections = [...body.matchAll(/<h1\b[^>]*>\s*Comissões Padrão\s*<\/h1>([\s\S]*?)(?=<h1\b)/gi)]
  assert.equal(sections.length, 1, 'Missing or ambiguous standard commission section')
  const section = sections[0][1]
  assert.match(clean(section), /Compras Qualificadas.*Receita Qualificada.*Tabela 1 – Comissão Padrão Fixa para Categorias de Produtos Específicos/)
  const tables = [...section.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
  assert.equal(tables.length, 1, 'Expected a single standard commission table')
  const [headers, ...rows] = [...tables[0][1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([, tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, v]) => clean(v)))
  assert.deepEqual(headers, ['Categorias', 'Comissão Padrão Fixa'])
  const rates = new Map()
  for (const cells of rows) {
    assert.equal(cells.length, 2, 'Unexpected Amazon Brazil columns')
    const [names, pct] = cells
    assert.match(pct, /^\d+(?:,\d+)?%$/, 'Invalid standard rate')
    const value = Number(pct.slice(0, -1).replace(',', '.'))
    assert.ok(value <= 100, 'Invalid percentage')
    for (const label of names.split(/\s*\|\s*/)) {
      assert.ok(Object.hasOwn(amazonBrazilCategories, label), 'Review new Amazon Brazil category')
      assert.ok(!rates.has(label), 'Repeated Amazon Brazil category ' + label)
      rates.set(label, value)
    }
  }
  assert.equal(rates.size, Object.keys(amazonBrazilCategories).length, 'Incomplete Amazon Brazil schedule')
  return rates
}

const id = 'amazon-associates-br-category-reference'
export const amazonBrazilFeed = {
  file: 'amazon-brazil',
  ids: [id],
  url,
  async load(read) {
    const rates = fixedRates(await read())
    const rows = []
    for (const [label, industry] of Object.entries(amazonBrazilCategories)) {
      if (!industry) continue
      const value = rates.get(label)
      let detail = 'Amazon.com.br category “' + label + '”.'
      if (label === 'Bolsas' || label === 'Malas e Mochilas') {
        assert.equal(value, rates.get('Bolsas, Malas e Mochilas'), 'Conflicting bag and luggage rates')
        detail += ' The combined listing “Bolsas, Malas e Mochilas” has the same rate.'
      }
      rows.push({ market: 'BR', industry, metric: 'Commission', value, detail })
    }
    return [{
      id,
      name: 'Amazon Brazil standard commissions',
      category: 'Affiliates',
      channel: 'Amazon Associates',
      platform: 'amazon-associates',
      format: 'Affiliate sales',
      period: 'Brazil standard schedule · Effective date not stated',
      publisher: 'Amazon Brasil',
      url,
      table: url,
      stat: 'Standard fixed category rate',
      notes: 'Amazon.com.br Table 1. Rates apply to qualifying revenue from eligible purchases in Brazil. Special bounties and promotions are excluded. The program’s restrictions apply.',
      rows,
    }]
  },
}
