import { describe, it, expect, beforeEach } from 'vitest'
import { useGameStore } from '@/lib/store'

beforeEach(() => {
  useGameStore.getState().reset()
})

describe('initSession', () => {
  it('sets player and team name', () => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    const state = useGameStore.getState()
    expect(state.playerName).toBe('Chris')
    expect(state.teamName).toBe('Team Phoenix')
  })
})

describe('startSession', () => {
  it('sets sessionStarted and records startedAt timestamp', () => {
    const before = Date.now()
    useGameStore.getState().startSession()
    const state = useGameStore.getState()
    expect(state.sessionStarted).toBe(true)
    expect(state.startedAt).toBeGreaterThanOrEqual(before)
  })
})

describe('submitAnswer', () => {
  beforeEach(() => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    useGameStore.getState().startSession()
  })

  it('returns true and advances puzzle index on correct multi_select', () => {
    const correct = useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'restore_payments', 'customer_balance_visibility']
    )
    expect(correct).toBe(true)
    expect(useGameStore.getState().currentPuzzleIndex).toBe(1)
  })

  it('returns false and does not advance on incorrect answer', () => {
    const correct = useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'dark_mode_ui', 'mobile_icons']
    )
    expect(correct).toBe(false)
    expect(useGameStore.getState().currentPuzzleIndex).toBe(0)
  })

  it('logs attempt regardless of correctness', () => {
    useGameStore.getState().submitAnswer('puzzle_broken_backlog', ['a', 'b', 'c'])
    const state = useGameStore.getState()
    expect(state.puzzleStates[0].attempts).toHaveLength(1)
    expect(state.puzzleStates[0].attempts[0].correct).toBe(false)
  })

  it('marks puzzle complete on correct answer', () => {
    useGameStore.getState().submitAnswer(
      'puzzle_broken_backlog',
      ['restore_login', 'restore_payments', 'customer_balance_visibility']
    )
    expect(useGameStore.getState().puzzleStates[0].completed).toBe(true)
  })

  it('sets sessionComplete after the final puzzle', () => {
    // Advance through puzzles 1-5
    useGameStore.getState().submitAnswer('puzzle_broken_backlog', ['restore_login', 'restore_payments', 'customer_balance_visibility'])
    useGameStore.getState().submitAnswer('puzzle_dependency_maze', ['auth_service', 'account_service', 'payment_service', 'customer_portal'])
    useGameStore.getState().submitAnswer('puzzle_feedback_cipher', ['signal_login_still_failing', 'signal_payments_not_holding'])
    useGameStore.getState().submitAnswer('puzzle_wip_trap', 2)
    useGameStore.getState().submitAnswer('puzzle_quality_vault', ['artifact_auth_patch', 'artifact_payment_api', 'artifact_account_sync'])
    expect(useGameStore.getState().sessionComplete).toBe(false)

    // Final puzzle
    useGameStore.getState().submitAnswer('puzzle_restore_system', ['artifact_customer_portal', 'artifact_notifications', 'artifact_audit_logger'])
    expect(useGameStore.getState().sessionComplete).toBe(true)
  })
})

describe('revealHint', () => {
  it('increments hintsRevealed for the correct puzzle', () => {
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    expect(useGameStore.getState().puzzleStates[0].hintsRevealed).toBe(1)
  })

  it('does not exceed the number of available hints', () => {
    // puzzle_broken_backlog has 3 hints
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog')
    useGameStore.getState().revealHint('puzzle_broken_backlog') // 4th call — should cap at 3
    expect(useGameStore.getState().puzzleStates[0].hintsRevealed).toBe(3)
  })
})

describe('reset', () => {
  it('restores initial state', () => {
    useGameStore.getState().initSession('Chris', 'Team Phoenix')
    useGameStore.getState().startSession()
    useGameStore.getState().reset()
    const state = useGameStore.getState()
    expect(state.playerName).toBe('')
    expect(state.sessionStarted).toBe(false)
    expect(state.currentPuzzleIndex).toBe(0)
    expect(state.puzzleStates[0].attempts).toHaveLength(0)
  })
})
