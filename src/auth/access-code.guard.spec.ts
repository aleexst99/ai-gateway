import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AccessCodeGuard } from './access-code.guard.js';

describe('AccessCodeGuard', () => {
  const guard = new AccessCodeGuard({
    getOrThrow: () => 'codigo-bueno',
  } as unknown as ConfigService);

  const withCode = (code?: string) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ header: () => code }) }),
    }) as unknown as ExecutionContext;

  it('deja pasar con el código correcto', () => {
    expect(guard.canActivate(withCode('codigo-bueno'))).toBe(true);
  });

  it.each([['otro'], ['codigo-buen'], [''], [undefined]])(
    'rechaza el código %j',
    (code) => {
      expect(() => guard.canActivate(withCode(code))).toThrow(
        UnauthorizedException,
      );
    },
  );
});
