import { version } from '../../../package.json'

export default function AboutContent({ about }: { about?: string | null }) {
  return (
    <>
      <p>Version {version}</p>
      <div className="prose-content">{about}</div>
      <p>
        Weather:{' '}
        <a href="https://www.weather.gov/documentation/services-web-api">
          NOAA / National Weather Service
        </a>
        . The next two hours use <a href="https://open-meteo.com/">Open-Meteo</a> model forecasts in
        15-minute intervals, with approximate precipitation timing. Camera sources appear next to
        each player. No camera footage is used to measure weather.
      </p>
      <p>
        Radar imagery: <a href="https://radar.weather.gov/">NOAA / NWS</a>, with{' '}
        <a href="https://mesonet.agron.iastate.edu/">Iowa Environmental Mesonet</a> as a backup for
        the contiguous US. Radar playback shows recent observations. Basemap:{' '}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
      </p>
    </>
  )
}
