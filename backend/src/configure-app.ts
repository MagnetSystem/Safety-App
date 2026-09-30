import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';

/** HTTP configuration shared by the server and its existing E2E harness. */
export function configureApplication(app: INestApplication): void {
  const isProduction = process.env.NODE_ENV === 'production';
  app.use(helmet());
  const instance = app.getHttpAdapter().getInstance?.();
  if (instance?.set) instance.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  app.useGlobalFilters(new AllExceptionsFilter(), new PrismaExceptionFilter());
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  app.enableCors({ origin: origins.length ? origins : !isProduction, credentials: true });
}
