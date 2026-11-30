import type { Metadata } from 'next'
import './clack.css'

export const metadata: Metadata = {
  title: 'Clack',
  description: 'A typewriter-style manuscript editor.',
}

export default function ClackLayout({ children }: { children: React.ReactNode }) {
  return children
}
