import type { LocalskySetting } from '@/payload-types'
import AboutContent from './AboutContent'
import InfoModal from './InfoModal'

export default function SiteInfoModals({
  about,
  privacy,
  terms,
}: Pick<LocalskySetting, 'about' | 'privacy' | 'terms'>) {
  return (
    <>
      <InfoModal label="About & sources" title="About LocalSky">
        <AboutContent about={about} />
      </InfoModal>
      <InfoModal label="Privacy" title="Your privacy.">
        <div className="prose-content">{privacy}</div>
      </InfoModal>
      <InfoModal label="Terms" title="Using LocalSky.">
        <div className="prose-content">{terms}</div>
      </InfoModal>
    </>
  )
}
