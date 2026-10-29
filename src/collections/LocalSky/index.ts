import { Locations } from './Locations'
import { Cameras } from './Cameras'
import { Preferences } from './Preferences'
import { Subscriptions } from './Subscriptions'
import { Candidates } from './Candidates'
import { AlertEvents } from './AlertEvents'
import { Deliveries } from './Deliveries'
import { EmailTokens } from './EmailTokens'
import { RateLimits } from './RateLimits'
import { LocalSkySettings } from './LocalSkySettings'

export { LocalSkySettings }
export const localSkyCollections = [
  Locations,
  Cameras,
  Preferences,
  Subscriptions,
  Candidates,
  AlertEvents,
  Deliveries,
  EmailTokens,
  RateLimits,
]
