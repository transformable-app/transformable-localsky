import Link from 'next/link'
import StatusView from '@/components/LocalSky/StatusView'
import EmailAction from '@/components/LocalSky/EmailAction'
export const metadata = { title: 'Confirm your email.' }
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token = '' } = await searchParams
  return (
    <StatusView title="Confirm your email.">
      <p>Confirm that you want LocalSky to email official National Weather Service alerts.</p>
      <EmailAction token={token} action="confirm-email" label="Confirm email alerts" />
      <Link className="button" href="/?account=alerts">
        Open alert preferences
      </Link>
    </StatusView>
  )
}
