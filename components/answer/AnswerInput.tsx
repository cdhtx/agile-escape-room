import type { Puzzle, Answer } from '@/types'
import { TextAnswer } from './TextAnswer'
import { MultiSelectAnswer } from './MultiSelectAnswer'
import { OrderedSequenceAnswer } from './OrderedSequenceAnswer'
import { NumericAnswer } from './NumericAnswer'

interface AnswerInputProps {
  puzzle: Puzzle
  onSubmit: (answer: Answer) => void
}

export function AnswerInput({ puzzle, onSubmit }: AnswerInputProps) {
  const { answerType, options = [], correctAnswer } = puzzle

  if (answerType === 'text' || answerType === 'code_word') {
    return <TextAnswer onSubmit={onSubmit as (a: string) => void} />
  }

  if (answerType === 'multi_select') {
    const requiredCount = (correctAnswer as string[]).length
    return (
      <MultiSelectAnswer
        options={options}
        requiredCount={requiredCount}
        onSubmit={onSubmit as (a: string[]) => void}
      />
    )
  }

  if (answerType === 'ordered_sequence') {
    return (
      <OrderedSequenceAnswer
        options={options}
        onSubmit={onSubmit as (a: string[]) => void}
      />
    )
  }

  if (answerType === 'numeric') {
    return <NumericAnswer onSubmit={onSubmit as (a: number) => void} />
  }

  return null
}
