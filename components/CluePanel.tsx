import type { Clue } from '@/types'

interface CluePanelProps {
  clues: Clue[]
}

export function CluePanel({ clues }: CluePanelProps) {
  const visible = clues.filter(c => c.initiallyVisible)
  if (visible.length === 0) return null

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-mono text-game-muted uppercase tracking-widest">
        Available Clues
      </h3>
      {visible.map(clue => (
        <div key={clue.id} className="rounded border border-game-border bg-game-surface p-4">
          <p className="text-xs font-mono text-game-amber mb-2 uppercase tracking-wide">
            {clue.title}
          </p>
          <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans leading-relaxed">
            {clue.content}
          </pre>
        </div>
      ))}
    </div>
  )
}
