import type { FastifyInstance } from 'fastify';
import type { CapabilitiesDto } from '@recast/formats';
import type { AppContext } from '../app';

export function registerMetaRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/health', async (_req, reply) => {
    try {
      await ctx.db.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.get('/v1/capabilities', async (): Promise<CapabilitiesDto> => ({
    ...ctx.capabilities,
    maxUploadBytes: ctx.config.maxUploadBytes,
    fileTtlMinutes: ctx.config.fileTtlMinutes,
  }));
}
