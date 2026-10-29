'use client'
import StatusView from '@/components/LocalSky/StatusView'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <StatusView title="This window is temporarily unavailable.">
      <p>LocalSky could not load this page. Please try again in a moment.</p>
      <button className="button" onClick={reset}>
        Try again
      </button>
    </StatusView>
  )
}
