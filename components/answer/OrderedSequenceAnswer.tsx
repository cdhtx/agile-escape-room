'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Option } from '@/types'

interface OrderedSequenceAnswerProps {
  options: Option[]
  onSubmit: (answer: string[]) => void
}

export function OrderedSequenceAnswer({ options, onSubmit }: OrderedSequenceAnswerProps) {
  const [sequence, setSequence] = useState<string[]>([])

  const addToSequence = (id: string) => {
    if (!sequence.includes(id)) setSequence(prev => [...prev, id])
  }

  const removeFromSequence = (id: string) => {
    setSequence(prev => prev.filter(s => s !== id))
  }

  const getLabel = (id: string) => options.find(o => o.id === id)?.label ?? id

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-mono text-game-muted mb-2">CLICK TO BUILD YOUR ORDER:</p>
        <div className="flex flex-wrap gap-2">
          {options.map(opt => (
            <button
              key={opt.id}
              onClick={() => addToSequence(opt.id)}
              disabled={sequence.includes(opt.id)}
              className={`rounded border px-3 py-2 text-sm transition-colors ${
                sequence.includes(opt.id)
                  ? 'border-game-border text-game-muted opacity-40 cursor-not-allowed'
                  : 'border-game-border hover:border-game-teal hover:text-game-teal'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {sequence.length > 0 && (
        <div>
          <p className="text-xs font-mono text-game-muted mb-2">YOUR ORDER:</p>
          <ol className="space-y-1">
            {sequence.map((id, i) => (
              <li
                key={id}
                className="flex items-center gap-3 rounded border border-game-teal/30 bg-game-teal/5 px-3 py-2"
              >
                <span className="font-mono text-xs text-game-teal w-5">{i + 1}.</span>
                <span className="text-sm text-gray-200 flex-1">{getLabel(id)}</span>
                <button
                  onClick={() => removeFromSequence(id)}
                  className="text-xs text-game-muted hover:text-game-red font-mono"
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <Button
        onClick={() => onSubmit(sequence)}
        disabled={sequence.length !== options.length}
        className="bg-game-teal text-black hover:bg-game-teal/80 font-mono disabled:opacity-40"
      >
        SUBMIT ORDER
      </Button>
    </div>
  )
}
