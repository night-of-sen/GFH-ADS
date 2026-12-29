import { copyFile, cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

// Only package the public build, stock Node modules and operator documentation.
// A fresh stage and a fresh archive prevent stale files or local secrets from shipping.
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const output = resolve('GFH-Ads-Node.zip')
const stage = await mkdtemp(join(tmpdir(), 'gfh-ads-'))
try {
  await cp('dist', join(stage, 'dist'), { recursive: true })
  for (const f of ['api.mjs', 'providers.mjs', 'site.mjs', 'index.mjs']) {
    await cp('server/' + f, join(stage, 'server', f))
  }
  await copyFile('docs/ad-accounts.md', join(stage, 'ad-accounts.md'))
  await writeFile(
    join(stage, 'package.json'),
    JSON.stringify(
      {
        name: pkg.name,
        private: true,
        type: pkg.type,
        engines: pkg.engines,
        scripts: { start: pkg.scripts.start },
      },
      null,
      2,
    ) + '\n',
  )
  await writeFile(
    join(stage, 'README.md'),
    [
      '# GlobalFactHub Ads for Node.js',
      '',
      'This prebuilt package needs Node.js 22.12 or newer. Extract the entire archive into a private application directory. It has no dependency installation or build step.',
      '',
      'Run `npm start` or `node server/index.mjs` from that directory. Open http://127.0.0.1:3000/tools/ locally. Leave the provider settings empty to use local CSV imports and examples.',
      '',
      'For hosting, choose a Node.js application with entry point `server/index.mjs`. Route requests to the application. Only the files in `dist/` are public. Do not place the archive, server code or secrets in a public web root.',
      '',
      'See [ad-accounts.md](ad-accounts.md) for the HTTPS origin, OAuth callbacks, app permissions, privacy requirements and operator checks. The source build commands there have already been completed in this package.',
      '',
    ].join('\n'),
  )
  const archive = join(stage, 'deploy.zip')
  execFileSync(
    'zip',
    ['-qr', archive, 'package.json', 'README.md', 'ad-accounts.md', 'server', 'dist'],
    { cwd: stage },
  )
  await copyFile(archive, output)
  console.log('Wrote ' + output)
} finally {
  await rm(stage, { recursive: true, force: true })
}
