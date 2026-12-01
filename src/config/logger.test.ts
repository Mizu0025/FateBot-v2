import { describe, expect, it, vi, beforeEach } from 'vitest';

// We'll use a variable to capture the printf function
let capturedPrintf: any;

vi.mock('winston', () => ({
  default: {
    createLogger: vi.fn().mockImplementation((config) => ({
      level: config.level,
      transports: config.transports,
      exitOnError: config.exitOnError,
      silent: config.silent,
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    })),
    transports: {
      Console: vi.fn(),
      File: vi.fn(),
    },
    format: {
      combine: vi.fn().mockReturnValue({}),
      colorize: vi.fn().mockReturnValue({}),
      timestamp: vi.fn().mockReturnValue({}),
      printf: (fn: any) => {
        capturedPrintf = fn;
        return {};
      },
      json: vi.fn().mockReturnValue({}),
      errors: vi.fn().mockReturnValue({}),
    },
  },
  createLogger: vi.fn(),
  transports: {
    Console: vi.fn(),
    File: vi.fn(),
  },
  format: {
    combine: vi.fn().mockReturnValue({}),
    colorize: vi.fn().mockReturnValue({}),
    timestamp: vi.fn().mockReturnValue({}),
    printf: (fn: any) => {
      capturedPrintf = fn;
      return {};
    },
    json: vi.fn().mockReturnValue({}),
    errors: vi.fn().mockReturnValue({}),
  }
}));

describe('logger.ts', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    capturedPrintf = undefined;
    process.env.NODE_ENV = 'test';
  });

  it('should initialize with correct level and console transport when LOG_TO_FILE is true', async () => {
    vi.doMock('./env', () => ({
      default: {
        LOG_LEVEL: 'info',
        LOG_TO_FILE: true,
      },
    }));

    const { logger } = await import('./logger');
    const winston = (await import('winston')).default;

    expect(winston.createLogger).toHaveBeenCalled();
    const config = winston.createLogger.mock.calls[0][0];
    expect(config.level).toBe('info');
    expect(winston.transports.Console).toHaveBeenCalled();
    expect(winston.transports.File).toHaveBeenCalled();
  });

  it('should NOT add file transports when LOG_TO_FILE is false', async () => {
    vi.doMock('./env', () => ({
      default: {
        LOG_LEVEL: 'info',
        LOG_TO_FILE: false,
      },
    }));

    const { logger } = await import('./logger');
    const winston = (await import('winston')).default;

    expect(winston.transports.Console).toHaveBeenCalled();
    expect(winston.transports.File).not.toHaveBeenCalled();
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
      })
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
    
    // Now capturedPrintf should be the function passed to winston.format.printf in logger.ts
    expect(capturedPrintf).toBeDefined();
    
    // Call it with metadata to cover the 'if (Object.keys(meta).length > 0)' branch
    const resultWithMeta = capturedPrintf({
      timestamp: '2023-01-01 00:00:00',
      level: 'info',
      message: 'hello',
      extra: 'data'
    });
    
    expect(resultWithMeta).toContain('hello');
    expect(resultWithMeta).toContain('{"extra":"data"}');

    // Call it without metadata to cover the other branch
    const resultWithoutMeta = capturedPrintf({
      timestamp: '2023-01-01 00:00:00',
      level: 'info',
      message: 'hello'
    });
    
    expect(resultWithoutMeta).toContain('hello');
    expect(resultWithoutMeta).not.toContain('}');
  });
});
