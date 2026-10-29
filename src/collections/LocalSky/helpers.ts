import type { CollectionConfig, Field } from 'payload'
import { adminOnly, adminField, ownerOrAdmin, isAdmin } from '@/lib/localsky/access'
import { validPoint } from '@/lib/localsky/validation'

export const text = (name: string, required = false): Field => ({ name, type: 'text', required })
export const date = (name: string): Field => ({ name, type: 'date' })
export const select = (name: string, options: string[], defaultValue?: string): Field => ({
  name,
  type: 'select',
  options,
  defaultValue,
})
export const location = (name = 'location'): Field => ({
  name,
  type: 'relationship',
  relationTo: 'locations',
  required: true,
  index: true,
})
export const point = (name: string, required = false): Field => ({
  name,
  type: 'point',
  required,
  index: true,
  validate: (value) =>
    (value == null && !required) ||
    validPoint(value) ||
    'Use longitude (-180–180), latitude (-90–90).',
})
export const privateText = (name: string): Field => ({
  name,
  type: 'textarea',
  access: { read: adminField, create: adminField, update: adminField },
})
export const base = (slug: string, fields: Field[]): CollectionConfig => ({
  slug,
  // Preserve existing MongoDB records while exposing concise collection slugs.
  dbName: `localsky-${slug}`,
  admin: { group: 'LocalSky', useAsTitle: 'name' },
  access: { create: adminOnly, read: adminOnly, update: adminOnly, delete: adminOnly },
  fields,
  timestamps: true,
})
export const internal = (slug: string, fields: Field[]): CollectionConfig => ({
  ...base(slug, fields),
  admin: { group: 'LocalSky Operations', useAsTitle: undefined },
  access: { create: () => false, read: adminOnly, update: () => false, delete: adminOnly },
})
const owner: Field = {
  name: 'owner',
  type: 'relationship',
  relationTo: 'users',
  required: true,
  index: true,
  access: { update: adminField },
}
export const owned = (slug: string, fields: Field[], unique = false): CollectionConfig => ({
  ...base(slug, [{ ...owner, unique } as Field, ...fields]),
  admin: { group: 'LocalSky Accounts' },
  access: {
    create: ({ req }) => Boolean(req.user),
    read: ownerOrAdmin,
    update: ownerOrAdmin,
    delete: ownerOrAdmin,
  },
  hooks: {
    beforeValidate: [
      ({ data, req, operation }) => {
        if (data && req.user && !isAdmin(req.user) && operation === 'create')
          data.owner = req.user.id
        return data
      },
    ],
  },
})
