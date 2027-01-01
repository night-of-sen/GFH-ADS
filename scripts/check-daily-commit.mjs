// Last guard before a write token is used. Only pairs of new content and
// evidence records are eligible. A price, code or workflow change stops the job.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export function checkAdditions(rows) {
  const expected=new Set()
  const seen=new Set()
  for(const line of rows) {
    const entry=/^A\tcontent\/(daily|videos|receipts)\/(GFH-ADS-\d{3,8})(-video)?\.json$/.exec(line)
    assert.ok(entry,'Only new daily editions, approved media and receipts may be staged.')
    const [,kind,id,extra]=entry
    assert.ok(!extra || kind==='receipts')
    if(kind==='receipts') seen.add(id+(extra||''))
    else expected.add(id+(kind==='videos'?'-video':''))
  }
  assert.ok(expected.size>0 && expected.size*2===rows.length)
  assert.deepEqual(seen,expected,'Every staged item needs its own source record.')
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
  checkAdditions(git('diff','--cached','--name-status','--no-renames').split('\n'))
  assert.ok(git('diff','--cached','--raw').split('\n').every(line=>line.startsWith(':000000 100644 ')))
  console.log('Only new report or media files with matching audit records are staged.')
}
