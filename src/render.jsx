import React from 'react'
import { renderToString } from 'react-dom/server'
import App, { paths, pageInfo } from './App'
import { site } from './ui'

export { site, paths }
export function render(path) {
  return { ...pageInfo(path), markup: renderToString(<App path={path} />) }
}
