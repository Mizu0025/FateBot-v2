import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { envSchema } from './env';

describe('env validation (Zod)', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.resetModules();
        process.env = { ...originalEnv };
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it('applies defaults when variables are missing', () => {
        // Clear relevant env vars for test
        delete process.env.SERVER;
        delete process.env.CHANNEL;
        delete process.env.NICK;
        delete process.env.TRIGGER_WORD;
        delete process.env.PORT;
        delete process.env.TLS;

        const result = envSchema.safeParse({});
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.SERVER).toBe('address');
            expect(result.data.PORT).toBe(6667);
            expect(result.data.TLS).toBe(false);
        }
    });

    it('accepts explicit values and validates types', () => {
        process.env.SERVER = 'my-server';
        process.env.PORT = '7000';
        process.env.TLS = 'true';

        const result = envSchema.safeParse(process.env);
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.SERVER).toBe('my-server');
            expect(result.data.PORT).toBe(7000);
            expect(result.data.TLS).toBe(true);
        }
    });

    it('rejects invalid types', () => {
        process.env.PORT = 'not-a-number';
        const result = envSchema.safeParse(process.env);
        expect(result.success).toBe(false);
    });

    it('handles TLS default logic correctly', () => {
        // Test default case (port 6667 -> TLS false)
        delete process.env.PORT;
        delete process.env.TLS;
        let result = envSchema.safeParse({});
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.TLS).toBe(false);
        }

        // Test port 6697 -> TLS true
        process.env.PORT = '6697';
        result = envSchema.safeParse({});
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.TLS).toBe(true);
        }
    });
});
