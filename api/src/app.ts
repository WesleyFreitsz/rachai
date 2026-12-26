import { BadRequestException, type ExecutionContext, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { BillsModule } from './bills/bills.module.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { config } from './config.js';
import { DatabaseModule } from './db/database.js';

z.config(z.locales.pt());

const isRead = (context: ExecutionContext) => context.switchToHttp().getRequest<Request>().method === 'GET';

@Module({
  imports: [
    DatabaseModule,
    BillsModule,
    ThrottlerModule.forRoot({
      throttlers: [{ limit: 240, ttl: 60_000 }],
      skipIf: isRead,
      errorMessage: 'Muita coisa de uma vez. Espere um pouco e tente de novo.',
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
    forceCloseConnections: true,
  });
  app.setGlobalPrefix('api');
  app.set('trust proxy', config.trustedProxies);
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '32kb' });
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new BadRequestException([...new Set(issues.map(({ message }) => message))].join(' ')),
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter());
  app.enableShutdownHooks();
  return app;
}
