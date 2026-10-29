import type { Access, AccessArgs, FieldAccess, PayloadRequest } from 'payload'

// Records created before LocalSky had no role. Preserve those existing administrators.
export const isAdmin = (user: PayloadRequest['user']): boolean =>
  Boolean(user && (user.role === 'Admin' || user.role == null))
export const adminOnly = ({ req }: Pick<AccessArgs, 'req'>): boolean => isAdmin(req.user)
export const adminField: FieldAccess = ({ req }) => isAdmin(req.user)
export const ownerOrAdmin: Access = ({ req }) =>
  isAdmin(req.user) ? true : req.user ? { owner: { equals: req.user.id } } : false
export const selfOrAdmin: Access = ({ req }) =>
  isAdmin(req.user) ? true : req.user ? { id: { equals: req.user.id } } : false
export const registrationContext = 'localskyValidatedRegistration'
export const canRunJobs = (req: PayloadRequest): boolean =>
  isAdmin(req.user) ||
  Boolean(
    process.env.CRON_SECRET &&
    req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`,
  )
