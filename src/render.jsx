import React from 'react'
import { renderToString } from 'react-dom/server'
import App, { paths, pageInfo } from './App'
import { loadTool } from './Tools'
import { site } from './ui'

export { site, paths }
export async function render(path) {
  const Page = await loadTool(path)
  return { ...pageInfo(path), markup: renderToString(<App path={path} Page={Page} />) }
}
