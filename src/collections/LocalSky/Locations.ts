import { type CollectionConfig } from 'payload'
import { adminOnly, adminField, isAdmin } from '@/lib/localsky/access'
import { visibleLocations } from '@/lib/localsky/personal-locations'
import { text, select, point, base } from './helpers'

export const Locations: CollectionConfig = {
  ...base('locations', [
    text('name', true),
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      maxLength: 100,
      hooks: {
        beforeValidate: [
          ({ value }) =>
            typeof value === 'string'
              ? value
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-|-$/g, '')
              : value,
        ],
      },
      validate: (value: unknown) =>
        (typeof value === 'string' &&
          /^[a-z0-9-]{1,100}$/.test(value) &&
          ![
            'widgets',
            'embed',
            'account',
            'login',
            'register',
            'forgot-password',
            'reset-password',
            'alerts',
            'about',
            'privacy',
            'terms',
            'confirm-email',
            'unsubscribe',
            'add-location',
          ].includes(value)) ||
        'Use a unique city-state slug, such as anchorage-alaska.',
    },
    text('state', true),
    select('region', [
      'Northeast',
      'Southeast',
      'Midwest',
      'Southwest',
      'West',
      'Alaska',
      'Hawaii',
    ]),
    point('coordinates', true),
    {
      name: 'timeZone',
      type: 'text',
      required: true,
      validate: (value: unknown) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: String(value) })
          return Boolean(value) || 'Time zone required.'
        } catch {
          return 'Use an IANA time zone.'
        }
      },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Pending approval', value: 'pending' },
        { label: 'Published / approved', value: 'published' },
        { label: 'Rejected', value: 'rejected' },
      ],
    },
    {
      name: 'personalUsers',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      index: true,
      access: { read: adminField, create: adminField, update: adminField },
      admin: { readOnly: true },
    },
    { name: 'geonamesID', type: 'number', index: true, admin: { readOnly: true } },
    {
      name: 'submittedBy',
      type: 'relationship',
      relationTo: 'users',
      access: { read: adminField },
      admin: { readOnly: true },
    },
    { name: 'submittedAt', type: 'date', admin: { readOnly: true } },
    { name: 'weatherVerifiedAt', type: 'date', admin: { readOnly: true } },
    {
      name: 'reviewNotes',
      type: 'textarea',
      access: { read: adminField, create: adminField, update: adminField },
    },
    { name: 'fallbackEligible', type: 'checkbox', defaultValue: false },
    { name: 'discoveryEnabled', type: 'checkbox', defaultValue: false },
    text('forecastZone'),
    text('countyZone'),
  ]),
  admin: {
    group: 'LocalSky',
    useAsTitle: 'name',
    defaultColumns: ['name', 'state', 'status', 'submittedAt', 'weatherVerifiedAt'],
    description:
      'Guest and account submissions arrive as Pending approval after weather verification. Set status to Published / approved to make a location public, or Rejected to decline it.',
  },
  access: {
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
    read: ({ req }) => (isAdmin(req.user) ? true : visibleLocations(req)),
  },
}
