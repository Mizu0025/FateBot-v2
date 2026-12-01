import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { envSchema } from './env';

describe('env validation (Zod)', () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
        vi.resetModules();
        process.env = { ...originalEnv };
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    const clearEnvKeys = () => {
        ['SERVER', 'CHANNEL', 'NICK', 'TRIGGER_WORD', 'PORT', 'TLS'].forEach((key) => {
            delete process.env[key as keyof typeof process.env];
        });
    };

    it('applies defaults when variables are missing', () => {
        clearEnvKeys();
        const data = envSchema.parse({});
        expect(data).toMatchObject({
            SERVER: 'address',
            PORT: 6667,
            TLS: false,
        });
    });

    it('accepts explicit values and validates types', () => {
        process.env.SERVER = 'my-server';
        process.env.PORT = '7000';
        process.env.TLS = 'true';

        const data = envSchema.parse(process.env);
        expect(data).toMatchObject({
            SERVER: 'my-server',
            PORT: 7000,
            TLS: true,
        });
    });

    it('rejects invalid types', () => {
        process.env.PORT = 'not-a-number';
        expect(() => envSchema.parse(process.env)).toThrow();
    });

    it('handles TLS default logic correctly', () => {
        // Test default case (port 6667 -> TLS false)
        clearEnvKeys();
        let data = envSchema.parse({});
        expect(data.TLS).toBe(false);

        // Test port 6697 -> TLS true
        process.env.PORT = '6697';
        data = envSchema.parse({});
        expect(data.TLS).toBe(true);
    });
});
