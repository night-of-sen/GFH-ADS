import React from 'react'
import { External } from './ui'
import { license, changes } from './benchmarks.js'

export default function BenchmarkCredit({ study }) {
  if (!study.credit) return null
  return (
    <p className="wk-note">
      Data from <External href={study.credit[1]}>{study.credit[0]}</External> ·{' '}
      <External href={license}>CC BY 4.0</External>. {changes}
    </p>
  )
}
