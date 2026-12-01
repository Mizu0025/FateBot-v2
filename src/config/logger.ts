import { join } from 'node:path';
import winston from 'winston';
import type { z } from 'zod';
import env from './env';

// Use validatedEnv because env.ts handles the process exit on validation failure.
const validatedEnv = env as unknown as z.infer<import('./env').envSchema>;

// Read log-level / file-logging from the validated environment (single source
// of truth, P1-5) instead of direct `process.env` reads.
const { LOG_LEVEL, LOG_TO_FILE } = validatedEnv;

// Define custom log format for console (colorized and readable)
const consoleFormat = winston.format.combine(
    winston.format.colorize(),
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
        let msg = `${timestamp} [${level}]: ${message}`;
        // Add metadata if present
        if (Object.keys(meta).length > 0) {
            msg += ` ${JSON.stringify(meta)}`;
        }
        return msg;
    }),
);

// Define format for file logging (JSON for structured logs)
const fileFormat = winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
);

// Create transports array
const transports: winston.transport[] = [
    // Always log to console
    new winston.transports.Console({
        format: consoleFormat,
    }),
];

// Optionally add file logging
if (LOG_TO_FILE) {
    const logsDir = join(process.cwd(), 'logs');

    // Log all levels to combined.log
    transports.push(
        new winston.transports.File({
            filename: join(logsDir, 'combined.log'),
            format: fileFormat,
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        }),
    );

    // Log only errors to error.log
    transports.push(
        new winston.transports.File({
            filename: join(logsDir, 'error.log'),
            level: 'error',
            format: fileFormat,
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        }),
    );
}

// Create the logger instance
export const logger = winston.createLogger({
    level: LOG_LEVEL,
    transports,
    // Don't exit on handled exceptions
    exitOnError: false,
    silent: process.env.NODE_ENV === 'test',
});

// Log the logger configuration on startup, except during tests
if (process.env.NODE_ENV !== 'test') {
    logger.info('Logger initialized', {
        logLevel: LOG_LEVEL,
        fileLogging: LOG_TO_FILE,
    });
}
