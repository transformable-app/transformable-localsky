import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import sharp from 'sharp'
import path from 'path'
import { en } from '@payloadcms/translations/languages/en'
import { APIError, buildConfig, PayloadRequest } from 'payload'
import type { CollectionConfig } from 'payload'
import { fileURLToPath } from 'url'

import { FeedAutomations } from './collections/FeedAutomations'
import { AutomationHistory } from './collections/NotificationHistory'
import { Notifications } from './collections/Notifications'
import { DigestRuns } from './collections/DigestRuns'
import { Digests } from './collections/Digests'
import { ResultFeeds } from './collections/ResultFeeds'
import { RssFeeds } from './collections/RssFeeds'
import { Users } from './collections/Users'
import { Settings } from './Settings/config'
import { plugins } from './plugins'
import { defaultLexical } from '@/fields/defaultLexical'
import { getServerSideURL } from './utilities/getURL'
import { tasks } from './jobs'
import { getCurrentJobsBuildID, resetAllJobs, resetJobsForNewBuild } from './jobs/resetJobs'
import { recoverStuckJobs } from './jobs/recoverStuckJobs'
import { localSkyCollections, LocalSkySettings } from './collections/LocalSky'
import { adminOnly, canRunJobs, isAdmin } from './lib/localsky/access'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const jobsAutoRunEnabled = process.env.PAYLOAD_JOBS_AUTORUN === 'true'
const jobsAutoRunCron = process.env.PAYLOAD_JOBS_AUTORUN_CRON || '* * * * *'
const smtpURL = process.env.SMTP_URL
const smtpTransportOptions = (() => {
  if (!smtpURL) return undefined

  const url = new URL(smtpURL)
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : url.protocol === 'smtps:' ? 465 : 587,
    secure: url.protocol === 'smtps:',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    auth: {
      user: decodeURIComponent(url.username),
      pass: decodeURIComponent(url.password),
    },
  }
})()

export default buildConfig({
  admin: {
    avatar: {
      Component: '@/components/AdminAvatar',
    },
    meta: {
      titleSuffix: ' — LocalSky',
      icons: {
        icon: [
          { url: '/favicon.ico', sizes: '32x32' },
          { url: '/favicon.svg', type: 'image/svg+xml' },
        ],
      },
    },
    components: {
      graphics: {
        Logo: '@/components/Admin/graphics/LocalSkyBrand#LocalSkyLogo',
        Icon: '@/components/Admin/graphics/LocalSkyBrand#LocalSkyIcon',
      },
      // The `BeforeLogin` component renders a message that you see while logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below.
      beforeLogin: ['@/components/BeforeLogin'],
      // The `BeforeDashboard` component renders the 'welcome' block that you see after logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below.
      beforeDashboard: ['@/components/BeforeDashboard'],
      logout: {
        Button: '@/components/Admin/NavLogoutVersion',
      },
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
    user: Users.slug,
    livePreview: {
      breakpoints: [
        {
          label: 'Mobile',
          name: 'mobile',
          width: 375,
          height: 667,
        },
        {
          label: 'Tablet',
          name: 'tablet',
          width: 768,
          height: 1024,
        },
        {
          label: 'Desktop',
          name: 'desktop',
          width: 1440,
          height: 900,
        },
      ],
    },
  },
  // This config helps us configure global or default features that the other editors can inherit
  editor: defaultLexical,
  db: mongooseAdapter({
    url: process.env.DATABASE_URL || '',
  }),
  email: smtpTransportOptions
    ? nodemailerAdapter({
        defaultFromAddress: process.env.SMTP_FROM ?? 'noreply@localhost',
        defaultFromName: process.env.SMTP_FROM_NAME ?? 'LocalSky',
        transportOptions: smtpTransportOptions,
        skipVerify: true,
      })
    : () => ({
        name: 'localsky-email-disabled',
        defaultFromAddress: 'noreply@localhost',
        defaultFromName: 'LocalSky',
        sendEmail: async () => {
          throw new Error('Configure SMTP_URL before sending LocalSky email.')
        },
      }),
  // Keep starter records readable by administrators during migration. No legacy endpoints or schedules run.
  collections: [
    ...localSkyCollections,
    Users,
    ...[
      RssFeeds,
      FeedAutomations,
      Notifications,
      AutomationHistory,
      Digests,
      DigestRuns,
      ResultFeeds,
    ].map((collection) => ({
      ...collection,
      defaultPopulate: undefined,
      forceSelect: undefined,
      endpoints: [],
      admin: { ...collection.admin, hidden: true },
      access: { create: adminOnly, read: adminOnly, update: adminOnly, delete: adminOnly },
    })),
  ],
  csrf: [getServerSideURL()],
  cors: [getServerSideURL(), 'https://payloadcms.3twenty9.com'].filter(
    (url): url is string => Boolean(url) && typeof url === 'string',
  ),
  folders: {
    browseByFolder: false,
  },
  i18n: {
    translations: {
      en: {
        ...en.translations,
        general: { ...en.translations.general },
      },
    },
  },
  globals: [
    {
      slug: 'localsky-jobs-state',
      admin: { hidden: true },
      access: { read: adminOnly, update: adminOnly },
      fields: [{ name: 'stats', type: 'json' }],
    },
    LocalSkySettings,
    {
      ...Settings,
      access: { read: adminOnly, update: adminOnly },
      admin: { ...Settings.admin, hidden: true },
    },
  ],
  plugins,
  secret: process.env.PAYLOAD_SECRET,
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  endpoints: [
    {
      path: '/jobs/reset',
      method: 'post',
      handler: async (req) => {
        if (!isAdmin(req.user)) {
          throw new APIError('Unauthorized', 401)
        }

        await resetAllJobs({
          buildID: getCurrentJobsBuildID(),
          payload: req.payload,
          reason: 'manual-reset',
          req,
        })

        return Response.json({ ok: true })
      },
    },
    {
      path: '/jobs/run',
      method: 'get',
      handler: async (req) => {
        if (!canRunJobs(req)) throw new APIError('Unauthorized', 401)

        const queue = typeof req.query.queue === 'string' ? req.query.queue : undefined
        const allQueues = queue ? false : req.query.allQueues !== 'false'
        const parsedLimit = Number(req.query.limit)

        const reset = await resetJobsForNewBuild({
          payload: req.payload,
          req,
        })
        await recoverStuckJobs(req.payload, req)
        const schedule =
          req.query.disableScheduling === 'true'
            ? null
            : await req.payload.jobs.handleSchedules({
                allQueues,
                queue,
                req,
              })
        const run = await req.payload.jobs.run({
          allQueues,
          overrideAccess: true,
          queue,
          req,
          silent: req.query.silent === 'true',
          ...(!Number.isNaN(parsedLimit) ? { limit: parsedLimit } : {}),
        })

        return Response.json({ ok: true, reset, run, schedule })
      },
    },
  ],
  jobs: {
    enableConcurrencyControl: true,
    access: {
      run: ({ req }: { req: PayloadRequest }): boolean => canRunJobs(req),
    },
    autoRun: jobsAutoRunEnabled
      ? [
          {
            allQueues: true,
            cron: jobsAutoRunCron,
          },
        ]
      : undefined,
    jobsCollectionOverrides: ({ defaultJobsCollection }): CollectionConfig => ({
      ...defaultJobsCollection,
      access: {
        ...defaultJobsCollection.access,
        admin: adminOnly,
        read: adminOnly,
      },
      admin: {
        ...defaultJobsCollection.admin,
        group: 'System',
        hidden: false,
      },
    }),
    // The preserved RSS starter tasks remain unscheduled; LocalSky alert workers run each minute.
    tasks: tasks.map((task) => ({
      ...task,
      schedule: task.slug.startsWith('localsky-') ? task.schedule : undefined,
    })),
  },
})
