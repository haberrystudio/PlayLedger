import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppConfigService } from './config/config.module';
import { WorkerModule } from './worker.module';
import { OutboxWorkerService } from './worker.service';

async function bootstrapWorker() {
  const logger = new Logger('PlayLedgerWorker');
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: ['log', 'warn', 'error'],
  });
  app.enableShutdownHooks();

  const worker = app.get(OutboxWorkerService);
  const config = app.get(AppConfigService);
  const runOnce = process.argv.includes('--once');
  let shuttingDown = false;

  const stop = async () => {
    shuttingDown = true;
    await app.close();
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());

  if (runOnce) {
    const stats = await worker.processBatch();
    logger.log(JSON.stringify({ event: 'worker.once.complete', ...stats }));
    await app.close();
    return;
  }

  logger.log(
    JSON.stringify({
      event: 'worker.started',
      pollMs: config.get('workerPollMs'),
      batchSize: config.get('workerBatchSize'),
    }),
  );

  while (!shuttingDown) {
    try {
      const stats = await worker.processBatch();
      if (stats.claimed > 0) {
        logger.log(JSON.stringify({ event: 'worker.batch', ...stats }));
      }
    } catch (err) {
      logger.error(
        JSON.stringify({
          event: 'worker.loop_error',
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    if (!shuttingDown) {
      await new Promise((r) => setTimeout(r, config.get('workerPollMs')));
    }
  }
}

bootstrapWorker().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
