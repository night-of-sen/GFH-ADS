import React from 'react'
import Papa from 'papaparse'
import { catalog, byId, isPublisher } from './catalog'
import { Download } from 'lucide-react'

const choices = catalog
  .filter((item) => !isPublisher(item))
  .sort((a, b) => a.name.localeCompare(b.name))
export function ChannelSelect({ value, set, include = () => true }) {
  return (
    <label>
      Channel
      <select value={value.id} onChange={(e) => set(byId.get(e.target.value))}>
        {choices.filter(include).map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Csv({ filename, rows, children = 'Download CSV' }) {
  function download() {
    const text = Papa.unparse(rows, { escapeFormulae: /^[\s\uFEFF]*[=+@＝＋－＠-]/ })
    const href = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = href
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 3000)
  }
  return (
    <button type="button" className="outline" onClick={download} disabled={!rows.length}>
      <Download size={16} />
      {children}
    </button>
  )
}
