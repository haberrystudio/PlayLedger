import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string; operationId?: string }>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error' };

    if (status >= 500) {
      this.logger.error(
        JSON.stringify({
          event: 'http.error',
          status,
          path: request.path,
          method: request.method,
          requestId: request.requestId ?? null,
          operationId: request.operationId ?? null,
          errorType: (exception as Error)?.name || 'Error',
        }),
      );
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.path,
      ...(request.requestId ? { requestId: request.requestId } : {}),
      ...(request.operationId ? { operationId: request.operationId } : {}),
      ...(typeof message === 'object' ? message : { message }),
    });
  }
}
