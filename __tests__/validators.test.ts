import { describe, it, expect } from 'vitest'
import { validateAnswer } from '@/lib/validators'

describe('validateAnswer — text', () => {
  it('returns true for exact match', () => {
    expect(validateAnswer('restore', 'restore', 'text')).toEqual({ correct: true })
  })

  it('is case-insensitive', () => {
    expect(validateAnswer('RESTORE', 'restore', 'text')).toEqual({ correct: true })
  })

  it('trims whitespace', () => {
    expect(validateAnswer('  restore  ', 'restore', 'text')).toEqual({ correct: true })
  })

  it('returns false for wrong answer', () => {
    expect(validateAnswer('wrong', 'restore', 'text')).toEqual({ correct: false })
  })

  it('accepts any value in acceptedAnswers list', () => {
    expect(validateAnswer('bring it back', 'restore', 'text', ['restore', 'bring it back'])).toEqual({ correct: true })
  })
})

describe('validateAnswer — code_word', () => {
  it('behaves identically to text', () => {
    expect(validateAnswer('BANK42', 'bank42', 'code_word')).toEqual({ correct: true })
  })
})

describe('validateAnswer — multi_select', () => {
  it('returns true when sets match regardless of order', () => {
    expect(validateAnswer(
      ['b', 'a', 'c'],
      ['a', 'b', 'c'],
      'multi_select'
    )).toEqual({ correct: true })
  })

  it('returns false when lengths differ', () => {
    expect(validateAnswer(['a', 'b'], ['a', 'b', 'c'], 'multi_select')).toEqual({ correct: false })
  })

  it('returns false when items differ', () => {
    expect(validateAnswer(['a', 'b', 'x'], ['a', 'b', 'c'], 'multi_select')).toEqual({ correct: false })
  })
})

describe('validateAnswer — ordered_sequence', () => {
  it('returns true when order matches exactly', () => {
    expect(validateAnswer(
      ['auth', 'account', 'payment', 'portal'],
      ['auth', 'account', 'payment', 'portal'],
      'ordered_sequence'
    )).toEqual({ correct: true })
  })

  it('returns false when order differs', () => {
    expect(validateAnswer(
      ['account', 'auth', 'payment', 'portal'],
      ['auth', 'account', 'payment', 'portal'],
      'ordered_sequence'
    )).toEqual({ correct: false })
  })

  it('returns false when lengths differ', () => {
    expect(validateAnswer(['auth'], ['auth', 'account'], 'ordered_sequence')).toEqual({ correct: false })
  })
})

describe('validateAnswer — numeric', () => {
  it('returns true for exact numeric match', () => {
    expect(validateAnswer(2, 2, 'numeric')).toEqual({ correct: true })
  })

  it('returns false for wrong number', () => {
    expect(validateAnswer(3, 2, 'numeric')).toEqual({ correct: false })
  })

  it('returns true within tolerance', () => {
    expect(validateAnswer(2.1, 2, 'numeric', undefined, 0.5)).toEqual({ correct: true })
  })
})
