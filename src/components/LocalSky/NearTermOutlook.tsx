import { nearTermSummary, type NearTermForecast } from '@/lib/localsky/near-term'

export default function NearTermOutlook({
  forecast,
  timeZone,
  unit,
  loading,
}: {
  forecast: NearTermForecast | null
  timeZone: string
  unit: 'F' | 'C'
  loading: boolean
}) {
  const time = (value: string) =>
    new Date(value).toLocaleTimeString('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    })
  const amount = (mm: number) =>
    unit === 'F' ? `${(mm / 25.4).toFixed(3)} in` : `${mm.toFixed(2)} mm`
  const max = Math.max(1, ...(forecast?.periods.map((period) => period.precipitation) || []))
  return (
    <section className="card near-term" aria-labelledby="near-term-title">
      <div className="card-header">
        <h3 className="card-title" id="near-term-title">
          Next 2 hours
        </h3>
        <span className="small muted">15-minute intervals</span>
      </div>
      <div className="card-content">
        {forecast ? (
          <>
            <p className="near-term-summary">
              {nearTermSummary(forecast.periods, timeZone, Date.now())}
            </p>
            <p className="small muted">
              Precipitation per interval · {unit === 'F' ? 'inches' : 'millimeters'} · local time
            </p>
            <ol className="near-term-chart" aria-label="15-minute precipitation and conditions">
              {forecast.periods.map((period) => (
                <li key={period.endTime} className="near-term-period">
                  <strong className="small">{amount(period.precipitation)}</strong>
                  <div className="near-term-track" aria-hidden="true">
                    <span
                      style={{ height: `${Math.max(2, (period.precipitation / max) * 100)}%` }}
                      data-wet={period.precipitation > 0}
                    />
                  </div>
                  <span className="hour-time">{time(period.startTime)}</span>
                  <span className="small muted">{period.condition}</span>
                  <strong>
                    {Math.round(
                      unit === 'F' ? (period.temperature * 9) / 5 + 32 : period.temperature,
                    )}
                    °{unit}
                  </strong>
                  <span className="sr-only">
                    Interval ends {time(period.endTime)}; temperature and conditions at interval
                    end.
                  </span>
                </li>
              ))}
            </ol>
            <p className="small muted near-term-note">
              Approximate model forecast; timing may vary. Bars show precipitation over 15 minutes
              beginning at each label, including melted snow. The first and last intervals may
              extend beyond the two-hour window. Checked {time(forecast.retrievedAt)}.
            </p>
          </>
        ) : (
          <p className="muted">
            {loading
              ? 'Loading the next 2 hours…'
              : 'The next 2 hours are temporarily unavailable.'}
          </p>
        )}
        <p className="small muted">
          Forecast:{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
        </p>
      </div>
    </section>
  )
}
