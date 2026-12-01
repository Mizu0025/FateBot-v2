import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import WebSocket from 'ws';
import { COMFYUI_CONFIG } from '../config/constants.js';
import { logger } from '../config/logger.js';
import { minimalWorkflowData } from '../test-utils.js';
import { SystemError } from '../types/errors.js';
import { ComfyUIClient } from './comfyui-client.js';

// Mock dependencies
vi.mock('ws');
vi.mock('uuid', () => ({ v4: () => 'test-client-id' }));
vi.mock('../config/constants', () => ({
    COMFYUI_CONFIG: {
        ADDRESS: 'localhost',
        PORT: '8188',
    },
}));
vi.mock('../config/logger');

describe('ComfyUIClient', () => {
    let client: ComfyUIClient;
    let mockFetch: Mock;

    beforeEach(() => {
        vi.clearAllMocks();
        // Reset COMFYUI_CONFIG.ADDRESS to a valid value before each test
        COMFYUI_CONFIG.ADDRESS = 'localhost';
        // Generous defaults so the connect/image timeout paths are only hit by
        // the dedicated timeout tests (P0-1) — not accidentally by the others.
        COMFYUI_CONFIG.WS_CONNECT_TIMEOUT_MS = 10_000;
        COMFYUI_CONFIG.WS_IMAGE_TIMEOUT_MS = 10_000;
        client = new ComfyUIClient();
        mockFetch = vi.fn();
        global.fetch = mockFetch as unknown as typeof fetch;
    });

    describe('queuePrompt', () => {
        it('should successfully queue a prompt and return prompt_id', async () => {
            // Arrange
            const mockPromptId = 'test-prompt-id';
            mockFetch.mockResolvedValue({
                ok: true,
                json: vi.fn().mockResolvedValue({ prompt_id: mockPromptId }),
            });
            const prompt = minimalWorkflowData();

            // Act
            const result = await client.queuePrompt(prompt);

            // Assert
            expect(result).toBe(mockPromptId);
            expect(mockFetch).toHaveBeenCalledWith(
                `http://localhost:8188/prompt`,
                expect.objectContaining({
                    method: 'POST',
                    body: JSON.stringify({ prompt, client_id: 'test-client-id' }),
                }),
            );
            expect(logger.info).toHaveBeenCalledWith(`Prompt queued successfully with ID: ${mockPromptId}`);
        });

        it('should throw error if comfyui_config.address is invalid', async () => {
            // Arrange
            COMFYUI_CONFIG.ADDRESS = '';
            const prompt = minimalWorkflowData();

            // Act
            // Assert
            await expect(client.queuePrompt(prompt)).rejects.toThrow(SystemError);
            await expect(client.queuePrompt(prompt)).rejects.toThrow('ComfyUI server address not configured.');
            expect(logger.error).toHaveBeenCalledWith('ComfyUI server address is not configured.');
        });

        it('should throw error if response.ok is false', async () => {
            // Arrange
            mockFetch.mockResolvedValue({
                ok: false,
                status: 500,
                text: vi.fn().mockResolvedValue('Internal Server Error'),
            });
            const prompt = minimalWorkflowData();

            // Act
            // Assert
            await expect(client.queuePrompt(prompt)).rejects.toThrow(SystemError);
            await expect(client.queuePrompt(prompt)).rejects.toThrow('ComfyUI backend returned status 500');
            expect(logger.error).toHaveBeenCalledWith('ComfyUI Error (500): Internal Server Error');
        });

        it('should throw error if fetch throws (Network error)', async () => {
            // Arrange
            mockFetch.mockRejectedValue(new Error('Network error'));
            const prompt = minimalWorkflowData();

            // Act
            // Assert
            await expect(client.queuePrompt(prompt)).rejects.toThrow(SystemError);
            await expect(client.queuePrompt(prompt)).rejects.toThrow('Failed to queue prompt: Network error');
            expect(logger.error).toHaveBeenCalledWith('Error queuing prompt:', expect.any(Error));
        });

        it('should throw error if response.json() fails', async () => {
            // Arrange
            mockFetch.mockResolvedValue({
                ok: true,
                json: vi.fn().mockRejectedValue(new Error('Invalid JSON')),
            });
            const prompt = minimalWorkflowData();

            // Act
            // Assert
            await expect(client.queuePrompt(prompt)).rejects.toThrow(SystemError);
            await expect(client.queuePrompt(prompt)).rejects.toThrow('Failed to queue prompt: Invalid JSON');
            expect(logger.error).toHaveBeenCalledWith('Error queuing prompt:', expect.any(Error));
        });
    });

    describe('connectWebSocket', () => {
        it('should successfully connect to WebSocket', async () => {
            // Arrange
            const mockWs = {
                on: vi.fn((event, callback) => {
                    if (event === 'open') {
                        setImmediate(() => callback());
                    }
                }),
            };
            (WebSocket as unknown as Mock).mockImplementation(function () {
                return mockWs;
            });

            // Act
            const ws = await client.connectWebSocket();

            // Assert
            expect(ws).toBe(mockWs);
            expect(WebSocket).toHaveBeenCalledWith(`ws://localhost:8188/ws?clientId=test-client-id`);
            expect(logger.info).toHaveBeenCalledWith(`Connected to ComfyUI WebSocket at localhost`);
        });

        it('should throw error if WebSocket constructor fails', async () => {
            // Arrange
            (WebSocket as unknown as Mock).mockImplementation(function () {
                throw new Error('Constructor Failed');
            });

            // Act
            // Assert
            await expect(client.connectWebSocket()).rejects.toThrow(SystemError);
            await expect(client.connectWebSocket()).rejects.toThrow(
                'Could not connect to ComfyUI server. Is it running?',
            );
            expect(logger.error).toHaveBeenCalledWith('Error connecting to ComfyUI server:', expect.any(Error));
        });

        it('should throw error if WebSocket emits an error event during connection', async () => {
            // Arrange
            const mockWs = {
                on: vi.fn((event, callback) => {
                    if (event === 'error') {
                        // Simulate async error event
                        setImmediate(() => callback(new Error('Connection error')));
                    }
                }),
            };
            // Vitest: mockReturnValue is not constructible under `new` — use a
            // function implementation that returns the instance instead.
            (WebSocket as unknown as Mock).mockImplementation(function () {
                return mockWs;
            });

            // Act
            // Assert
            await expect(client.connectWebSocket()).rejects.toThrow(SystemError);
            await expect(client.connectWebSocket()).rejects.toThrow('WebSocket connection error: Connection error');
            expect(logger.error).toHaveBeenCalledWith('WebSocket connection error:', expect.any(Error));
        });

        it('should reject with SystemError if the socket never opens (connect timeout)', async () => {
            // Arrange — a socket that accepts the connection but never fires
            // `open`. A short connect timeout is required to settle (P0-1).
            COMFYUI_CONFIG.WS_CONNECT_TIMEOUT_MS = 30;
            const mockWs = {
                on: vi.fn(), // no events ever fire
                off: vi.fn(),
                close: vi.fn(),
            };
            (WebSocket as unknown as Mock).mockImplementation(function () {
                return mockWs;
            });

            // Act / Assert — must reject promptly, not hang.
            await expect(client.connectWebSocket()).rejects.toThrow(SystemError);
            expect(mockWs.close).toHaveBeenCalled();
        });
    });

    describe('getImagesFromWebSocket', () => {
        it('should successfully retrieve images from WebSocket', async () => {
            // Arrange
            const mockPromptId = 'test-id';
            const mockImageData = Buffer.from('fake-image-data');
            // ComfyUI binary format has an 8-byte header
            const mockBinaryMessage = Buffer.concat([Buffer.alloc(8), mockImageData]);

            const mockWs = {
                on: vi.fn((event, callback) => {
                    if (event === 'message') {
                        // 1. Start execution
                        setImmediate(() =>
                            callback(
                                Buffer.from(
                                    JSON.stringify({
                                        type: 'executing',
                                        data: { prompt_id: mockPromptId, node: 'SaveImageWebsocket' },
                                    }),
                                ),
                            ),
                        );

                        // 2. Send image data
                        setImmediate(() => callback(mockBinaryMessage));

                        // 3. Complete execution
                        setImmediate(() =>
                            callback(
                                Buffer.from(
                                    JSON.stringify({
                                        type: 'executing',
                                        data: { prompt_id: mockPromptId, node: null },
                                    }),
                                ),
                            ),
                        );
                    }
                }),
            };
            (client as unknown as { ws: WebSocket | null }).ws = mockWs as unknown as WebSocket;

            // Act
            const images = await client.getImagesFromWebSocket(mockPromptId);

            // Assert
            expect(images.has('SaveImageWebsocket')).toBe(true);
            const savedImages = images.get('SaveImageWebsocket');
            expect(savedImages).toHaveLength(1);
            expect(savedImages?.[0]).toEqual(mockImageData);
            expect(logger.info).toHaveBeenCalledWith(
                `Execution complete. Received 1 image(s) for prompt ${mockPromptId}`,
            );
        });

        it('should throw error if websocket nonexistant', async () => {
            // Arrange
            // Act
            // Assert
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(SystemError);
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow('WebSocket not connected');
        });

        it('should throw error if message parsing fails (invalid JSON)', async () => {
            // Arrange
            const mockWs = {
                on: vi.fn((event, callback) => {
                    if (event === 'message') {
                        // Simulate async message event with invalid JSON
                        setImmediate(() => callback(Buffer.from('{invalid')));
                    }
                }),
            };
            (client as unknown as { ws: WebSocket | null }).ws = mockWs as unknown as WebSocket;

            // Assert
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(SystemError);
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(
                /Error processing WebSocket message:/,
            );
            expect(logger.error).toHaveBeenCalledWith('Error processing WebSocket message:', expect.any(Error));
        });

        it('should throw error if WebSocket emits an error event during image retrieval', async () => {
            // Arrange
            type MockWs = { on: (event: string, callback: (data: unknown) => void) => MockWs };
            let mockWs: MockWs;
            mockWs = {
                on: vi.fn((event: string, callback: (data: unknown) => void) => {
                    if (event === 'error') {
                        // Simulate async error event
                        setImmediate(() => callback(new Error('Retrieval error')));
                    }
                    return mockWs; // Usually .on returns the emitter
                }),
            };
            (client as unknown as { ws: WebSocket | null }).ws = mockWs as unknown as WebSocket;

            // Act
            // Assert
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(SystemError);
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow('WebSocket error: Retrieval error');
            expect(logger.error).toHaveBeenCalledWith('WebSocket error during image retrieval:', expect.any(Error));
        });

        it('should reject immediately if the socket closes while waiting for images', async () => {
            // Arrange — mid-job socket close used to hang until the 5-minute
            // timeout; it must now reject (P0-1).
            const mockWs = {
                on: vi.fn((event: string, callback: (data?: unknown) => void) => {
                    if (event === 'close') {
                        setImmediate(() => callback());
                    }
                }),
                off: vi.fn(),
            };
            (client as unknown as { ws: WebSocket | null }).ws = mockWs as unknown as WebSocket;

            // Act / Assert
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(SystemError);
            await expect(client.getImagesFromWebSocket('test-id')).rejects.toThrow(
                'WebSocket connection closed while waiting for images.',
            );
        });

        it('removes the message listener on resolve so a reused socket does not double-deliver frames', async () => {
            // Arrange — a socket that tracks its currently-registered `message`
            // handlers via on/off, so we can assert the previous generation's
            // listener is gone before the next one begins (P0-1).
            const handlers = new Set<(data: Buffer) => void>();
            const mockWs = {
                on: (event: string, cb: (data: Buffer) => void) => {
                    if (event === 'message') handlers.add(cb);
                },
                off: (event: string, cb: (data: Buffer) => void) => {
                    if (event === 'message') handlers.delete(cb);
                },
            };
            (client as unknown as { ws: WebSocket | null }).ws = mockWs as unknown as WebSocket;

            const feed = (frame: Buffer) => {
                for (const h of Array.from(handlers)) h(frame);
            };
            const start = (pid: string) =>
                feed(
                    Buffer.from(
                        JSON.stringify({ type: 'executing', data: { prompt_id: pid, node: 'SaveImageWebsocket' } }),
                    ),
                );
            const image = (pid: string, body: string) => {
                void pid;
                feed(Buffer.concat([Buffer.alloc(8), Buffer.from(body)]));
            };
            const done = (pid: string) =>
                feed(Buffer.from(JSON.stringify({ type: 'executing', data: { prompt_id: pid, node: null } })));

            // Generation 1
            const gen1 = client.getImagesFromWebSocket('gen-1');
            start('gen-1');
            image('gen-1', 'img1');
            done('gen-1');
            const images1 = await gen1;
            expect(images1.get('SaveImageWebsocket')).toHaveLength(1);
            // The key P0-1 property: gen-1's listener was removed on resolve.
            expect(handlers.size).toBe(0);

            // Generation 2 on the SAME socket — starts with a fresh single
            // handler, so its frames are delivered exactly once.
            const gen2 = client.getImagesFromWebSocket('gen-2');
            expect(handlers.size).toBe(1);
            start('gen-2');
            image('gen-2', 'img2');
            done('gen-2');
            const images2 = await gen2;

            // No duplicate / cross-delivered frames between the generations.
            expect(images2.get('SaveImageWebsocket')).toHaveLength(1);
            expect(images2.get('SaveImageWebsocket')?.[0]).toEqual(Buffer.from('img2'));
            expect(handlers.size).toBe(0);
        });
    });

    // Note: the old `unloadModels` tests were removed along with the method —
    // VRAM is now freed by stopping the ComfyUI user service (see
    // comfyui-service-manager.test.ts).
});
