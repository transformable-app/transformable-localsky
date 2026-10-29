import { type AccessResult, type CollectionConfig } from 'payload'
import { adminOnly, adminField, isAdmin } from '@/lib/localsky/access'
import { youtubeID } from '@/lib/localsky/validation'
import { text, date, select, location, point, privateText, base } from './helpers'

export const Cameras: CollectionConfig = {
  ...base('cameras', [
    text('name', true),
    location(),
    point('coordinates'),
    text('landmark'),
    text('region'),
    select('provider', ['youtube'], 'youtube'),
    {
      name: 'videoID',
      type: 'text',
      required: true,
      index: true,
      admin: { description: 'YouTube video ID or HTTPS watch/live URL; normalized on save.' },
      hooks: { beforeValidate: [({ value }) => youtubeID(value) || value] },
      validate: (value: unknown) =>
        Boolean(youtubeID(value)) || 'Enter a valid YouTube video ID or URL.',
    },
    text('channelID'),
    {
      name: 'sourceURL',
      type: 'text',
      validate: (value: unknown) =>
        !value || /^https:\/\//.test(String(value)) || 'Use an HTTPS source URL.',
    },
    text('attribution', true),
    privateText('rightsNotes'),
    select('approval', ['draft', 'approved', 'rejected', 'disabled'], 'draft'),
    select('availability', ['live', 'offline', 'ended', 'unavailable', 'unknown'], 'unknown'),
    { name: 'enabled', type: 'checkbox', defaultValue: true },
    { name: 'priority', type: 'number', defaultValue: 100, min: 0 },
    { name: 'reviewer', type: 'relationship', relationTo: 'users', access: { read: adminField } },
    date('reviewedAt'),
    date('checkedAt'),
    date('lastSuccessfulCheck'),
  ]),
  indexes: [{ fields: ['location', 'videoID'], unique: true }],
  access: {
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
    read: async ({ req }): Promise<AccessResult> => {
      if (isAdmin(req.user)) return true
      const places = await req.payload.find({
        collection: 'locations',
        limit: 0,
        pagination: false,
        select: { name: true },
        overrideAccess: false,
        req,
      })
      return {
        and: [
          { approval: { equals: 'approved' } },
          { enabled: { equals: true } },
          { location: { in: places.docs.map((p) => p.id) } },
        ],
      }
    },
  },
  hooks: {
    beforeChange: [
      ({ data, req }) => {
        if (data.approval === 'approved') {
          data.reviewedAt = new Date().toISOString()
          if (req.user) data.reviewer = req.user.id
        }
        return data
      },
    ],
  },
}
