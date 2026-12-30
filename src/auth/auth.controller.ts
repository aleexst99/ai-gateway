import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AccessCodeGuard } from './access-code.guard.js';

@Controller('auth')
export class AuthController {
  /**
   * Comprueba el código de acceso sin llamar al modelo (no gasta tokens).
   * Si el guard deja pasar, el código es bueno: 204 sin cuerpo.
   * Si no, el guard responde 401.
   */
  @Post('verify')
  @HttpCode(204)
  @UseGuards(AccessCodeGuard)
  verify(): void {}
}
