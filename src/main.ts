import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // NestExpressApplication nos da acceso a los ajustes de Express (set, disable)
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // En producción la app corre detrás del proxy del hosting (Render…).
  // Sin esto, todas las peticiones parecen venir de la IP del proxy
  // y el rate limit trataría a todos los usuarios como uno solo.
  app.set('trust proxy', 1);

  // No anunciar que usamos Express (cabecera X-Powered-By)
  app.disable('x-powered-by');

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT', 3000);
  const corsOrigin = config.get<string>('CORS_ORIGIN', 'http://localhost:4200');

  app.enableCors({ origin: corsOrigin });

  await app.listen(port);
}

await bootstrap();
