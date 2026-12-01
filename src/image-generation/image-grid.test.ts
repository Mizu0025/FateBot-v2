import { join } from 'node:path';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { logger } from '../config/logger.js';
import { getDomainPath, getImageFilename } from './filename-utils.js';
import { ImageGrid } from './image-grid.js';

// Mock all dependencies
vi.mock('sharp');
vi.mock('path');
vi.mock('./filename-utils');
vi.mock('../config/logger');
vi.mock('../config/constants', () => ({
    COMFYUI_CONFIG: {
        FOLDER_PATH: '/mock/folder',
    },
}));

describe('ImageGrid', () => {
    const mockSharpInstance = {
        metadata: vi.fn(),
        toBuffer: vi.fn(),
        composite: vi.fn().mockReturnThis(),
        toFile: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        (sharp as unknown as Mock).mockReturnValue(mockSharpInstance);
        (join as Mock).mockImplementation((...args) => args.join('/'));
        (getImageFilename as Mock).mockReturnValue('promptid_0.webp');
        (getDomainPath as Mock).mockReturnValue('http://domain.com/promptid_0.webp');
        mockSharpInstance.metadata.mockResolvedValue({ width: 512, height: 512 });
        mockSharpInstance.toBuffer.mockResolvedValue(Buffer.from('data'));
        mockSharpInstance.toFile.mockResolvedValue(undefined);
    });

    describe('generateImageGrid', () => {
        const filepaths = [
            '/path/to/promptid_1.webp',
            '/path/to/promptid_2.webp',
            '/path/to/promptid_3.webp',
            '/path/to/promptid_4.webp',
        ];
        const promptId = 'promptid';

        it('openImages opens an image from a provided filepath', async () => {
            // Arrange
            // Act
            await ImageGrid.generateImageGrid([filepaths[0]], promptId);

            // Assert
            expect(sharp).toHaveBeenCalledWith(filepaths[0]);
        });

        it('getImageDimensions returns image dimensions', async () => {
            // Arrange
            // Act
            await ImageGrid.generateImageGrid([filepaths[0]], promptId);

            // Assert
            expect(mockSharpInstance.metadata).toHaveBeenCalled();
        });

        it('determineGridLayout returns cols and rows', async () => {
            // Arrange
            const paths = filepaths.slice(0, 4); // 4 images -> 2x2 grid

            // Act
            await ImageGrid.generateImageGrid(paths, promptId);

            // Assert
            // 2 cols * 512 width = 1024
            expect(sharp).toHaveBeenCalledWith(
                expect.objectContaining({
                    create: expect.objectContaining({ width: 1024, height: 1024 }),
                }),
            );
        });

        it('createBlankCanvas returns a sharp canvas output', async () => {
            // Arrange
            // Act
            const result = await ImageGrid.generateImageGrid([filepaths[0]], promptId);

            // Assert
            expect(sharp).toHaveBeenCalledWith(expect.objectContaining({ create: expect.any(Object) }));
            expect(result).toBe('http://domain.com/promptid_0.webp');
        });

        it('pasteImagesToGrid returns a grid composite', async () => {
            // Arrange
            // Act
            await ImageGrid.generateImageGrid(filepaths.slice(0, 2), promptId);

            // Assert
            expect(mockSharpInstance.composite).toHaveBeenCalledWith(
                expect.arrayContaining([
                    expect.objectContaining({ left: 0, top: 0 }),
                    expect.objectContaining({ left: 512, top: 0 }),
                ]),
            );
        });

        it('saveGrid saves images to a path', async () => {
            // Arrange
            // Act
            await ImageGrid.generateImageGrid([filepaths[0]], promptId);

            // Assert
            expect(mockSharpInstance.toFile).toHaveBeenCalledWith('/mock/folder/promptid_0.webp');
        });

        it('generateImageGrid returns a domainPath for the generated grid image', async () => {
            // Arrange
            // Act
            const result = await ImageGrid.generateImageGrid([filepaths[0]], promptId);

            // Assert
            expect(result).toBe('http://domain.com/promptid_0.webp');
            expect(logger.info).toHaveBeenCalledWith('Image grid generated and saved');
        });

        it('should throw error if filepaths is empty', async () => {
            // Arrange
            const emptyPaths: string[] = [];

            // Act
            // Assert
            await expect(ImageGrid.generateImageGrid(emptyPaths, promptId)).rejects.toThrow(
                'No filepaths provided for grid generation',
            );
        });

        it('names the grid after the promptId parameter, not after the first filename (P2-7)', async () => {
            // Arrange — the filepaths intentionally carry a *different* id prefix:
            // if generateImageGrid re-parsed the id from the first filename
            // (the old behavior) the grid would be saved as `otherid_0.webp`.
            const otherIdPaths = ['/path/to/otherid_1.webp', '/path/to/otherid_2.webp'];

            // Act
            await ImageGrid.generateImageGrid(otherIdPaths, 'realp');

            // Assert — the id passed in is what drives the grid filename.
            expect(getImageFilename).toHaveBeenCalledWith('realp', 0, 'webp');
        });
    });
});
