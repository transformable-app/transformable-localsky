import { adminField } from '@/lib/localsky/access'
import { randomUUID } from 'node:crypto'
import { select, owned } from './helpers'
import { normalizeNtfyURL } from '@/lib/localsky/ntfy-url'

export const Subscriptions = owned('alert-subscriptions', [
  {
    name: 'locations',
    type: 'relationship',
    relationTo: 'locations',
    hasMany: true,
    required: true,
    maxRows: 20,
  },
  {
    name: 'events',
    type: 'select',
    hasMany: true,
    options: ['Warning', 'Watch', 'Advisory'],
    defaultValue: ['Warning'],
  },
  { name: 'enabled', type: 'checkbox', defaultValue: false },
  { name: 'emailEnabled', type: 'checkbox', defaultValue: false },
  { name: 'ntfyEnabled', type: 'checkbox', defaultValue: false },
  {
    name: 'ntfyURL',
    label: 'ntfy server/channel URL',
    type: 'text',
    maxLength: 2048,
    validate: (value: unknown) =>
      !value ||
      Boolean(normalizeNtfyURL(value)) ||
      'Enter a full ntfy URL, such as https://ntfy.sh/my-channel.',
    hooks: { beforeValidate: [({ value }) => (value ? normalizeNtfyURL(value) || value : value)] },
  },
  {
    name: 'ntfyTopic',
    type: 'text',
    admin: { hidden: true, readOnly: true },
    access: { create: () => false, update: () => false },
    maxLength: 64,
    validate: (value: unknown) =>
      value == null ||
      value === '' ||
      /^[A-Za-z0-9_-]{1,64}$/.test(String(value)) ||
      'Use a valid ntfy topic name.',
  },
  { name: 'deliveryEmail', type: 'email', access: { create: adminField, update: adminField } },
  {
    name: 'deliveryStatus',
    type: 'select',
    options: ['unconfirmed', 'confirmed', 'suppressed'],
    defaultValue: 'unconfirmed',
    access: { create: adminField, update: adminField },
  },
  { name: 'consentAt', type: 'date', access: { create: adminField, update: adminField } },
  { name: 'consentVersion', type: 'text', access: { create: adminField, update: adminField } },
  {
    name: 'emailConsentRevision',
    type: 'text',
    access: { create: adminField, update: adminField },
  },
  { name: 'confirmedAt', type: 'date', access: { create: adminField, update: adminField } },
  select('quietHours', ['none', 'overnight'], 'none'),
  { name: 'criticalBypass', type: 'checkbox', defaultValue: true },
])
Subscriptions.hooks!.beforeChange = [
  async ({ data, req, originalDoc }) => {
    // An explicit save of the new field completes the legacy topic migration,
    // including clearing the destination when the owner submits an empty URL.
    if (typeof data.ntfyURL === 'string') data.ntfyTopic = null
    // Legacy enabled is never a consent or channel switch.
    if (data.enabled) data.enabled = false
    const emailEnabled = data.emailEnabled ?? originalDoc?.emailEnabled ?? false
    if (!originalDoc?.emailConsentRevision || emailEnabled !== Boolean(originalDoc?.emailEnabled)) {
      data.emailConsentRevision = randomUUID()
      if (emailEnabled && !originalDoc?.emailEnabled) {
        data.consentAt = new Date().toISOString()
        data.consentVersion = '2026-10-19'
      }
    }
    // Confirmation and unsubscribe only change delivery state, so do not look
    // up private locations under an unauthenticated token request.
    const ids = (values: unknown[]) =>
      values.map((value) =>
        typeof value === 'string' ? value : String((value as { id: unknown }).id),
      )
    if (
      originalDoc &&
      (!data.locations ||
        JSON.stringify(ids(data.locations)) === JSON.stringify(ids(originalDoc.locations || [])))
    )
      return data
    const locations = data.locations || originalDoc?.locations || []
    for (const value of locations)
      await req.payload.findByID({
        collection: 'locations',
        id: typeof value === 'string' ? value : value.id,
        req,
        overrideAccess: false,
      })
    return data
  },
]
