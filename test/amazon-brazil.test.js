import test from 'node:test'
import assert from 'node:assert/strict'
import { amazonBrazilFeed, amazonBrazilCategories } from '../scripts/amazon-brazil.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { rateKey } from '../src/rateKey.js'
import commissions from '../rates/commissions.json' with { type: 'json' }

// Synthetic rates, including a zero commission. An unrelated rewards table
// repeats a product name to catch accidental matching outside the main section.
const names = Object.keys(amazonBrazilCategories)
const html = (labels = names) => [
  '<h1>Comissões Padrão</h1>',
  '<p>Compras Qualificadas / Receita Qualificada</p>',
  '<p>Tabela 1 – Comissão Padrão Fixa para Categorias de Produtos Específicos</p>',
  '<table><thead><tr><th>Categorias</th><th>Comissão Padrão Fixa</th></tr></thead>',
  '<tbody><tr><td>Coach</td><td>0%</td></tr>',
  '<tr><td>' + labels.filter((s) => s !== 'Coach').join(' | ') + '</td><td>7,5%</td></tr>',
  '</tbody></table>',
  '<h1>Comissões Especiais</h1>',
  '<table><tr><td>Coach</td><td>50%</td></tr></table>',
].join('\n')
const load = (text) => amazonBrazilFeed.load(async () => text)

test('Brazil standard commissions keep Portuguese evidence and exclude overlapping listings', async () => {
  const result = await load(html())
  const old = commissions.filter((g) => amazonBrazilFeed.ids.includes(g.id))
  assert.equal(old.length, 1)
  checkRefresh(old, result)
  const [{ period, rows }] = result
  assert.equal(result[0].table, amazonBrazilFeed.url)
  assert.match(period, /Effective date not stated/)
  assert.equal(rows.length, 42)
  assert.equal(new Set(rows.map((r) => r.industry)).size, rows.length)
  assert.ok(rows.every((r) => r.market === 'BR' && r.metric === 'Commission'))
  assert.equal(rows.find((r) => r.industry === 'Coach').value, 0)
  for (const previous of old[0].rows) {
    const next = rows.find((r) => r.industry === previous.industry)
    assert.equal(rateKey({ ...result[0], ...next }), rateKey({ ...old[0], ...previous }))
    assert.equal(next.value, 7.5)
  }
  const ebooks = rows.find((r) => r.industry === 'Ebooks')
  assert.match(ebooks.detail, /Livros Digitais/)
  assert.equal(ebooks.value, 7.5)
  assert.deepEqual(await load(html(names.toReversed())), result)
  const updated = await load(html().replace('7,5%', '8%'))
  checkRefresh(result, updated)
  assert.equal(updated[0].rows.find((r) => r.industry === 'Ebooks').value, 8)
})

test('Brazil rejects blocked, ambiguous, partial or inconsistent schedules', async () => {
  await assert.rejects(load('<html>Robot check</html>'), /standard commission section/)
  await assert.rejects(load(html() + html()), /standard commission section/)
  await assert.rejects(load(html(names.slice(1))), /Incomplete/)
  for (const category of ['Livros', 'Informática']) {
    await assert.rejects(load(html(names.filter((label) => label !== category))), /Incomplete/)
  }
  await assert.rejects(load(html(names.concat('Bebê'))), /Repeated/)
  await assert.rejects(load(html(names.concat('Nova Categoria'))), /Review new/)
  await assert.rejects(load(html().replace('7,5%', '101%')), /Invalid percentage/)
  await assert.rejects(load(html().replace('7,5%', 'R$ 7,50')), /Invalid standard rate/)
  const conflict = html().replace('Bolsas, Malas e Mochilas | ', '')
    .replace('</tbody>', '<tr><td>Bolsas, Malas e Mochilas</td><td>9%</td></tr></tbody>')
  await assert.rejects(load(conflict), /Conflicting bag and luggage/)
})
