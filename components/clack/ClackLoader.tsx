'use client'

import dynamic from 'next/dynamic'

// The editor depends on browser APIs (layout measurement, storage, audio), so it renders on the client only.
const ClackApp = dynamic(() => import('./ClackApp'), {
  ssr: false,
  loading: () => (
    <div className="clack-app clack-loading" data-theme="daylight">
      <p>Loading Clack…</p>
    </div>
  ),
})

export default function ClackLoader() {
  return <ClackApp />
}
