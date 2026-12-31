import { BadRequestException, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { BillsModule } from './bills/bills.module.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { config } from './config.js';
import { DatabaseModule } from './db/database.js';

z.config(z.locales.pt());

const MINUTE_MS = 60_000;
const OPENING_PATH = /^\/(example\/?)?$/i;

const isRead = ({ method }: Request) => method === 'GET' || method === 'HEAD';

const limitPerAddress = (limit: number, windowMs: number, skip: (request: Request) => boolean) =>
  rateLimit({
    limit,
    windowMs,
    skip,
    message: { statusCode: 429, message: 'Muita coisa de uma vez. Espere um pouco e tente de novo.' },
  });

@Module({ imports: [DatabaseModule, BillsModule] })
export class AppModule {}

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn'],
    forceCloseConnections: true,
  });
  app.setGlobalPrefix('api');
  app.set('trust proxy', config.trustedProxies);
  app.disable('x-powered-by');
  app.use(
    '/api/bills',
    limitPerAddress(240, MINUTE_MS, isRead),
    limitPerAddress(20, 60 * MINUTE_MS, (request) => isRead(request) || !OPENING_PATH.test(request.path)),
  );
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
