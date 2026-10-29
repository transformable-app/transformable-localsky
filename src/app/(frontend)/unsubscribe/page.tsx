import Link from 'next/link'
import StatusView from '@/components/LocalSky/StatusView'
import EmailAction from '@/components/LocalSky/EmailAction'
export const metadata = { title: 'Email preferences.' }
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token = '' } = await searchParams
  return (
    <StatusView title="Email preferences.">
      <p>Use the button to unsubscribe from LocalSky email alerts.</p>
      <EmailAction token={token} action="unsubscribe" label="Unsubscribe from email alerts" />
      <Link className="button" href="/?account=alerts">
        Open alert preferences
      </Link>
    </StatusView>
  )
}
