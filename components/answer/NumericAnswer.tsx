'use client'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface NumericAnswerProps {
  onSubmit: (answer: number) => void
}

export function NumericAnswer({ onSubmit }: NumericAnswerProps) {
  const [value, setValue] = useState('')
  const parsed = parseFloat(value)
  const valid = !isNaN(parsed)

  return (
    <div className="flex gap-2">
      <Input
        type="number"
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && valid && onSubmit(parsed)}
        placeholder="Enter a number..."
        className="bg-game-surface border-game-border text-white font-mono placeholder:text-game-muted w-40"
      />
      <Button
        onClick={() => valid && onSubmit(parsed)}
        disabled={!valid}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT
      </Button>
    </div>
  )
}
