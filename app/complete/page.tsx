'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { useHydrated } from '@/lib/use-hydrated'

const scenario = loadScenario()

function formatElapsed(startedAt: number | null): string {
  if (!startedAt) return '--:--'
  const elapsed = Math.floor((Date.now() - startedAt) / 1000)
  const m = Math.floor(elapsed / 60)
  const s = elapsed % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function CompletePage() {
  const router = useRouter()
  const hydrated = useHydrated()
  const sessionComplete = useGameStore(s => s.sessionComplete)
  const puzzleStates = useGameStore(s => s.puzzleStates)
  const startedAt = useGameStore(s => s.startedAt)
  const playerName = useGameStore(s => s.playerName)
  const teamName = useGameStore(s => s.teamName)
  const reset = useGameStore(s => s.reset)

  useEffect(() => {
    if (hydrated && !playerName) router.replace('/')
  }, [hydrated, playerName, router])

  if (!hydrated) return null

  const totalHints = puzzleStates.reduce((sum, ps) => sum + ps.hintsRevealed, 0)
  const totalIncorrect = puzzleStates.reduce(
    (sum, ps) => sum + ps.attempts.filter(a => !a.correct).length,
    0
  )
  const completedCount = puzzleStates.filter(ps => ps.completed).length

  return (
    <main className="min-h-screen p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-2xl mx-auto space-y-8"
      >
        {/* Header */}
        <div className="text-center space-y-2 pt-8">
          <p className="font-mono text-xs text-game-teal uppercase tracking-widest">
            Mission Complete
          </p>
          <h1 className="text-4xl font-bold">System Restored</h1>
          <p className="text-game-muted">{teamName} — {playerName}</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-teal">{formatElapsed(startedAt)}</p>
            <p className="text-xs font-mono text-game-muted mt-1">TIME</p>
          </div>
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-amber">{totalHints}</p>
            <p className="text-xs font-mono text-game-muted mt-1">HINTS USED</p>
          </div>
          <div className="rounded border border-game-border bg-game-surface p-4 text-center">
            <p className="font-mono text-2xl font-bold text-game-red">{totalIncorrect}</p>
            <p className="text-xs font-mono text-game-muted mt-1">WRONG ATTEMPTS</p>
          </div>
        </div>

        <Separator className="border-game-border" />

        {/* Debrief prompts */}
        <div className="space-y-4">
          <h2 className="font-mono text-xs text-game-muted uppercase tracking-widest">
            Debrief Guide
          </h2>
          {scenario.puzzles.map((puzzle, i) => {
            const ps = puzzleStates[i]
            return (
              <div key={puzzle.id} className="rounded border border-game-border bg-game-surface p-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-game-muted">{puzzle.learningObjective}</p>
                    <p className="font-medium text-white mt-0.5">{puzzle.title}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {ps.hintsRevealed > 0 && (
                      <Badge variant="outline" className="border-game-amber text-game-amber text-xs">
                        {ps.hintsRevealed} hint{ps.hintsRevealed > 1 ? 's' : ''}
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={ps.completed ? 'border-game-teal text-game-teal text-xs' : 'border-game-red text-game-red text-xs'}
                    >
                      {ps.completed ? 'Solved' : 'Incomplete'}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm text-game-amber font-mono">
                  ↳ {puzzle.debriefPrompt}
                </p>
              </div>
            )
          })}
        </div>

        <Button
          onClick={() => { reset(); router.push('/') }}
          variant="outline"
          className="w-full border-game-border text-game-muted hover:text-white font-mono"
        >
          RUN AGAIN
        </Button>
      </motion.div>
    </main>
  )
}
