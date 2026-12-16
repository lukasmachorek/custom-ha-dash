import { createApp } from './app.js';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const { app, bridge } = await createApp({ config });

  await bridge.start();
  await app.listen({ host: config.host, port: config.port });

  app.log.info(
    {
      host: config.host,
      port: config.port,
      demoMode: config.demoMode,
      haUrl: config.haUrl,
      dataDir: config.dataDir,
    },
    'Home Dashboard server started',
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Shutting down gracefully...');
    try {
      await app.close();
      await bridge.stop();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
