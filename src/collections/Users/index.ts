import { APIError, type CollectionConfig } from 'payload'
import { getServerSideURL } from '@/utilities/getURL'
import { seedLocalSky } from '@/lib/localsky/seed'
import {
  adminOnly,
  adminField,
  isAdmin,
  registrationContext,
  selfOrAdmin,
} from '@/lib/localsky/access'

export const Users: CollectionConfig = {
  slug: 'users',
  access: {
    admin: adminOnly,
    create: ({ req }) => isAdmin(req.user) || req.context[registrationContext] === true,
    delete: adminOnly,
    read: selfOrAdmin,
    update: selfOrAdmin,
  },
  admin: { defaultColumns: ['name', 'email', 'role'], group: 'System', useAsTitle: 'email' },
  auth: {
    useAPIKey: false,
    tokenExpiration: 7 * 24 * 60 * 60,
    maxLoginAttempts: 5,
    lockTime: 600000,
    forgotPassword: {
      generateEmailHTML: ({ token } = {}) =>
        `<p>Reset your LocalSky password:</p><p><a href="${getServerSideURL()}/?account=reset-password&amp;token=${encodeURIComponent(token || '')}">Choose a new password</a></p><p>If you did not request this, ignore this email.</p>`,
    },
  },
  hooks: {
    afterChange: [
      async ({ doc, operation, req }) => {
        if (
          operation === 'create' &&
          doc.role === 'Admin' &&
          new URL(req.url || 'http://localhost').pathname.endsWith('/users/first-register')
        ) {
          const users = await req.payload.count({ collection: 'users', req, overrideAccess: true })
          if (users.totalDocs === 1) {
            // First-register is unauthenticated. Bootstrap within its transaction.
            await seedLocalSky(req.payload, req, true)
          }
        }
        return doc
      },
    ],
    beforeChange: [
      async ({ data, req, operation }) => {
        if (operation === 'create' && !isAdmin(req.user)) {
          if (req.context[registrationContext] === true) {
            const admins = await req.payload.count({
              collection: 'users',
              where: { or: [{ role: { equals: 'Admin' } }, { role: { exists: false } }] },
              req,
              overrideAccess: true,
            })
            if (!admins.totalDocs)
              throw new APIError('An administrator must set up LocalSky first.', 403)
            data.role = 'LocalSkyViewer'
          } else if (
            new URL(req.url || 'http://localhost').pathname.endsWith('/users/first-register')
          ) {
            // Payload permits first-register only while the users collection is empty.
            data.role = 'Admin'
          } else {
            throw new APIError('Use LocalSky registration.', 403)
          }
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', maxLength: 100 },
    {
      name: 'role',
      type: 'select',
      options: ['Admin', 'LocalSkyViewer'],
      defaultValue: 'LocalSkyViewer',
      saveToJWT: true,
      access: { create: adminField, update: adminField },
    },
  ],
  timestamps: true,
}
