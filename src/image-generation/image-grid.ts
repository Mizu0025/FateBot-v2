import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { COMFYUI_CONFIG } from '../config/constants.js';
import { logger } from '../config/logger.js';
import { getDomainPath, getImageFilename } from './filename-utils.js';

/**
 * Handles the creation of composite image grids (montages) from multiple individual images
 * using the Sharp image processing library.
 */
export class ImageGrid {
    /**
     * Opens all images from the provided filepaths using Sharp.
     * @param filepaths Array of absolute paths to images.
     * @returns Array of Sharp image instances.
     */
    private static async openImages(filepaths: string[]): Promise<Sharp[]> {
        return filepaths.map((filepath) => sharp(filepath));
    }

    /**
     * Retrieves the width and height of each image in the provided array.
     * @param images Array of Sharp image instances.
     * @returns An object containing arrays of widths and heights.
     */
    private static async getImageDimensions(images: Sharp[]): Promise<{ widths: number[]; heights: number[] }> {
        const dimensions = await Promise.all(images.map((img) => img.metadata()));
        const widths = dimensions.map((d) => d.width || 0);
        const heights = dimensions.map((d) => d.height || 0);
        return { widths, heights };
    }

    /**
     * Calculates the optimal number of columns and rows for a grid based on image count.
     * @param numImages Total number of images to place in the grid.
     * @returns An object with cols and rows.
     */
    private static determineGridLayout(numImages: number): { cols: number; rows: number } {
        const cols = Math.ceil(Math.sqrt(numImages));
        const rows = Math.ceil(numImages / cols);
        return { cols, rows };
    }

    /**
     * Initializes a transparent canvas of the appropriate size for the grid.
     * @param cols Number of columns.
     * @param rows Number of rows.
     * @param maxWidth Width of the widest image.
     * @param maxHeight Height of the tallest image.
     * @returns A Sharp instance representing the blank canvas.
     */
    private static createBlankCanvas(cols: number, rows: number, maxWidth: number, maxHeight: number): Sharp {
        const gridWidth = cols * maxWidth;
        const gridHeight = rows * maxHeight;
        return sharp({
            create: {
                width: gridWidth,
                height: gridHeight,
                channels: 4,
                background: { r: 255, g: 255, b: 255, alpha: 0 },
            },
        });
    }

    /**
     * Composes the individual images onto the blank grid canvas.
     * @param images Array of source images.
     * @param grid The blank canvas instance.
     * @param cols Grid column count.
     * @param maxWidth Target width for each cell.
     * @param maxHeight Target height for each cell.
     * @returns The Sharp instance containing the composed grid.
     */
    private static async pasteImagesToGrid(
        images: Sharp[],
        grid: Sharp,
        cols: number,
        maxWidth: number,
        maxHeight: number,
    ): Promise<Sharp> {
        const composites = [];

        for (let index = 0; index < images.length; index++) {
            const row = Math.floor(index / cols);
            const col = index % cols;
            const xOffset = col * maxWidth;
            const yOffset = row * maxHeight;

            composites.push({
                input: await images[index].toBuffer(),
                left: xOffset,
                top: yOffset,
            });
        }

        return grid.composite(composites);
    }

    /**
     * Saves the final grid image to the configured output folder.
     * @param grid The Sharp instance containing the final grid.
     * @param promptId The prompt ID for filename generation.
     * @returns The absolute path to the saved file.
     */
    private static async saveGrid(grid: Sharp, promptId: string): Promise<string> {
        const gridFilename = getImageFilename(promptId, 0, 'webp');
        const gridPath = join(COMFYUI_CONFIG.FOLDER_PATH, gridFilename);
        await grid.toFile(gridPath);
        return gridPath;
    }

    /**
     * Orchestrates the grid generation process from a list of local file paths.
     * @param filepaths Array of local image file paths.
     * @param promptId The ID of the prompt that generated these images (P2-7).
     *                  The caller — which already owns the prompt id — passes it
     *                  in, so the grid does not have to re-derive it from the
     *                  first filename and both sides share one source of truth.
     * @returns The public URL/domain path to the generated grid.
     * @throws Error if no filepaths are provided.
     */
    public static async generateImageGrid(filepaths: string[], promptId: string): Promise<string> {
        if (filepaths.length === 0) {
            throw new Error('No filepaths provided for grid generation');
        }

        // Open all images
        const images = await ImageGrid.openImages(filepaths);

        // Get dimensions
        const { widths, heights } = await ImageGrid.getImageDimensions(images);

        // Determine grid layout
        const numImages = images.length;
        const { cols, rows } = ImageGrid.determineGridLayout(numImages);

        // Find max dimensions
        const maxWidth = Math.max(...widths);
        const maxHeight = Math.max(...heights);

        // Create grid
        const grid = ImageGrid.createBlankCanvas(cols, rows, maxWidth, maxHeight);

        // Paste images into grid
        const finalGrid = await ImageGrid.pasteImagesToGrid(images, grid, cols, maxWidth, maxHeight);

        // Save grid as index 0
        const gridPath = await ImageGrid.saveGrid(finalGrid, promptId);

        // Get domain path
        const domainPath = getDomainPath(gridPath);

        logger.info('Image grid generated and saved');
        return domainPath;
    }
}
