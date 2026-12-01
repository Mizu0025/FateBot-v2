import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { COMFYUI_CONFIG } from '../config/constants.js';
import { logger } from '../config/logger.js';
import type { WorkflowData } from '../types/index.js';

/**
 * Handles the loading of ComfyUI workflow definitions from JSON files stored on disk.
 */
export class WorkflowLoader {
    /**
     * Loads and parses a raw ComfyUI workflow JSON file from a specific absolute path.
     * @param workflowPath The absolute filesystem path to the workflow JSON file.
     * @returns A promise resolving to the parsed workflow data.
     * @throws Error if the file is missing or contains invalid JSON.
     */
    static async loadWorkflowData(workflowPath: string): Promise<WorkflowData | null> {
        try {
            logger.debug(`Loading workflow data from ${workflowPath}`);
            const data = await fs.readFile(workflowPath, 'utf8');
            const workflowData: WorkflowData = JSON.parse(data);
            logger.info(`Workflow loaded successfully from ${workflowPath}`);
            return workflowData;
        } catch (error: unknown) {
            if (WorkflowLoader.isFileNotFoundError(error)) {
                logger.error(`Error: ${workflowPath} not found.`);
                throw new Error(`${workflowPath} not found. Please ensure it exists in the current directory.`);
            } else if (error instanceof SyntaxError) {
                logger.error(`Error: Invalid JSON format in ${workflowPath}: ${error.message}`);
                throw new Error(`Invalid JSON format in ${workflowPath}. Please check the file for errors.`);
            } else {
                logger.error(`Error loading workflow data: ${error}`);
                throw error;
            }
        }
    }

    /**
     * Checks whether a thrown value is an `fs` ENOENT failure.
     */
    private static isFileNotFoundError(error: unknown): boolean {
        return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT';
    }

    /**
     * Loads a named workflow from the directory configured via `COMFYUI_WORKFLOW_PATH`.
     * @param workflowName The filename of the workflow (without the .json extension).
     * @returns A promise resolving to the parsed workflow data.
     */
    static async loadWorkflowByName(workflowName: string): Promise<WorkflowData | null> {
        const workflowPath = join(COMFYUI_CONFIG.WORKFLOW_PATH, `${workflowName}.json`);
        logger.info(`Loading workflow: ${workflowName}`);
        return WorkflowLoader.loadWorkflowData(workflowPath);
    }
}
