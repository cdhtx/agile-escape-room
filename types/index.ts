export type AnswerType =
  | 'text'
  | 'multi_select'
  | 'ordered_sequence'
  | 'numeric'
  | 'code_word'

export type Answer = string | string[] | number

export interface Clue {
  id: string
  title: string
  content: string
  initiallyVisible: boolean
}

export interface Option {
  id: string
  label: string
}

export interface Puzzle {
  id: string
  order: number
  title: string
  narrativeContext: string
  instructions: string
  clues: Clue[]
  answerType: AnswerType
  correctAnswer: Answer
  acceptedAnswers?: string[]
  options?: Option[]
  hints: string[]
  incorrectFeedback: string
  debriefPrompt: string
  learningObjective: string
}

export interface Scenario {
  id: string
  title: string
  joinCode: string
  description: string
  missionBriefing: string
  durationMinutes: number
  learningObjectives: string[]
  puzzles: Puzzle[]
}

export interface Attempt {
  answer: Answer
  correct: boolean
  timestamp: number
}

export interface PuzzleState {
  puzzleId: string
  completed: boolean
  hintsRevealed: number
  attempts: Attempt[]
}

export interface GameStore {
  playerName: string
  teamName: string
  sessionStarted: boolean
  sessionComplete: boolean
  startedAt: number | null
  currentPuzzleIndex: number
  puzzleStates: PuzzleState[]
  initSession: (playerName: string, teamName: string) => void
  startSession: () => void
  submitAnswer: (puzzleId: string, answer: Answer) => boolean
  revealHint: (puzzleId: string) => void
  reset: () => void
}
