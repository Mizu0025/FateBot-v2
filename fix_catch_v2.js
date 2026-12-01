import fs from 'fs';
import path from 'path';

function refactorCatchBlocks(directory) {
    const files = [
        'src/bot-client.ts',
        'src/config/model-loader.ts',
        'src/handlers/command-handler.ts',
        'src/image-generation/comfyui-client.ts',
        'src/image-generation/image-generator.ts',
        'src/managers/comfyui-service-manager.ts',
        'src/managers/inactivity-manager.ts',
        'src/queue/worker.ts',
        'src/shutdown.ts',
        'src/utils/artwork-deleter.ts',
        'src/utils/error-utils.ts'
    ];

    files.forEach(file => {
        const fullPath = path.join(directory, file);
        if (fs.existsSync(fullPath)) {
            let content = fs.readFileSync(fullPath, 'utf-8');
            
            // 1. Remove : any
            content = content.replace(/catch\s*\(\s*error\s*:\s*any\s*\)/g, 'catch (error)');

            // 2. Replace logger calls to use casting
            // This regex handles logger call with two arguments where second is 'error'
            // Pattern: logger.error(..., error);
            // We use \s* to handle whitespace variations.
            const loggerRegex = /(logger\.(error|debug|warn|info))\s*\(\s*([^,]+),\s*error\s*\)/g;
            content = content.replace(loggerRegex, '$1($2, error as Error)');

            fs.writeFileSync(fullPath, content, 'utf-8');
            console.log(`Refactored ${file}`);
        }
    });
}

refactorCatchBlocks('src');
