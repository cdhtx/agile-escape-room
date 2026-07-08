'use client'
import { useGameStore } from '@/lib/store'
import { Button } from '@/components/ui/button'

interface HintPanelProps {
  puzzleId: string
  hints: string[]
  hintsRevealed: number
}

export function HintPanel({ puzzleId, hints, hintsRevealed }: HintPanelProps) {
  const revealHint = useGameStore(s => s.revealHint)
  const canReveal = hintsRevealed < hints.length
  const revealed = hints.slice(0, hintsRevealed)

  return (
    <div className="space-y-3">
      {revealed.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-mono text-game-muted uppercase tracking-widest">
            Hints Used ({hintsRevealed}/{hints.length})
          </h3>
          {revealed.map((hint, i) => (
            <div key={i} className="rounded border border-game-amber/30 bg-game-amber/5 p-3">
              <p className="text-sm text-game-amber">
                <span className="font-mono text-xs mr-2">HINT {i + 1}:</span>
                {hint}
              </p>
            </div>
          ))}
        </div>
      )}
      {canReveal && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => revealHint(puzzleId)}
          className="border-game-border text-game-muted hover:text-game-amber hover:border-game-amber text-xs font-mono"
        >
          REQUEST HINT ({hints.length - hintsRevealed} remaining)
        </Button>
      )}
    </div>
  )
}
