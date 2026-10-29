import { CloudSun } from 'lucide-react'
import './localsky-brand.css'

export default function LocalSkyBrand({ name = 'LocalSky' }: { name?: string }) {
  return (
    <span className="localsky-brand">
      <CloudSun aria-hidden size={26} />
      <span>{name}</span>
    </span>
  )
}
