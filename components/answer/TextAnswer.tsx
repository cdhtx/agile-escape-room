'use client'
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface TextAnswerProps {
  onSubmit: (answer: string) => void
}

export function TextAnswer({ onSubmit }: TextAnswerProps) {
  const [value, setValue] = useState('')
  return (
    <div className="flex gap-2">
      <Input
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && value.trim() && onSubmit(value.trim())}
        placeholder="Enter your answer..."
        className="bg-game-surface border-game-border text-white font-mono placeholder:text-game-muted"
      />
      <Button
        onClick={() => value.trim() && onSubmit(value.trim())}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono"
      >
        SUBMIT
      </Button>
    </div>
  )
}
