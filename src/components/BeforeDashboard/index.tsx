import Link from 'next/link'
export default function BeforeDashboard() {
  return (
    <section style={{ padding: '24px 0' }}>
      <h1>LocalSky</h1>
      <p>Manage published places, review cameras, and configure your local weather experience.</p>
      <p>
        <Link href="/">Open LocalSky ↗</Link> ·{' '}
        <Link href="/admin/collections/locations">Locations</Link> ·{' '}
        <Link href="/admin/collections/cameras">Cameras</Link>
      </p>
      <p>
        Explore US locations and videos are added automatically during first administrator setup.
        Email delivery and automated camera discovery remain disabled.
      </p>
    </section>
  )
}
