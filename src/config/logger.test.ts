import { beforeEach, describe, expect, it, vi } from 'vitest';

// Shared mocks, hoisted so both the vi.mock factory and the tests below can
// reference the same instances (vi.clearAllMocks() keeps histories in sync).
const mocks = vi.hoisted(() => ({
    createLogger: undefined as ReturnType<typeof vi.fn> | undefined,
    winstonConsole: undefined as ReturnType<typeof vi.fn> | undefined,
    winstonFile: undefined as ReturnType<typeof vi.fn> | undefined,
}));

// Captures the printf handler logged from logger.ts
const captured = vi.hoisted(() => ({ printf: undefined as ((meta: Record<string, unknown>) => string) | undefined }));

vi.mock('winston', () => {
    mocks.createLogger = vi
        .fn()
        .mockImplementation(
            (config: { level?: string; transports?: unknown; exitOnError?: boolean; silent?: boolean }) => ({
                level: config.level,
                transports: config.transports,
                exitOnError: config.exitOnError,
                silent: config.silent,
                info: vi.fn(),
                error: vi.fn(),
                warn: vi.fn(),
                debug: vi.fn(),
            }),
        );
    mocks.winstonConsole = vi.fn();
    mocks.winstonFile = vi.fn();
    const format = {
        combine: vi.fn().mockReturnValue('{}'),
        colorize: vi.fn().mockReturnValue('{}'),
        timestamp: vi.fn().mockReturnValue('{}'),
        printf: vi.fn().mockImplementation((fn: (meta: Record<string, unknown>) => string) => {
            captured.printf = fn;
            return '';
        }),
        json: vi.fn().mockReturnValue('{}'),
        errors: vi.fn().mockReturnValue('{}'),
    };
    const transports = { Console: mocks.winstonConsole, File: mocks.winstonFile };
    const winstonMock = { createLogger: mocks.createLogger, transports, format };
    return { default: winstonMock, ...winstonMock };
});

describe('logger.ts', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();
        captured.printf = undefined;
        process.env.NODE_ENV = 'test';
    });

    it('should initialize with correct level and console transport when LOG_TO_FILE is true', async () => {
        vi.doMock('./env', () => ({
            default: {
                LOG_LEVEL: 'info',
                LOG_TO_FILE: true,
            },
        }));

        await import('./logger');

        expect(mocks.createLogger).toHaveBeenCalled();
        const createLoggerMock = mocks.createLogger as ReturnType<typeof vi.fn>;
        const config = createLoggerMock.mock.calls[0]?.[0];
        expect(config.level).toBe('info');
        expect(mocks.winstonConsole).toHaveBeenCalled();
        expect(mocks.winstonFile).toHaveBeenCalled();
    });

    it('should NOT add file transports when LOG_TO_FILE is false', async () => {
        vi.doMock('./env', () => ({
            default: {
                LOG_LEVEL: 'info',
                LOG_TO_FILE: false,
            },
        }));

        await import('./logger');

        expect(mocks.winstonConsole).toHaveBeenCalled();
        expect(mocks.winstonFile).not.toHaveBeenCalled();
    });

    it('should log initialization message when NODE_ENV is not test', async () => {
        vi.doMock('./env', () => ({
            default: {
                LOG_LEVEL: 'info',
                LOG_TO_FILE: true,
            },
        }));

        process.env.NODE_ENV = 'production';

        const { logger } = await import('./logger');
        expect(logger.info).toHaveBeenCalledWith(
            'Logger initialized',
            expect.objectContaining({
                logLevel: 'info',
                fileLogging: true,
            }),
        );
    });

    it('should cover the printf format logic', async () => {
        vi.doMock('./env', () => ({
            default: {
                LOG_LEVEL: 'info',
                LOG_TO_FILE: true,
            },
        }));

        await import('./logger');

        // Now captured.printf should be the function passed to winston.format.printf in logger.ts
        expect(captured.printf).toBeDefined();

        const printf = captured.printf as (meta: Record<string, unknown>) => string;

        // Call it with metadata to cover the 'if (Object.keys(meta).length > 0)' branch
        const resultWithMeta = printf({
            timestamp: '2023-01-01 00:00:00',
            level: 'info',
            message: 'hello',
            extra: 'data',
        });

        expect(resultWithMeta).toContain('hello');
        expect(resultWithMeta).toContain('{"extra":"data"}');

        // Call it without metadata to cover the other branch
        const resultWithoutMeta = printf({
            timestamp: '2023-01-01 00:00:00',
            level: 'info',
            message: 'hello',
        });

        expect(resultWithoutMeta).toContain('hello');
        expect(resultWithoutMeta).not.toContain('}');
    });
});
