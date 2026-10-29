import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../src/payload.config'

// Run once against each existing database after deploying the location-scoped schema.
const payload = await getPayload({ config })
try {
  for (const slug of ['cameras', 'camera-candidates'] as const) {
    const model = payload.db.collections[slug]
    // Create the replacement constraint before removing the old global constraint.
    await model.collection.createIndex({ location: 1, videoID: 1 }, { unique: true })
    for (const index of await model.collection.indexes()) {
      if (
        index.unique &&
        index.key.videoID === 1 &&
        Object.keys(index.key).length === 1 &&
        index.name
      ) {
        await model.collection.dropIndex(index.name)
        payload.logger.info(
          `${slug}: replaced global video uniqueness with location/video uniqueness`,
        )
      }
    }
  }
} finally {
  await payload.destroy()
}
