import mongoose from 'mongoose';

// Kubernetes sends SIGTERM before it removes a pod. Finish the open requests,
// close the database, then exit, so a rollout does not drop anyone's request.
export function setupGracefulShutdown(server, onClose = async () => {}) {
  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`Received ${signal}, shutting down`);
    setTimeout(() => process.exit(1), 25000).unref();
    server.close(async () => {
      try {
        await onClose();
        await mongoose.connection.close();
      } finally {
        process.exit(0);
      }
    });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
