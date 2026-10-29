import { internal } from './helpers'

export const RateLimits = internal('rate-limits', [
  { name: 'key', type: 'text', unique: true, required: true },
  { name: 'expiresAt', type: 'date', required: true, index: true },
])
RateLimits.admin = { hidden: true }
