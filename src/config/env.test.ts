import { describe, expect, it, vi, beforeEach } from 'vitest';
import { envSchema } from './env';

describe('env schema and validation', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.resetModules();
        vi.restoreAllMocks();
        process.env = { ...originalEnv };
        delete process.env.SERVER;
        delete process.env.CHANNEL;
        delete process.env.NICK;
        delete process.env.TRIGGER_WORD;
        delete process.env.PORT;
        delete process.env.TLS;
        delete process.env.COMFYUI_ADDRESS;
        delete process.env.COMFYUI_PORT;
        delete process.env.COMFYUI_DOMAIN_PATH;
        delete process.env.COMFYUI_FOLDER_PATH;
        delete process.env.COMFYUI_WORKFLOW_PATH;
        delete process.env.MODEL_CONFIG_PATH;
        delete process.env.COMFYUI_UNIT_NAME;
        delete process.env.COMFYUI_IDLE_MINUTES;
        delete process.env.COMFYUI_START_TIMEOUT_SECONDS;
        delete process.env.COMFYUI_WS_CONNECT_TIMEOUT_MS;
        delete process.env.COMFYUI_WS_IMAGE_TIMEOUT_MS;
        delete process.env.GENERATION_MAX_RETRIES;
        delete process.env.GENERATION_RETRY_BASE_MS;
        delete process.env.GENERATION_VRAM_MIN_FREE_GIB;
        delete process.env.SASL_ACCOUNT;
        delete process.env.SASL_PASSWORD;
        delete process.env.LOG_LEVEL;
        delete process.env.LOG_TO_FILE;
        delete process.env.COMFYUI_START_POLL_INTERVAL_MS;
        
        process.env.NODE_ENV = 'test';
    });

    it('should validate with default values when process.env is empty', () => {
        const result = envSchema.safeParse({});
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.SERVER).toBe('address');
            expect(result.data.PORT).toBe(6667);
            expect(result.data.TLS).toBe(false);
        }
    });

    it('should handle custom values correctly', () => {
        process.env.SERVER = '127.0.0.1';
        process.env.PORT = '9999';
        process.env.TLS = 'true';
        
        const result = envSchema.safeParse(process.env);
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.SERVER).toBe('127.0.0.1');
            expect(result.data.PORT).toBe(9999);
            expect(result.data.TLS).toBe(true);
        }
    });

    it('should correctly preprocess TLS based on port', () => {
        // Case 1: TLS is not provided, but port is 6697 -> TLS should be true
        process.env.PORT = '6697';
        delete process.env.TLS;
        const result1 = envSchema.safeParse(process.env);
        expect(result1.success).toBe(true);
        if (result1.success) expect(result1.data.TLS).toBe(true);

        // Case 2: TLS is provided as 'true'
        process.env.TLS = 'true';
        const result2 = envSchema.safeParse(process.env);
        expect(result2.success).toBe(true);
        if (result2.success) expect(result2.data.TLS).toBe(true);

        // Case 3: TLS is provided as 'false'
        process.env.TLS = 'false';
        const result3 = envSchema.safeParse(process.env);
        expect(result3.success).toBe(true);
        if (result3.success) expect(result3.data.TLS).toBe(false);
    });

    it('should handle invalid numeric values', () => {
        process.env.PORT = 'not-a-number';
        const result = envSchema.safeParse(process.env);
        expect(result.success).toBe(false);
    });
});

describe('lazyEnv validation errors and success', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        vi.resetModules();
        vi.restoreAllMocks();
        process.env = { ...originalEnv };
        delete process.env.SERVER;
        delete process.env.PORT;
        process.env.NODE_ENV = 'test';
    });

    it('should populate _env and return it on successful first access', async () => {
        process.env.SERVER = 'test-server';
        
        const { default: lazyEnv } = await import('./env');
        const val = lazyEnv.SERVER;
        
        expect(val).toBe('test-server');
    });

    it('should return cached _env on subsequent access', async () => {
        process.env.SERVER = 'cached-server';
        
        const { default: lazyEnv } = await import('./env');
        
        // First access triggers validation and population of _env
        const val1 = lazyEnv.SERVER;
        expect(val1).toBe('cached-server');

        // Second access should hit line 55
        const val2 = lazyEnv.SERVER;
        expect(val2).toBe('cached-server');
    });

    it('should throw error in test mode when validation fails', async () => {
        process.env.NODE_ENV = 'test';
        process.env.PORT = 'not-a-number';
        
        const { default: lazyEnv } = await import('./env');
        
        await expect(async () => {
            const _ = lazyEnv.PORT;
        }).rejects.toThrow(/Invalid environment variables/);
    });

    it('should exit process in non-test mode when validation fails', async () => {
        process.env.NODE_ENV = 'production';
        process.env.PORT = 'not-a-number';
        
        const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code: any) => {
            throw new Error(`Process exited with code ${code}`);
        });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const { default: lazyEnv } = await import('./env');
        
        try {
            await (async () => {
                const _ = lazyEnv.PORT;
            })();
        } catch (e: any) {
            // expected error
        }

        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(errorSpy).toHaveBeenCalled();
        
        exitSpy.mockRestore();
        errorSpy.mockRestore();
    });
});
