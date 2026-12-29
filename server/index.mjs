import { siteServer } from './site.mjs'

// Hostinger loads this entry as a module. Tests import the server factory directly.
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '127.0.0.1'
siteServer().listen(port, host, () =>
  console.log('GlobalFactHub Ads listening on ' + host + ':' + port),
)
