'use client'
import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import type { Option } from '@/types'

interface MultiSelectAnswerProps {
  options: Option[]
  requiredCount: number
  onSubmit: (answer: string[]) => void
}

export function MultiSelectAnswer({ options, requiredCount, onSubmit }: MultiSelectAnswerProps) {
  const [selected, setSelected] = useState<string[]>([])

  const toggle = (id: string) => {
    setSelected(prev =>
      prev.includes(id)
        ? prev.filter(s => s !== id)
        : prev.length < requiredCount
        ? [...prev, id]
        : prev
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-xs font-mono text-game-muted">
        SELECT {requiredCount} — {selected.length}/{requiredCount} chosen
      </p>
      <div className="space-y-2">
        {options.map(opt => (
          <label
            key={opt.id}
            className={`flex items-center gap-3 rounded border p-3 cursor-pointer transition-colors ${
              selected.includes(opt.id)
                ? 'border-game-teal bg-game-teal/10'
                : 'border-game-border hover:border-game-muted'
            }`}
          >
            <Checkbox
              checked={selected.includes(opt.id)}
              onCheckedChange={() => toggle(opt.id)}
              className="border-game-border data-[state=checked]:bg-game-teal data-[state=checked]:border-game-teal"
            />
            <span className="text-sm text-gray-200">{opt.label}</span>
          </label>
        ))}
      </div>
      <Button
        onClick={() => onSubmit(selected)}
        disabled={selected.length !== requiredCount}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT SELECTION
      </Button>
    </div>
  )
}
