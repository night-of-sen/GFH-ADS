import React, { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { studies, metricTitle } from './benchmarks.js'
import BenchmarkCredit from './BenchmarkCredit'
import {
  auditScopes,
  auditMeasures,
  benchmarkDifferences,
  benchmarkPath,
} from './auditBenchmark.js'

const assurances = {
  context:
    'I checked the market coverage. Every selected row matches the platform, placement and objective.',
  clicks: 'The click definitions match. I checked link clicks versus all clicks.',
  leads: 'My conversions count leads using a comparable definition and attribution window.',
  orders: 'My conversions count orders using a comparable definition and attribution window.',
  revenue: 'Revenue is attributed sales with comparable refund and attribution rules.',
}

function format(value, unit, difference = false) {
  const formatted = new Intl.NumberFormat('en-US', {
    style: unit === 'money' ? 'currency' : 'decimal',
    currency: 'USD',
    signDisplay: difference ? 'exceptZero' : 'auto',
    maximumFractionDigits: 2,
  }).format(value)
  if (unit === 'rate') return formatted + (difference ? ' pp' : '%')
  return unit === 'multiple' ? formatted + '×' : formatted
}

function Differences({ scope, reference, study, currency, sample }) {
  const [confirmed, setConfirmed] = useState({})
  const measures = auditMeasures(scope.row, reference, currency, study.publisher)
  if (!measures.length) {
    return (
      <p role="status">
        No shared metrics. Check for missing counts, spend or sales in this selection.
      </p>
    )
  }
  const checks = new Set(['context', ...measures.flatMap((measure) => measure.checks)])
  const differences = benchmarkDifferences(measures, confirmed)
  return (
    <>
      <fieldset className="audit-confirm">
        <legend>Confirm comparable definitions</legend>
        {[...checks].map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={!!confirmed[key]}
              onChange={(event) => setConfirmed({ ...confirmed, [key]: event.target.checked })}
            />
            {assurances[key]}
          </label>
        ))}
      </fieldset>
      <p role="status">
        {differences.length
          ? 'Showing ' +
            differences.length +
            ' of ' +
            measures.length +
            ' shared metrics for ' +
            scope.label +
            '.'
          : 'Confirm the matching definitions above to show comparable metrics.'}
      </p>
      {differences.length > 0 && (
        <>
          <div className="perf-scroll" tabIndex={0}>
            <table aria-label={'Industry comparison for ' + scope.label}>
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  <th scope="col">{sample ? 'Example' : 'Audit'}</th>
                  <th scope="col">Benchmark</th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {differences.map(({ key, actual, baseline, unit, difference }) => (
                  <tr key={key}>
                    <th scope="row">{metricTitle(key)}</th>
                    <td>{format(actual, unit)}</td>
                    <td>{format(baseline, unit)}</td>
                    <td>{format(difference, unit, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Difference is the selected result minus the benchmark. Rates use percentage points (pp).
            Costs are in USD.
          </p>
        </>
      )}
    </>
  )
}

function BenchmarkSelection({ audit, sample, benchmark }) {
  const scopes = auditScopes(audit)
  const [scopeId, setScopeId] = useState(scopes.length === 1 ? scopes[0].id : '')
  const [studyId, setStudyId] = useState(benchmark.study?.id || '')
  const [industry, setIndustry] = useState(benchmark.row?.industry || '')
  const scope = scopes.find((option) => option.id === scopeId)
  const study = studies.find((option) => option.id === studyId)
  const reference = study?.rows.find((row) => row.industry === industry)
  return (
    <>
      <div className="audit-selectors">
        <label>
          Channel or individual row
          <select value={scopeId} onChange={(event) => setScopeId(event.target.value)}>
            <option value="">Choose audit data</option>
            {scopes.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Benchmark study
          <select
            value={studyId}
            onChange={(event) => {
              setStudyId(event.target.value)
              setIndustry('')
            }}
          >
            <option value="">Choose a study</option>
            {studies.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Industry
          <select
            disabled={!study}
            value={industry}
            onChange={(event) => setIndustry(event.target.value)}
          >
            <option value="">Choose an industry</option>
            {study?.rows.map((row) => (
              <option key={row.industry}>{row.industry}</option>
            ))}
          </select>
        </label>
      </div>
      {study && (
        <p>
          {study.publisher} · {study.market} · {study.period} · {study.stat} · {study.sample}
          <br />
          {study.notes}
        </p>
      )}
      {reference && <BenchmarkCredit study={study} />}
      {reference && (
        <a className="external" href={benchmarkPath(study.id, industry)}>
          View benchmark details <ArrowRight size={15} />
        </a>
      )}
      {scope && reference && (
        <Differences
          key={[scopeId, studyId, industry].join('/')}
          scope={scope}
          currency={audit.targets.currency}
          reference={reference}
          study={study}
          sample={sample}
        />
      )}
    </>
  )
}

export default function AuditBenchmark({ audit, sample, benchmark }) {
  return (
    <details className="audit-benchmark" open={!!benchmark.row}>
      <summary>Compare with industry benchmarks</summary>
      {audit.targets.currency === 'USD' ? (
        <BenchmarkSelection
          key={String(sample)}
          audit={audit}
          sample={sample}
          benchmark={benchmark}
        />
      ) : (
        <p>
          Benchmarks use USD. To compare, run a new audit with spending and revenue already in USD.
        </p>
      )}
    </details>
  )
}
