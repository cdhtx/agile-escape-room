import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Agile Escape Room',
  description: 'The Bank AI Has Gone Rogue',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-game-bg text-white antialiased">
        {children}
      </body>
    </html>
  )
}
