import { APIError } from 'payload'
import { adminField } from '@/lib/localsky/access'
import { youtubeID } from '@/lib/localsky/validation'
import { text, date, select, location, privateText, base } from './helpers'

export const Candidates = base('camera-candidates', [
  text('name', true),
  location(),
  {
    name: 'videoID',
    type: 'text',
    index: true,
    required: true,
    hooks: { beforeValidate: [({ value }) => youtubeID(value) || value] },
    validate: (value: unknown) =>
      Boolean(youtubeID(value)) || 'Enter a valid YouTube video ID or HTTPS URL.',
  },
  { name: 'submittedBy', type: 'relationship', relationTo: 'users', access: { read: adminField } },
  {
    name: 'sharedCamera',
    type: 'relationship',
    relationTo: 'cameras',
    admin: { readOnly: true },
  },
  text('channelID'),
  text('sourceURL'),
  text('attribution'),
  privateText('rightsNotes'),
  { name: 'matchReasons', type: 'textarea' },
  { name: 'providerMetadata', type: 'json' },
  date('metadataExpiresAt'),
  select('review', ['pending', 'approved', 'rejected'], 'pending'),
  privateText('reviewNotes'),
])

Candidates.indexes = [{ fields: ['location', 'videoID'], unique: true }]

Candidates.admin = {
  ...Candidates.admin,
  defaultColumns: ['name', 'location', 'review', 'submittedBy', 'createdAt'],
  description:
    'User videos are private until approved here. Approval adds the video to shared cameras. Review the location, attribution, and rights before approval.',
}
Candidates.hooks = {
  beforeChange: [
    async ({ data, originalDoc, req }) => {
      const candidate = { ...originalDoc, ...data }
      const locationID =
        typeof candidate.location === 'string' ? candidate.location : candidate.location?.id
      const previousLocationID =
        typeof originalDoc?.location === 'string' ? originalDoc.location : originalDoc?.location?.id
      if (
        originalDoc?.review === 'approved' &&
        (candidate.videoID !== originalDoc.videoID || locationID !== previousLocationID)
      )
        throw new APIError(
          'Return this candidate to pending before changing its video or location.',
          400,
        )
      const existing = await req.payload.find({
        collection: 'cameras',
        where: {
          and: [{ videoID: { equals: candidate.videoID } }, { location: { equals: locationID } }],
        },
        limit: 1,
        depth: 0,
        req,
        overrideAccess: true,
      })
      const camera = existing.docs[0]
      if (candidate.review === 'approved') {
        const changes = {
          name: candidate.name,
          location: locationID,
          videoID: candidate.videoID,
          sourceURL: candidate.sourceURL || `https://www.youtube.com/watch?v=${candidate.videoID}`,
          attribution: candidate.attribution || camera?.attribution || candidate.name,
          rightsNotes: candidate.rightsNotes || camera?.rightsNotes,
          approval: 'approved' as const,
          enabled: true,
        }
        const shared = camera
          ? await req.payload.update({
              collection: 'cameras',
              id: camera.id,
              data: changes,
              req,
              overrideAccess: true,
            })
          : await req.payload.create({
              collection: 'cameras',
              data: changes,
              req,
              overrideAccess: true,
            })
        data.sharedCamera = shared.id
      } else if (originalDoc?.review === 'approved' && originalDoc.sharedCamera) {
        await req.payload.update({
          collection: 'cameras',
          id:
            typeof originalDoc.sharedCamera === 'string'
              ? originalDoc.sharedCamera
              : originalDoc.sharedCamera.id,
          data: { approval: candidate.review === 'rejected' ? 'rejected' : 'draft' },
          req,
          overrideAccess: true,
        })
      }
      return data
    },
  ],
}
