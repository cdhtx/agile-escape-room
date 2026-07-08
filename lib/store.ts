import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GameStore, PuzzleState, Answer, Attempt } from '@/types'
import { loadScenario } from '@/lib/scenario'
import { validateAnswer } from '@/lib/validators'

const scenario = loadScenario()

function initialPuzzleStates(): PuzzleState[] {
  return scenario.puzzles.map(p => ({
    puzzleId: p.id,
    completed: false,
    hintsRevealed: 0,
    attempts: [],
  }))
}

const initialState = {
  playerName: '',
  teamName: '',
  sessionStarted: false,
  sessionComplete: false,
  startedAt: null as number | null,
  currentPuzzleIndex: 0,
  puzzleStates: initialPuzzleStates(),
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      initSession: (playerName, teamName) =>
        set({ playerName, teamName }),

      startSession: () =>
        set({ sessionStarted: true, startedAt: Date.now() }),

      submitAnswer: (puzzleId, answer) => {
        const state = get()
        const puzzleIndex = scenario.puzzles.findIndex(p => p.id === puzzleId)
        if (puzzleIndex === -1) return false

        const puzzle = scenario.puzzles[puzzleIndex]
        const { correct } = validateAnswer(
          answer,
          puzzle.correctAnswer as Answer,
          puzzle.answerType,
          puzzle.acceptedAnswers
        )

        const attempt: Attempt = { answer, correct, timestamp: Date.now() }
        const isLastPuzzle = puzzleIndex === scenario.puzzles.length - 1

        set(s => ({
          puzzleStates: s.puzzleStates.map((ps, i) =>
            i === puzzleIndex
              ? { ...ps, completed: ps.completed || correct, attempts: [...ps.attempts, attempt] }
              : ps
          ),
          currentPuzzleIndex:
            correct && puzzleIndex === s.currentPuzzleIndex
              ? Math.min(s.currentPuzzleIndex + 1, scenario.puzzles.length - 1)
              : s.currentPuzzleIndex,
          sessionComplete: correct && isLastPuzzle,
        }))

        return correct
      },

      revealHint: (puzzleId) => {
        const puzzleIndex = scenario.puzzles.findIndex(p => p.id === puzzleId)
        if (puzzleIndex === -1) return
        const maxHints = scenario.puzzles[puzzleIndex].hints.length

        set(s => ({
          puzzleStates: s.puzzleStates.map((ps, i) =>
            i === puzzleIndex
              ? { ...ps, hintsRevealed: Math.min(ps.hintsRevealed + 1, maxHints) }
              : ps
          ),
        }))
      },

      reset: () => set({ ...initialState, puzzleStates: initialPuzzleStates() }),
    }),
    { name: 'game-store' }
  )
)
