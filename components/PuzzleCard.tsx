'use client'
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { Puzzle, PuzzleState, Answer } from '@/types'
import { CluePanel } from './CluePanel'
import { HintPanel } from './HintPanel'
import { AnswerInput } from './answer/AnswerInput'

interface PuzzleCardProps {
  puzzle: Puzzle
  puzzleState: PuzzleState
  onSubmit: (answer: Answer) => boolean
}

export function PuzzleCard({ puzzle, puzzleState, onSubmit }: PuzzleCardProps) {
  const [feedback, setFeedback] = useState<{ message: string; correct: boolean } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = (answer: Answer) => {
    if (submitting) return
    setSubmitting(true)

    const correct = onSubmit(answer)
    setFeedback({
      message: correct ? 'ACCESS GRANTED' : puzzle.incorrectFeedback,
      correct,
    })

    if (!correct) {
      setTimeout(() => {
        setFeedback(null)
        setSubmitting(false)
      }, 2500)
    }
  }

  const incorrectCount = puzzleState.attempts.filter(a => !a.correct).length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <p className="text-xs font-mono text-game-teal uppercase tracking-widest">
          Puzzle {puzzle.order}
        </p>
        <h2 className="text-2xl font-bold text-white">{puzzle.title}</h2>
        <p className="text-xs font-mono text-game-muted">
          Objective: {puzzle.learningObjective}
        </p>
      </div>

      {/* Narrative */}
      <p className="text-gray-300 leading-relaxed border-l-2 border-game-border pl-4">
        {puzzle.narrativeContext}
      </p>

      {/* Clues */}
      <CluePanel clues={puzzle.clues} />

      {/* Instructions */}
      <div className="rounded border border-game-border bg-game-surface p-4">
        <p className="text-xs font-mono text-game-muted uppercase tracking-widest mb-2">
          Your Mission
        </p>
        <p className="text-sm text-gray-200">{puzzle.instructions}</p>
      </div>

      {/* Answer input */}
      <div className="space-y-2">
        <AnswerInput puzzle={puzzle} onSubmit={handleSubmit} />
        {incorrectCount > 0 && !feedback && (
          <p className="text-xs font-mono text-game-muted">
            {incorrectCount} incorrect attempt{incorrectCount > 1 ? 's' : ''}
          </p>
        )}
      </div>

      {/* Feedback overlay */}
      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`rounded border p-4 text-center font-mono text-sm ${
              feedback.correct
                ? 'border-game-teal bg-game-teal/10 text-game-teal'
                : 'border-game-red/40 bg-game-red/5 text-red-300'
            }`}
          >
            {feedback.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hints */}
      <HintPanel
        puzzleId={puzzle.id}
        hints={puzzle.hints}
        hintsRevealed={puzzleState.hintsRevealed}
      />

      {/* Full-screen flash on correct */}
      <AnimatePresence>
        {feedback?.correct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 flex items-center justify-center bg-game-teal/10 z-50 pointer-events-none"
          >
            <motion.p
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              className="font-mono text-5xl font-bold text-game-teal"
            >
              ACCESS GRANTED
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
