import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/auth/verify (POST) acepta el código correcto', () => {
    return request(app.getHttpServer())
      .post('/auth/verify')
      .set('x-access-code', 'test-code')
      .expect(204);
  });

  it('/llm/agent/stream (POST) rechaza las peticiones sin código', () => {
    return request(app.getHttpServer())
      .post('/llm/agent/stream')
      .send({ messages: [{ role: 'user', content: 'hola' }] })
      .expect(401);
  });

  afterEach(async () => {
    await app.close();
  });
});
