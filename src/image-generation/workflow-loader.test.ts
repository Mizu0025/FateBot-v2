import { promises as fs } from 'node:fs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { COMFYUI_CONFIG } from '../config/constants.js';
import { logger } from '../config/logger.js';
import { minimalWorkflowData } from '../test-utils.js';
import { WorkflowLoader } from './workflow-loader.js';

vi.mock('fs', () => ({
    promises: {
        readFile: vi.fn(),
    },
}));

vi.mock('../config/logger', () => ({
    logger: {
        debug: vi.fn(),
        info: vi.fn(),
        error: vi.fn(),
    },
}));

describe('WorkflowLoader', () => {
    const mockWorkflowPath = '/path/to/workflow.json';
    const mockWorkflowData = {
        ...minimalWorkflowData(),
        Checkpoint: { inputs: { ckpt_name: 'test.ckpt' }, class_type: 'CheckpointLoaderSimple' },
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('loadWorkflowData', () => {
        it('should load workflow data successfully', async () => {
            // Arrange
            (fs.readFile as Mock).mockResolvedValue(JSON.stringify(mockWorkflowData));

            // Act
            const result = await WorkflowLoader.loadWorkflowData(mockWorkflowPath);

            // Assert
            expect(fs.readFile).toHaveBeenCalledWith(mockWorkflowPath, 'utf8');
            expect(result).toEqual(mockWorkflowData);
            expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('Workflow loaded successfully'));
        });

        it('should throw error when file is not found', async () => {
            // Arrange
            const error = Object.assign(new Error('File not found'), { code: 'ENOENT' });
            (fs.readFile as Mock).mockRejectedValue(error);

            // Act & Assert
            await expect(WorkflowLoader.loadWorkflowData(mockWorkflowPath)).rejects.toThrow(
                `${mockWorkflowPath} not found. Please ensure it exists in the current directory.`,
            );
            expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('not found'));
        });

        it('should throw error when JSON is invalid', async () => {
            // Arrange
            (fs.readFile as Mock).mockResolvedValue('invalid json');

            // Act & Assert
            await expect(WorkflowLoader.loadWorkflowData(mockWorkflowPath)).rejects.toThrow(
                `Invalid JSON format in ${mockWorkflowPath}. Please check the file for errors.`,
            );
            expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Invalid JSON format'));
        });

        it('should throw generic error when readFile fails', async () => {
            // Arrange
            const genericError = new Error('Generic error');
            (fs.readFile as Mock).mockRejectedValue(genericError);

            // Act & Assert
            await expect(WorkflowLoader.loadWorkflowData(mockWorkflowPath)).rejects.toThrow(genericError);
            expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Error loading workflow data'));
        });
    });

    describe('loadWorkflowByName', () => {
        it('should load the workflow from the COMFYUI_CONFIG.workflows directory', async () => {
            // Arrange
            const workflowName = 'test-workflow';
            const originalDir = COMFYUI_CONFIG.WORKFLOW_PATH;
            COMFYUI_CONFIG.WORKFLOW_PATH = '/custom/workflows';
            const spy = vi.spyOn(WorkflowLoader, 'loadWorkflowData').mockResolvedValue(mockWorkflowData);

            try {
                // Act
                const result = await WorkflowLoader.loadWorkflowByName(workflowName);

                // Assert
                expect(spy).toHaveBeenCalledWith(`/custom/workflows/${workflowName}.json`);
                expect(result).toEqual(mockWorkflowData);
            } finally {
                COMFYUI_CONFIG.WORKFLOW_PATH = originalDir;
                spy.mockRestore();
            }
        });
    });
});
