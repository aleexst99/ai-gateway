import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/**
 * Deja pasar solo las peticiones que traen el código de acceso correcto
 * en la cabecera `x-access-code`.
 *
 * El ThrottlerGuard global se ejecuta antes que este guard, así que los
 * intentos con un código incorrecto también cuentan para el rate limit:
 * nadie puede probar miles de códigos.
 */
@Injectable()
export class AccessCodeGuard implements CanActivate {
  private readonly expectedHash: Buffer;

  constructor(configService: ConfigService) {
    // Sin código configurado la app no arranca (fail fast)
    this.expectedHash = this.hash(configService.getOrThrow<string>('ACCESS_CODE'));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const received = request.header('x-access-code') ?? '';

    // Comparamos los hashes (siempre del mismo tamaño) con timingSafeEqual,
    // que tarda lo mismo acierte o falle: el tiempo de respuesta no da pistas
    if (!timingSafeEqual(this.hash(received), this.expectedHash)) {
      throw new UnauthorizedException('Código de acceso incorrecto');
    }
    return true;
  }

  private hash(value: string): Buffer {
    return createHash('sha256').update(value).digest();
  }
}
