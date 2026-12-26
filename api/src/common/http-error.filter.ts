import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { DrizzleQueryError } from 'drizzle-orm';
import type { Request, Response } from 'express';

const isClientError = (error: unknown): error is { status: number } =>
  error instanceof Error && 'status' in error && Number(error.status) >= 400 && Number(error.status) < 500;

function describe(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    return `banco respondeu ${(error.cause as { code?: string } | undefined)?.code ?? 'sem código'}`;
  }
  return error instanceof Error ? (error.stack ?? error.name) : 'erro desconhecido';
}

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const reply = (statusCode: number, message: string) =>
      response.status(statusCode).json({ statusCode, message });

    if (error instanceof HttpException) {
      reply(error.getStatus(), error.message);
    } else if (isClientError(error)) {
      reply(error.status, 'Não deu para entender o que foi enviado.');
    } else {
      const route = (request.route as { path?: string } | undefined)?.path ?? 'rota desconhecida';
      this.logger.error(`${request.method} ${route}: ${describe(error)}`);
      reply(500, 'Algo falhou do nosso lado. Tente de novo em instantes.');
    }
  }
}
