import { text, date, select, internal } from './helpers'

export const AlertEvents = internal('alert-events', [
  { name: 'sourceID', type: 'text', unique: true, required: true, index: true },
  text('event'),
  text('headline'),
  { name: 'description', type: 'textarea' },
  text('severity'),
  text('sourceURL'),
  text('updateVersion'),
  { name: 'references', type: 'json' },
  { name: 'geometry', type: 'json' },
  { name: 'affectedZones', type: 'json' },
  date('issuedAt'),
  date('expiresAt'),
  select('status', ['active', 'updated', 'cancelled', 'expired'], 'active'),
  { name: 'instructions', type: 'textarea' },
])
