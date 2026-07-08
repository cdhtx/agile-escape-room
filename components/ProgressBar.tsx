import { Progress } from '@/components/ui/progress'

interface ProgressBarProps {
  current: number
  total: number
}

export function ProgressBar({ current, total }: ProgressBarProps) {
  const percent = Math.round((current / total) * 100)
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-game-muted font-mono">
        <span>PUZZLE {current} OF {total}</span>
        <span>{percent}%</span>
      </div>
      <Progress value={percent} className="h-1 bg-game-border [&>div]:bg-game-teal" />
    </div>
  )
}
