import { createHash, randomBytes } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import type { AlertSubscription } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const emailAddress = (value: string) => value.trim().toLowerCase()

export class AlertEmailError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

// These operations intentionally bypass access for server-controlled token and
// delivery fields. The caller already owns the subscription, or proves a token.
export async function requestAlertConfirmation(
  req: PayloadRequest,
  subscription: AlertSubscription,
  destination: string,
): Promise<string> {
  const address = emailAddress(destination)
  if (!subscription.emailEnabled || !subscription.emailConsentRevision)
    throw new AlertEmailError('Save your email alert preferences before confirming.')
  const key = hash(
    `alert-confirm:${subscription.id}:${address}:${subscription.emailConsentRevision}`,
  )
  const prior = await req.payload.find({
    collection: 'rate-limits',
    where: { key: { equals: key } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (prior.docs[0] && Date.parse(prior.docs[0].expiresAt) > Date.now())
    return 'Preferences saved. Please use the confirmation email already in your inbox.'
  if (prior.docs[0])
    await req.payload.delete({
      collection: 'rate-limits',
      id: prior.docs[0].id,
      overrideAccess: true,
      req,
    })
  const throttle = await req.payload.create({
    collection: 'rate-limits',
    data: { key, expiresAt: new Date(Date.now() + 600000).toISOString() },
    overrideAccess: true,
    req,
  })
  let tokenID: string | undefined
  try {
    const rawToken = randomBytes(32).toString('base64url')
    const token = await req.payload.create({
      collection: 'email-tokens',
      data: {
        tokenHash: hash(rawToken),
        subscription: subscription.id,
        purpose: 'confirm',
        destination: address,
        consentRevision: subscription.emailConsentRevision,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
      overrideAccess: true,
      req,
    })
    tokenID = token.id
    const url = `${getServerSideURL()}/confirm-email?token=${encodeURIComponent(rawToken)}`
    await req.payload.sendEmail({
      to: address,
      subject: 'Confirm your LocalSky weather alerts',
      text: `Confirm email alerts: ${url}\n\nThis link expires in 24 hours.`,
      html: `<p>Confirm email alerts for your LocalSky account.</p><p><a href="${url}">Confirm email alerts</a></p><p>This link expires in 24 hours.</p>`,
    })
    return 'Preferences saved. Check your account email to confirm alerts.'
  } catch (error) {
    // A failed send must not make a working confirmation impossible to request.
    await req.payload.delete({
      collection: 'rate-limits',
      id: throttle.id,
      overrideAccess: true,
      req,
    })
    if (tokenID)
      await req.payload.delete({
        collection: 'email-tokens',
        id: tokenID,
        overrideAccess: true,
        req,
      })
    throw error
  }
}

export async function consumeAlertEmailToken(
  req: PayloadRequest,
  rawToken: unknown,
  purpose: 'confirm' | 'unsubscribe',
): Promise<string> {
  if (typeof rawToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(rawToken))
    throw new AlertEmailError('This link is invalid or expired.')
  const found = await req.payload.find({
    collection: 'email-tokens',
    where: { tokenHash: { equals: hash(rawToken) } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const token = found.docs[0]
  if (
    !token ||
    token.purpose !== purpose ||
    token.usedAt ||
    Date.parse(token.expiresAt) <= Date.now()
  )
    throw new AlertEmailError('This link is invalid or expired.')
  const subscriptionID =
    typeof token.subscription === 'string' ? token.subscription : token.subscription.id
  const subscription = await req.payload.findByID({
    collection: 'alert-subscriptions',
    id: subscriptionID,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (purpose === 'confirm') {
    const ownerID =
      typeof subscription.owner === 'string' ? subscription.owner : subscription.owner.id
    const owner = await req.payload.findByID({
      collection: 'users',
      id: ownerID,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (
      !subscription.emailEnabled ||
      !token.destination ||
      emailAddress(owner.email) !== emailAddress(token.destination) ||
      !token.consentRevision ||
      token.consentRevision !== subscription.emailConsentRevision
    )
      throw new AlertEmailError(
        'This confirmation no longer matches your email settings. Request a new confirmation.',
      )
  }
  const usedAt = new Date().toISOString()
  // Adapter-level compare-and-set is intentional: Local API bulk updates find
  // records first and cannot atomically consume a single-use token.
  const claimed = await req.payload.db.updateOne({
    collection: 'email-tokens',
    where: {
      and: [
        { id: { equals: token.id } },
        { or: [{ usedAt: { exists: false } }, { usedAt: { equals: null } }] },
      ],
    },
    data: { usedAt },
    req,
  })
  if (!claimed) throw new AlertEmailError('This link has already been used.')
  try {
    if (purpose === 'confirm') {
      const updated = await req.payload.db.updateOne({
        collection: 'alert-subscriptions',
        where: {
          and: [
            { id: { equals: subscriptionID } },
            { emailEnabled: { equals: true } },
            { emailConsentRevision: { equals: token.consentRevision } },
          ],
        },
        data: {
          deliveryEmail: token.destination,
          deliveryStatus: 'confirmed',
          confirmedAt: usedAt,
          updatedAt: usedAt,
        },
        req,
      })
      if (!updated)
        throw new AlertEmailError('Your email settings changed. Request a new confirmation.')
    } else {
      // Unsubscribe is deliberately independent of preference timestamps and
      // consent revisions. Possession of an issued link can only disable mail.
      await req.payload.update({
        collection: 'alert-subscriptions',
        id: subscriptionID,
        data: { emailEnabled: false, deliveryStatus: 'suppressed', enabled: false },
        overrideAccess: true,
        req,
      })
    }
  } catch (error) {
    await req.payload.db.updateOne({
      collection: 'email-tokens',
      where: { and: [{ id: { equals: token.id } }, { usedAt: { equals: usedAt } }] },
      data: { usedAt: null },
      req,
    })
    throw error
  }
  return purpose === 'confirm' ? 'Email alerts confirmed.' : 'Email alerts unsubscribed.'
}
