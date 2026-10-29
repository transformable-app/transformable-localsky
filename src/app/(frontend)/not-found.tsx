import Link from 'next/link'
import StatusView from '@/components/LocalSky/StatusView'
export default function NotFound() {
  return (
    <StatusView title="This view is unavailable.">
      <p>The place may have moved or is not published.</p>
      <Link className="button" href="/">
        Explore LocalSky
      </Link>
    </StatusView>
  )
}
