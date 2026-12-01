import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { COMFYUI_CONFIG } from '../config/constants.js';
import { logger } from '../config/logger.js';

/**
 * Result of a deletion pass over the art folder.
 */
export interface ArtworkDeleteResult {
    /** Filenames (not full paths) that were removed. */
    deleted: string[];
    /** Number of files removed. */
    count: number;
}

/**
 * Characters we allow in a batch/prompt id. We validate the id instead of
 * building a path from it, so it can never be used for path traversal.
 */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/**
 * Deletes generated images from the configured art folder.
 *
 * @param target Either the string `all` (clear the whole folder) or a prompt
 * id such as `8cc05ada-6698-4c4c-9262-adda0f0addb4` (remove only that batch,\n * matching `<id>_0.webp`, `<id>_1.webp`, ...).\n * @returns The list and count of files actually removed.\n * @throws Error if the folder is not configured or the id is invalid.\n */
export async function deleteArtworkTarget(target: string): Promise<ArtworkDeleteResult> {
    if (!COMFYUI_CONFIG.FOLDER_PATH) {
        throw new Error('Image folder is not configured (FOLDER_PATH missing).');
    }
    const folder = COMFYUI_CONFIG.FOLDER_PATH;

    const isAll = target === 'all';

    // 1. Validation & Target Identification
    let candidates: string[] = [];

    if (!isAll && !SAFE_ID.test(target)) {
        throw new Error(`Invalid target format "${target}". Use a prompt id, "all", a number, or a date (YYYY-MM-DD).`);
    }

    const names = await fs.readdir(folder);

    if (isAll) {
        candidates = names;
    } else {
        // Check if target is a number (for "last n gens")
        const n = parseInt(target, 10);
        const isNumber = !Number.isNaN(n) && n.toString() === target;

        // Check if target is a date (for "on this date")
        const parsedDate = Date.parse(target);
        const isDate = !Number.isNaN(parsedDate);

        if (isNumber) {
            // Logic: Find last N generations (batches)
            // 1. Group files by their prefix (the part before the first '_' or '.')
            const batches = new Map<string, { mtime: number; files: string[] }>();

            for (const name of names) {
                // Match files like <id>_0.webp or <id>.webp
                const match = name.match(/^([A-Za-z0-9_-]+?)(?:_\d+)?\.[A-Za-z0-9]+$/);
                if (!match) continue;

                const id = match[1];
                const filepath = join(folder, name);
                const stats = await fs.stat(filepath);

                const existing = batches.get(id);
                if (existing) {
                    existing.files.push(name);
                    if (stats.mtimeMs > existing.mtime) {
                        existing.mtime = stats.mtimeMs;
                    }
                } else {
                    batches.set(id, { mtime: stats.mtimeMs, files: [name] });
                }
            }

            // 2. Sort batches by most recent mtime, take the top N generations,
            //    then collect every file belonging to those batches.
            const sortedBatches = Array.from(batches.values()).sort((a, b) => b.mtime - a.mtime);
            const topBatches = sortedBatches.slice(0, n);
            for (const batch of topBatches) {
                candidates.push(...batch.files);
            }
        } else if (isDate) {
            // Logic: Find files modified on this specific date
            const targetDateStr = new Date(parsedDate).toISOString().split('T')[0];

            for (const name of names) {
                const filepath = join(folder, name);
                const stats = await fs.stat(filepath);
                const fileDateStr = stats.mtime.toISOString().split('T')[0];

                if (fileDateStr === targetDateStr) {
                    candidates.push(name);
                }
            }
        } else {
            // It's a Prompt ID (existing logic)
            const pattern = new RegExp(`^${target}(_\\d+)?\\.[A-Za-z0-9]+$`);
            candidates = names.filter((name) => pattern.test(name));
        }
    }

    // 2. Execution
    const deleted: string[] = [];
    for (const name of candidates) {
        const filepath = join(folder, name);
        try {
            const stats = await fs.stat(filepath);
            if (!stats.isFile()) {
                continue;
            }
            await fs.unlink(filepath);
            deleted.push(name);
            logger.debug(`Deleted artwork file: ${name}`);
        } catch (error) {
            logger.warn(`Could not delete ${filepath}: ${error instanceof Error ? error.message : error}`);
        }
    }

    return { deleted, count: deleted.length };
}
