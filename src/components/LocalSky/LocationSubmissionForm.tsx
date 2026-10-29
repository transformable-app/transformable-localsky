'use client'
import { useState } from 'react'
import LocationSuggestions from './LocationSuggestions'

export default function LocationSubmissionForm() {
  const [query, setQuery] = useState('')
  return (
    <div className="location-submission">
      <div className="account-form">
        <label>
          City or ZIP code
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Lancaster, PA or 17601"
            minLength={2}
            maxLength={100}
          />
        </label>
      </div>
      <LocationSuggestions query={query} />
    </div>
  )
}
