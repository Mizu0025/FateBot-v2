import { z } from 'zod';

/**
 * Zod schema for environment variable validation.
 */
const toNumber = (v: unknown) => (v === undefined || v === "" ? undefined : Number(v));

export const envSchema = z.object({
    SERVER: z.string().default('address'),
    CHANNEL: z.string().default('#channel'),
    NICK: z.string().default('nick'),
    TRIGGER_WORD: z.string().default('!trigger'),
    PORT: z.preprocess(toNumber, z.number().int().positive().default(6667)),
    
    // Handle TLS default logic
    TLS: z.preprocess((v) => {
        if (v === undefined || v === '') {
            const portVal = process.env.PORT ? Number(process.env.PORT) : 6667;
            return portVal === 6697;
        }
        return v === 'true' || v === true;
    }, z.boolean().default(false)),

    COMFYUI_ADDRESS: z.string().default('comfyAddress'),
    COMFYUI_PORT: z.preprocess(toNumber, z.number().int().positive().default(8188)),
    COMFYUI_DOMAIN_PATH: z.string().default('mock_domain_path'),
    COMFYUI_FOLDER_PATH: z.string().default('/path/to/files/'),
    COMFYUI_WORKFLOW_PATH: z.string().default('src/workflows'),
    MODEL_CONFIG_PATH: z.string().default('modelConfiguration.json'),
    COMFYUI_UNIT_NAME: z.string().default('comfyui'),
    
    COMFYUI_IDLE_MINUTES: z.preprocess(toNumber, z.number().int().positive().default(10)),
    COMFYUI_START_TIMEOUT_SECONDS: z.preprocess(toNumber, z.number().int().positive().default(120)),
    COMFYUI_WS_CONNECT_TIMEOUT_MS: z.preprocess(toNumber, z.number().int().positive().default(10000)),
    COMFYUI_WS_IMAGE_TIMEOUT_MS: z.preprocess(toNumber, z.number().int().positive().default(300000)),
    
    GENERATION_MAX_RETRIES: z.preprocess(toNumber, z.number().int().nonnegative().default(2)),
    GENERATION_RETRY_BASE_MS: z.preprocess(toNumber, z.number().int().positive().default(2000)),
    GENERATION_VRAM_MIN_FREE_GIB: z.preprocess(toNumber, z.number().int().nonnegative().default(4)),
    
    SASL_ACCOUNT: z.string().optional(),
    SASL_PASSWORD: z.string().optional(),
    
    LOG_LEVEL: z.string().default('info'),
    LOG_TO_FILE: z.preprocess((v) => v === 'true' || v === true, z.boolean().default(false)),
    
    COMFYUI_START_POLL_INTERVAL_MS: z.preprocess(toNumber, z.number().int().positive().default(2000)),
});

let _env: any = null;

function getValidatedEnv() {
    if (_env) return _env;

    const parsed = envSchema.safeParse(process.env);

    if (!parsed.success) {
        console.error('❌ Invalid environment variables:', parsed.error.format());
        if (process.env.NODE_ENV !== 'test') {
            process.exit(1);
        } else {
            throw new Error(`❌ Invalid environment variables: ${JSON.stringify(parsed.error.format())}`);
        }
    }

    _env = parsed.data;
    return _env;
}

// Using a proxy to allow lazy-loading of the validated environment.
// This prevents the validation from running immediately upon module import,
// which allows tests to setup process.env before the first access.
const lazyEnv = new Proxy({} as any, {
    get(_, prop) {
        return getValidatedEnv()[prop];
    }
});

export default lazyEnv;
