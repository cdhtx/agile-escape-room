'use client'
import { useEffect, useState } from 'react'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'

const scenario = loadScenario()
const TOTAL_SECONDS = scenario.durationMinutes * 60

export function Timer() {
  const { startedAt, sessionStarted, sessionComplete } = useGameStore(s => ({
    startedAt: s.startedAt,
    sessionStarted: s.sessionStarted,
    sessionComplete: s.sessionComplete,
  }))
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!sessionStarted || !startedAt || sessionComplete) return
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => clearInterval(id)
  }, [sessionStarted, startedAt, sessionComplete])

  const remaining = Math.max(TOTAL_SECONDS - elapsed, 0)
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const display = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`

  const colorClass =
    remaining <= 300
      ? 'text-game-red'
      : remaining <= 600
      ? 'text-game-amber'
      : 'text-game-teal'

  return (
    <div className={`font-mono text-2xl font-bold tabular-nums ${colorClass}`}>
      {display}
    </div>
  )
}
