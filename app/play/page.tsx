'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { useGameStore } from '@/lib/store'
import { loadScenario } from '@/lib/scenario'
import { PuzzleCard } from '@/components/PuzzleCard'
import { Timer } from '@/components/Timer'
import { ProgressBar } from '@/components/ProgressBar'
import { useHydrated } from '@/lib/use-hydrated'

const scenario = loadScenario()

export default function PlayPage() {
  const router = useRouter()
  const hydrated = useHydrated()
  const sessionStarted = useGameStore(s => s.sessionStarted)
  const sessionComplete = useGameStore(s => s.sessionComplete)
  const currentPuzzleIndex = useGameStore(s => s.currentPuzzleIndex)
  const puzzleStates = useGameStore(s => s.puzzleStates)
  const submitAnswer = useGameStore(s => s.submitAnswer)
  const playerName = useGameStore(s => s.playerName)

  useEffect(() => {
    if (!hydrated) return
    if (!playerName) { router.replace('/'); return }
    if (!sessionStarted) { router.replace('/briefing'); return }
  }, [hydrated, playerName, sessionStarted, router])

  useEffect(() => {
    if (sessionComplete) router.push('/complete')
  }, [sessionComplete, router])

  if (!hydrated) return null

  const puzzle = scenario.puzzles[currentPuzzleIndex]
  const puzzleState = puzzleStates[currentPuzzleIndex]

  if (!puzzle || !puzzleState) return null

  return (
    <main className="min-h-screen p-6">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-game-border pb-4">
          <ProgressBar current={currentPuzzleIndex + 1} total={scenario.puzzles.length} />
          <Timer />
        </div>

        {/* Puzzle */}
        <AnimatePresence mode="wait">
          <motion.div
            key={puzzle.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
          >
            <PuzzleCard
              puzzle={puzzle}
              puzzleState={puzzleState}
              onSubmit={(answer) => submitAnswer(puzzle.id, answer)}
            />
          </motion.div>
        </AnimatePresence>
      </div>
    </main>
  )
}
