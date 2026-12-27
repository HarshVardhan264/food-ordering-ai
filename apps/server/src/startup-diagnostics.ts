export type StartupStage = 'configuration' | 'database connection' | 'dataset seed' | 'server initialization';

// Never log exception messages, connection strings, configuration values, or stacks.
export function startupDiagnostic(stage: StartupStage, error: unknown): string {
  if (stage === 'configuration') return 'Startup failed during configuration. Check MONGODB_URI, JWT_SECRET, PORT, MCP_ALLOWED_HOSTS, MCP_ALLOWED_ORIGINS, Gemini settings and SEED_DATASET.';
  if (stage === 'database connection') {
    const info = error && typeof error === 'object' ? error as { name?: unknown; code?: unknown } : {};
    if (info.code === 18) return 'Startup failed while connecting to MongoDB: authentication was rejected. Check the database user and credentials in Render.';
    if (info.name === 'MongoServerSelectionError' || info.name === 'MongooseServerSelectionError') return 'Startup failed while connecting to MongoDB: no server could be selected. Check Atlas network access, cluster status and the connection string.';
    return 'Startup failed while connecting to MongoDB. Check Atlas network access, cluster status and the connection string.';
  }
  if (stage === 'dataset seed') return 'Startup failed during catalogue seeding. Check database permissions and the deployed dataset.';
  return 'Startup failed during server initialization. Check the server configuration and deployment logs.';
}

