import { renderDashboard } from '@/lib/localsky/dashboard'
export const dynamic = 'force-dynamic'
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return renderDashboard((await params).slug)
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return {
    title: (await params).slug
      .replace(/-\d+$/, '')
      .split('-')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' '),
  }
}
