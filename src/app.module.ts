import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { LlmModule } from './llm/llm.module.js';
import { AuthController } from './auth/auth.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Límite de peticiones por IP. Cada petición al agente cuesta dinero,
    // así que en producción nadie debe poder lanzar cientos seguidas.
    ThrottlerModule.forRoot([
      { name: 'minute', ttl: 60_000, limit: 10 }, // 10 por minuto
      { name: 'day', ttl: 86_400_000, limit: 100 }, // 100 al día
    ]),
    LlmModule,
  ],
  controllers: [AppController, AuthController],
  providers: [
    AppService,
    // APP_GUARD aplica el ThrottlerGuard a TODAS las rutas de la app
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
