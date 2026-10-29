import { APIError, type Field } from 'payload'
import { select, location, owned } from './helpers'
import { youtubeID } from '@/lib/localsky/validation'

export const Preferences = owned(
  'preferences',
  [
    {
      name: 'places',
      type: 'array',
      maxRows: 20,
      fields: [
        location(),
        { name: 'camera', type: 'relationship', relationTo: 'cameras' },
        {
          name: 'customVideoID',
          type: 'text',
          maxLength: 200,
          admin: { description: 'Your own YouTube video. Also submitted for shared review.' },
          hooks: { beforeValidate: [({ value }) => youtubeID(value) || value || null] },
          validate: (value: unknown) =>
            !value || Boolean(youtubeID(value)) || 'Enter a valid YouTube video ID or HTTPS URL.',
        },
      ],
    },
    { ...location('defaultLocation'), required: false } as Field,
    select('temperatureUnit', ['F', 'C'], 'F'),
    select('windUnit', ['mph', 'km/h'], 'mph'),
    select('appearance', ['weather', 'neutral'], 'weather'),
    { name: 'motion', type: 'checkbox', defaultValue: false },
  ],
  true,
)
Preferences.hooks!.beforeChange = [
  async ({ data, req, originalDoc }) => {
    const merged = { ...originalDoc, ...data }
    const places = merged.places || []
    const ids = places.map((p: { location: string | { id: string } }) =>
      typeof p.location === 'string' ? p.location : p.location.id,
    )
    if (new Set(ids).size !== ids.length)
      throw new APIError('Each saved place must be unique.', 400)
    if (
      merged.defaultLocation &&
      !ids.includes(
        typeof merged.defaultLocation === 'string'
          ? merged.defaultLocation
          : merged.defaultLocation.id,
      )
    )
      throw new APIError('Default location must be saved.', 400)
    for (const place of places) {
      await req.payload.findByID({
        collection: 'locations',
        id: typeof place.location === 'string' ? place.location : place.location.id,
        req,
        overrideAccess: false,
      })
      if (place.camera) {
        const camera = await req.payload.findByID({
          collection: 'cameras',
          id: typeof place.camera === 'string' ? place.camera : place.camera.id,
          req,
          overrideAccess: false,
          depth: 0,
        })
        if (
          (typeof camera.location === 'string' ? camera.location : camera.location.id) !==
          (typeof place.location === 'string' ? place.location : place.location.id)
        )
          throw new APIError('Preferred camera must belong to the saved place.', 400)
      }
    }
    for (const place of places) {
      if (!place.customVideoID) continue
      const videoID = youtubeID(place.customVideoID)
      if (!videoID) throw new APIError('Enter a valid YouTube video ID or HTTPS URL.', 400)
      place.customVideoID = videoID
      const existing = await req.payload.find({
        collection: 'camera-candidates',
        where: {
          and: [
            { videoID: { equals: videoID } },
            {
              location: {
                equals: typeof place.location === 'string' ? place.location : place.location.id,
              },
            },
          ],
        },
        limit: 1,
        depth: 0,
        // Internal queue write after owner/location validation. Viewers cannot access moderation.
        overrideAccess: true,
        req,
      })
      if (!existing.docs.length) {
        await req.payload.create({
          collection: 'camera-candidates',
          data: {
            name: `Community video ${videoID}`,
            location: typeof place.location === 'string' ? place.location : place.location.id,
            videoID,
            sourceURL: `https://www.youtube.com/watch?v=${videoID}`,
            submittedBy: typeof merged.owner === 'string' ? merged.owner : merged.owner.id,
            review: 'pending',
          },
          overrideAccess: true,
          req,
        })
      }
    }
    return data
  },
]
