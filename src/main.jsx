import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import App, { pageInfo } from './App'
import './styles.css'
import './tools.css'
import './match.css'
import './performance.css'
import './reconcile.css'
import './benchmarks.css'
import './auditBenchmark.css'
import './rates.css'

const root = document.getElementById('root')
const path = location.pathname.replace(/(index\.html)?\/?$/, '').replace(/\/$/, '') + '/'
const page = <App path={path} />
if (root.hasChildNodes()) hydrateRoot(root, page)
else {
  document.title = pageInfo(path).title + ' | GlobalFactHub Ads'
  createRoot(root).render(page)
}
