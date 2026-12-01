import crypto from 'node:crypto';
import { logger } from '../config/logger.js';
import type { FilteredPrompt, ModelConfiguration, PromptData, WorkflowData } from '../types/index.js';

/**
 * Handles the extraction and transformation of workflow data into
 * a structured PromptData object, and applies model-specific configurations.
 */
export class PromptProcessor {
    /**
     * Extracts and flattens core generation parameters from a raw
     * ComfyUI workflow into a structures PromptData object.
     * @param workflowData The full workflow object from a JSON file.
     * @returns A structured representation of the workflow's default parameters.
     */
    static createPromptData(workflowData: WorkflowData): PromptData {
        logger.debug('Creating PromptData object from workflow data');

        const checkpointInputs = workflowData.Checkpoint?.inputs;
        const unetInputs = workflowData.UNETLoader?.inputs;
        const vaeLoaderInputs = workflowData.VAELoader?.inputs;
        const ksamplerInputs = workflowData.KSampler?.inputs;
        const latentImageInputs = workflowData.EmptyLatentImage?.inputs;
        const positivePromptInputs = workflowData.PositivePrompt?.inputs;
        const negativePromptInputs = workflowData.NegativePrompt?.inputs;

        // Extract positive prompt - handle both direct string and PromptConcatenate reference
        let positivePrompt = '';
        if (typeof positivePromptInputs?.text === 'string') {
            positivePrompt = positivePromptInputs.text;
        } else if (Array.isArray(positivePromptInputs?.text) && workflowData.PromptConcatenate) {
            // If it's a reference to PromptConcatenate, get string_b (user prompt)
            positivePrompt = workflowData.PromptConcatenate.inputs.string_b || '';
        }

        // Extract negative prompt - handle both direct string and potential reference
        let negativePrompt = '';
        if (typeof negativePromptInputs?.text === 'string') {
            negativePrompt = negativePromptInputs.text;
        }

        return {
            data: workflowData,
            model: checkpointInputs?.ckpt_name || unetInputs?.unet_name || '',
            vae: vaeLoaderInputs?.vae_name || '',
            seed: ksamplerInputs?.seed || 0,
            steps: ksamplerInputs?.steps || 0,
            width: latentImageInputs?.width || 1024,
            height: latentImageInputs?.height || 1024,
            batch_size: latentImageInputs?.batch_size || 1,
            positive_prompt: positivePrompt,
            negative_prompt: negativePrompt,
            cfg: ksamplerInputs?.cfg || 8,
            sampler: ksamplerInputs?.sampler_name || 'euler',
        };
    }

    /**
     * Maps user-provided prompt data and model-specific configurations
     * onto the internal ComfyUI workflow nodes.
     * @param promptData The target PromptData object containing the workflow.
     * @param modelConfig The configuration for the selected AI model.
     * @param filteredPrompt The user's requested generation parameters (prompt, count, size, etc).
     * @throws Error if model configuration is missing.
     */
    static updatePromptWithModelConfig(
        promptData: PromptData,
        modelConfig: ModelConfiguration | null,
        filteredPrompt: FilteredPrompt,
    ): void {
        if (!modelConfig) {
            logger.error('Model configuration not found for the specified model.');
            throw new Error('Model configuration not found.');
        }

        // Update the workflow data with model configuration
        if (promptData.data.Checkpoint) {
            promptData.data.Checkpoint.inputs.ckpt_name = modelConfig.checkpointName;
        } else if (promptData.data.UNETLoader) {
            promptData.data.UNETLoader.inputs.unet_name = modelConfig.checkpointName;
        }

        if (promptData.data.VAELoader && modelConfig.vae) {
            promptData.data.VAELoader.inputs.vae_name = modelConfig.vae;
        }

        Object.assign(promptData.data.KSampler.inputs, {
            steps: modelConfig.steps,
            ...(modelConfig.cfg && { cfg: modelConfig.cfg }),
            ...(modelConfig.sampler_name && { sampler_name: modelConfig.sampler_name }),
            seed: filteredPrompt.seed === -1 ? PromptProcessor.generateRandomSeed() : filteredPrompt.seed,
        });

        Object.assign(promptData.data.EmptyLatentImage.inputs, {
            width: filteredPrompt.width || modelConfig.imageWidth,
            height: filteredPrompt.height || modelConfig.imageHeight,
            batch_size: filteredPrompt.count,
        });

        // Handle prompt concatenation
        if (promptData.data.PromptConcatenate) {
            // If workflow uses PromptConcatenate, update string_a with default prompt and string_b with user prompt
            promptData.data.PromptConcatenate.inputs.string_a = modelConfig.defaultPositivePrompt;
            promptData.data.PromptConcatenate.inputs.string_b = filteredPrompt.prompt || '';
        } else {
            // Fallback to direct text assignment for workflows without PromptConcatenate
            if (typeof promptData.data.PositivePrompt.inputs.text === 'string') {
                promptData.data.PositivePrompt.inputs.text =
                    `${modelConfig.defaultPositivePrompt}, ${filteredPrompt.prompt || ''}`.trim();
            }
        }

        // Update negative prompt
        if (typeof promptData.data.NegativePrompt.inputs.text === 'string') {
            promptData.data.NegativePrompt.inputs.text =
                `nsfw, nude, ${modelConfig.defaultNegativePrompt}, ${filteredPrompt.negative_prompt || ''}`.trim();
        }

        logger.debug('PromptData updated with model configuration', {
            steps: promptData.data.KSampler.inputs.steps,
            cfg: promptData.data.KSampler.inputs.cfg,
            sampler: promptData.data.KSampler.inputs.sampler_name,
            width: promptData.data.EmptyLatentImage.inputs.width,
            height: promptData.data.EmptyLatentImage.inputs.height,
            batch_size: promptData.data.EmptyLatentImage.inputs.batch_size,
        });
    }

    /**
     * Generates a random integer in [1, 1_000_000] for use as a seed.
     * Uses the CSPRNG-backed `crypto.randomInt` rather than `Math.random()`
     * (P2-4): unbiased, uniformly-distributed integers, no 32-bit float
     * precision bias for high seeds.
     * @returns A random seed number.
     */
    private static generateRandomSeed(): number {
        const seed = crypto.randomInt(1, 1_000_001);
        logger.debug(`Generated random seed: ${seed}`);
        return seed;
    }
}
