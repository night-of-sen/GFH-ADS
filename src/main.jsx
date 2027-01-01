import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import App, { pageInfo } from './App'
import { loadTool } from './Tools'
import './styles.css'
import './tools.css'
import './match.css'
import './performance.css'
import './reconcile.css'
import './benchmarks.css'
import './auditBenchmark.css'
import './rates.css'
import './trends.css'
import './affiliateCompare.css'
import './creativeResearch.css'
import './policyReview.css'
import './optimize.css'
import './accounts.css'
import './lumiere.css'
import './lumiere-tools.css'
import './lumiere-interiors.css'

const root = document.getElementById('root')
const path = location.pathname.replace(/\/index\.html$/, '/').replace(/\/$/, '') + '/'
async function start() {
  let Page
  try {
    Page = await loadTool(path)
  } catch (error) {
    // A user may still have cached HTML following a deployment.
    console.error(error)
    const warning = document.createElement('p')
    warning.setAttribute('role', 'alert')
    warning.className = 'wrap wk-warning'
    warning.textContent = 'This tool could not load. Check your connection and '
    const retry = document.createElement('a')
    retry.className = 'external'
    retry.href = location.href
    retry.textContent = 'reload the page'
    warning.append(retry, '.')
    root.querySelectorAll('button, input, select, textarea').forEach((el) => {
      el.disabled = true
    })
    root.prepend(warning)
    return
  }
  const page = <App path={path} Page={Page} />
  if (root.hasChildNodes() && root.dataset.route === path) hydrateRoot(root, page)
  else {
    document.title = pageInfo(path).title + ' | GlobalFactHub Ads'
    if (pageInfo(path).missing) document.querySelector('link[rel="canonical"]')?.remove()
    createRoot(root).render(page)
  }
}
start()
