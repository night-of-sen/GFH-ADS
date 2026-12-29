import React, { useEffect, useState } from 'react'
import { reviewNotes } from './rateStatus.js'

export default function ReviewNotes({ row }) {
  const [today, setToday] = useState('')
  useEffect(() => setToday(new Date().toISOString().slice(0, 10)), [])
  return reviewNotes(row, today).map((note) => (
    <p className="wk-warning" key={note}>
      {note}
    </p>
  ))
}
