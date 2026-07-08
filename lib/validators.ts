import type { Answer, AnswerType } from '@/types'

export interface ValidationResult {
  correct: boolean
}

export function validateAnswer(
  submitted: Answer,
  correct: Answer,
  type: AnswerType,
  acceptedAnswers?: string[],
  tolerance = 0
): ValidationResult {
  switch (type) {
    case 'text':
    case 'code_word':
      return validateText(submitted as string, correct as string, acceptedAnswers)
    case 'multi_select':
      return validateMultiSelect(submitted as string[], correct as string[])
    case 'ordered_sequence':
      return validateSequence(submitted as string[], correct as string[])
    case 'numeric':
      return validateNumeric(submitted as number, correct as number, tolerance)
    default:
      return { correct: false }
  }
}

function validateText(
  submitted: string,
  correct: string,
  acceptedAnswers?: string[]
): ValidationResult {
  const normalized = submitted.trim().toLowerCase()
  const answers = acceptedAnswers
    ? acceptedAnswers.map(a => a.trim().toLowerCase())
    : [correct.trim().toLowerCase()]
  return { correct: answers.includes(normalized) }
}

function validateMultiSelect(submitted: string[], correct: string[]): ValidationResult {
  if (submitted.length !== correct.length) return { correct: false }
  const submittedSet = new Set(submitted)
  return { correct: correct.every(item => submittedSet.has(item)) }
}

function validateSequence(submitted: string[], correct: string[]): ValidationResult {
  if (submitted.length !== correct.length) return { correct: false }
  return { correct: submitted.every((item, i) => item === correct[i]) }
}

function validateNumeric(submitted: number, correct: number, tolerance: number): ValidationResult {
  return { correct: Math.abs(submitted - correct) <= tolerance }
}
