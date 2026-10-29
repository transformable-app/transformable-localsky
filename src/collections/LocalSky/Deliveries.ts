import { text, date, select, internal } from './helpers'

export const Deliveries = internal('email-deliveries', [
  { name: 'deliveryKey', type: 'text', required: true, unique: true, index: true },
  { name: 'owner', type: 'relationship', relationTo: 'users', required: true, index: true },
  { name: 'subscription', type: 'relationship', relationTo: 'alert-subscriptions' },
  { name: 'event', type: 'relationship', relationTo: 'alert-events' },
  { name: 'eventVersion', type: 'text' },
  { name: 'matchedLocations', type: 'relationship', relationTo: 'locations', hasMany: true },
  { name: 'channel', type: 'select', options: ['email', 'ntfy'], required: true, index: true },
  {
    name: 'target',
    type: 'text',
    access: { read: () => false, create: () => false, update: () => false },
  },
  select('status', ['pending', 'claimed', 'sent', 'failed', 'suppressed', 'uncertain'], 'pending'),
  { name: 'attempts', type: 'number', defaultValue: 0 },
  text('claimID'),
  date('claimedAt'),
  date('leaseExpiresAt'),
  date('sendStartedAt'),
  date('nextAttemptAt'),
  date('sentAt'),
  date('suppressedAt'),
  text('providerMessageID'),
  { name: 'lastError', type: 'textarea' },
])
