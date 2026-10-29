import { adminOnly } from '@/lib/localsky/access'
import { date, select, internal } from './helpers'

export const EmailTokens = internal('email-tokens', [
  { name: 'tokenHash', type: 'text', unique: true, required: true, access: { read: () => false } },
  {
    name: 'subscription',
    type: 'relationship',
    relationTo: 'alert-subscriptions',
    required: true,
  },
  select('purpose', ['confirm', 'unsubscribe']),
  { name: 'destination', type: 'email' },
  { name: 'consentRevision', type: 'text' },
  { name: 'expiresAt', type: 'date', required: true, index: true },
  date('usedAt'),
])
EmailTokens.access = {
  create: () => false,
  read: () => false,
  update: () => false,
  delete: adminOnly,
}
EmailTokens.admin = { hidden: true }
