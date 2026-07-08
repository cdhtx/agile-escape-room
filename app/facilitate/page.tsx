'use client'
import { useEffect } from 'react'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Timer } from '@/components/Timer'
import { Badge } from '@/components/ui/badge'
import { useHydrated } from '@/lib/use-hydrated'

const scenario = loadScenario()

export default function FacilitatePage() {
  const hydrated = useHydrated()
  const state = useGameStore(s => s)

  // Sync with participant tab via localStorage storage events
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'game-store') {
        useGameStore.persist.rehydrate()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  if (!hydrated) return null

  const currentPuzzle = scenario.puzzles[state.currentPuzzleIndex]
  const totalHints = state.puzzleStates.reduce((sum, ps) => sum + ps.hintsRevealed, 0)
  const totalIncorrect = state.puzzleStates.reduce(
    (sum, ps) => sum + ps.attempts.filter(a => !a.correct).length,
    0
  )

  return (
    <main className="min-h-screen p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-game-border pb-4">
        <div>
          <p className="font-mono text-xs text-game-muted uppercase tracking-widest">Facilitator Dashboard</p>
          <h1 className="text-xl font-bold text-white">{scenario.title}</h1>
        </div>
        <div className="flex items-center gap-4">
          <Badge
            variant="outline"
            className={
              state.sessionComplete
                ? 'border-game-teal text-game-teal'
                : state.sessionStarted
                ? 'border-game-amber text-game-amber'
                : 'border-game-muted text-game-muted'
            }
          >
            {state.sessionComplete ? 'COMPLETE' : state.sessionStarted ? 'ACTIVE' : 'NOT STARTED'}
          </Badge>
          <Timer />
        </div>
      </div>

      {/* Team card */}
      <div className="rounded border border-game-border bg-game-surface p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-game-muted">Team</p>
            <p className="text-lg font-bold text-white">{state.teamName || '—'}</p>
            <p className="text-xs text-game-muted">{state.playerName || 'No player yet'}</p>
          </div>
          <div className="text-right space-y-1">
            <p className="text-xs font-mono text-game-muted">Current Puzzle</p>
            <p className="text-white font-bold">
              {currentPuzzle ? `${state.currentPuzzleIndex + 1}. ${currentPuzzle.title}` : '—'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-game-border">
          <div>
            <p className="text-xs font-mono text-game-muted">Hints Used</p>
            <p className="text-2xl font-bold text-game-amber">{totalHints}</p>
          </div>
          <div>
            <p className="text-xs font-mono text-game-muted">Wrong Attempts</p>
            <p className="text-2xl font-bold text-game-red">{totalIncorrect}</p>
          </div>
        </div>
      </div>

      {/* Puzzle progress table */}
      <div className="space-y-2">
        <p className="font-mono text-xs text-game-muted uppercase tracking-widest">Puzzle Progress</p>
        {scenario.puzzles.map((puzzle, i) => {
          const ps = state.puzzleStates[i]
          const isCurrent = i === state.currentPuzzleIndex && !state.sessionComplete
          return (
            <div
              key={puzzle.id}
              className={`flex items-center justify-between rounded border p-3 ${
                isCurrent ? 'border-game-teal bg-game-teal/5' : 'border-game-border'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-game-muted w-4">{i + 1}</span>
                <span className={`text-sm ${isCurrent ? 'text-white font-medium' : 'text-gray-400'}`}>
                  {puzzle.title}
                </span>
                {isCurrent && (
                  <span className="text-xs font-mono text-game-teal animate-pulse">← active</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {ps.hintsRevealed > 0 && (
                  <span className="text-xs font-mono text-game-amber">{ps.hintsRevealed}H</span>
                )}
                {ps.attempts.filter(a => !a.correct).length > 0 && (
                  <span className="text-xs font-mono text-game-red">
                    {ps.attempts.filter(a => !a.correct).length}✗
                  </span>
                )}
                <Badge
                  variant="outline"
                  className={
                    ps.completed
                      ? 'border-game-teal text-game-teal text-xs'
                      : 'border-game-border text-game-muted text-xs'
                  }
                >
                  {ps.completed ? '✓' : '○'}
                </Badge>
              </div>
            </div>
          )
        })}
      </div>

      <p className="text-xs font-mono text-game-muted text-center">
        Open participant view in another tab — this dashboard syncs automatically
      </p>
    </main>
  )
}
