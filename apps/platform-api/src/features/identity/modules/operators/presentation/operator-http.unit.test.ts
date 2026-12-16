import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import type { Config } from '../../../../../shared/config/environment';
import { DomainError } from '../../../../../shared/common/errors';
import type { OperatorService } from '../application/operator-service';
import { operatorCookieName, registerOperator } from './operator-http';

async function fixture(mode: 'development' | 'production', origin: string) {
  const http = Fastify();
  await http.register(cookie);
  const session = vi.fn(async () => ({ audience: 'operator' }));
  const config = { NODE_ENV: mode, ADMIN_ORIGIN: origin } as Config;
  registerOperator(http, config, { session } as unknown as OperatorService, () => 1000);
  const credential = operatorCookieName(mode === 'production') + '=' + 'a'.repeat(64);
  const read = (original = true) => http.inject({
    url: '/v1/operator/session',
    headers: { cookie: credential, ...(original ? { 'x-aetheria-studio-read': 'original' } : {}) },
  });
  return { http, read, session };
}

it('checks every local Original image without consuming the operator budget', async () => {
  const { http, read, session } = await fixture('development', 'http://127.0.0.1:3400');
  try {
    for (let i = 0; i < 125; i++) expect((await read()).statusCode).toBe(200);
    expect(session).toHaveBeenCalledTimes(125);
    session.mockRejectedValueOnce(new DomainError('UNAUTHENTICATED', 401, 'Revoked'));
    expect((await read()).statusCode).toBe(401);
    for (let i = 0; i < 59; i++) expect((await read(false)).statusCode).toBe(200);
    expect((await read(false)).statusCode).toBe(429);
    expect((await read()).statusCode).toBe(200);
  } finally {
    await http.close();
  }
});

it.each([
  ['production', 'https://127.0.0.1:3400'],
  ['development', 'https://admin.example.org'],
] as const)('retains the session limit for %s at %s', async (mode, origin) => {
  const { http, read } = await fixture(mode, origin);
  try {
    for (let i = 0; i < 60; i++) expect((await read()).statusCode).toBe(200);
    expect((await read()).statusCode).toBe(429);
  } finally {
    await http.close();
  }
});
