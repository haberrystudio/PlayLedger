import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from '../app.controller';
import { AppService } from '../app.service';
import { OutboxService } from '../common/outbox/outbox.service';
import { PrismaService } from '../database/prisma.service';
import { buildCorsOptions } from './cors.config';
import { resolveCorsOrigins } from './env.config';

describe('CORS configuration', () => {
  describe('resolveCorsOrigins', () => {
    it('always includes the production frontend origin', () => {
      const origins = resolveCorsOrigins({ NODE_ENV: 'production' });
      expect(origins).toEqual(['https://playledger.haberrystudio.com']);
    });

    it('includes local frontend dev origins outside production', () => {
      const origins = resolveCorsOrigins({ NODE_ENV: 'development' });
      expect(origins).toEqual([
        'https://playledger.haberrystudio.com',
        'http://localhost:3000',
        'http://127.0.0.1:3000',
      ]);
    });

    it('normalizes trailing slashes, deduplicates, and ignores invalid entries', () => {
      const origins = resolveCorsOrigins({
        NODE_ENV: 'production',
        CORS_ORIGINS:
          'https://playledger.haberrystudio.com/, https://staging.haberrystudio.com/app, invalid-url, ftp://files.example.com',
        FRONTEND_URL: 'https://playledger.haberrystudio.com/',
      });
      expect(origins).toEqual([
        'https://playledger.haberrystudio.com',
        'https://staging.haberrystudio.com',
      ]);
    });
  });

  describe('NestJS HTTP CORS middleware', () => {
    let app: INestApplication;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [AppController],
        providers: [
          AppService,
          { provide: PrismaService, useValue: { getPoolHealth: () => ({ connected: true }) } },
          { provide: OutboxService, useValue: { getBacklogStats: async () => ({ pending: 0 }) } },
        ],
      }).compile();

      app = moduleRef.createNestApplication();
      app.enableCors(buildCorsOptions(resolveCorsOrigins({ NODE_ENV: 'production' })));
      await app.init();
    });

    afterAll(async () => {
      await app.close();
    });

    it('allows requests from https://playledger.haberrystudio.com', async () => {
      const res = await request(app.getHttpServer())
        .get('/')
        .set('Origin', 'https://playledger.haberrystudio.com')
        .expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(
        'https://playledger.haberrystudio.com',
      );
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('handles preflight OPTIONS requests from the frontend origin', async () => {
      const res = await request(app.getHttpServer())
        .options('/')
        .set('Origin', 'https://playledger.haberrystudio.com')
        .set('Access-Control-Request-Method', 'POST')
        .set(
          'Access-Control-Request-Headers',
          'authorization,content-type,x-operation-id,x-request-id,idempotency-key',
        )
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBe(
        'https://playledger.haberrystudio.com',
      );
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-methods']).toContain('POST');
      expect(res.headers['access-control-allow-headers']).toContain('Authorization');
    });

    it('does not grant CORS headers to untrusted origins', async () => {
      const res = await request(app.getHttpServer())
        .get('/')
        .set('Origin', 'https://untrusted.example.com')
        .expect(200);

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('allows requests without an Origin header', async () => {
      const res = await request(app.getHttpServer()).get('/').expect(200);
      expect(res.text).toBe('Hello World!');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
