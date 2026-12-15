import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDemoWorkspace } from '../services/seedData.js';
import { logger } from '../config/logger.js';

async function main() {
  await connectDatabase({ skipSeed: true });
  await seedDemoWorkspace({ forceReset: true });
  logger.info('Standalone seed completed successfully!');
  await disconnectDatabase();
}

main().catch((err) => {
  logger.error({ err }, 'Seed script failed');
  process.exit(1);
});
