import { type GlobalConfig } from 'payload'
import { adminOnly } from '@/lib/localsky/access'

export const LocalSkySettings: GlobalConfig = {
  slug: 'localsky-settings',
  label: 'LocalSky Settings',
  admin: { group: 'LocalSky' },
  access: { read: () => true, update: adminOnly },
  fields: [
    { name: 'brandName', type: 'text', required: true, defaultValue: 'LocalSky' },
    {
      name: 'widgetsEnabled',
      label: 'Enable weather widgets',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'Enable the public widget builder, embeds, and weather refresh endpoint. LOCALSKY_WIDGETS_ENABLED=false overrides this setting.',
      },
    },
    { name: 'tagline', type: 'text', defaultValue: 'Your live weather & stream window.' },
    { name: 'nearbyRadiusMiles', type: 'number', min: 1, max: 150, defaultValue: 75 },
    { name: 'expandedRadiusMiles', type: 'number', min: 1, max: 300, defaultValue: 150 },
    { name: 'discoveryLimit', type: 'number', min: 1, max: 8, defaultValue: 8 },
    {
      name: 'emailNotice',
      type: 'textarea',
      defaultValue:
        'Email and ntfy alerts deliver official NWS alerts. Check weather.gov for emergency information.',
    },
    {
      name: 'about',
      type: 'textarea',
      defaultValue:
        'LocalSky brings local cameras and National Weather Service forecasts together. Camera imagery and weather measurements come from separate sources.',
    },
    {
      name: 'privacy',
      type: 'textarea',
      defaultValue:
        'Precise browser coordinates are used temporarily to find nearby published places. Saved places and preferences belong to your account. Email alerts require separate consent.',
    },
    {
      name: 'terms',
      type: 'textarea',
      defaultValue:
        'Camera availability varies. Weather information can be delayed or unavailable. Use official NWS sources for emergency instructions.',
    },
  ],
}
