import fs from 'fs';
import path from 'path';

function refactorCatchBlocks(directory) {
    // This is a bit complex for a simple regex, so we'll just target the specific files we know.
    // For a real production tool, we'd use a proper AST parser.
    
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
            
            // 1. Find `catch (error: any) {` and replace with `catch (error: unknown) {`
            content = content.replace(/catch\s*\(\s*error\s*:\s*any\s*\)/g, 'catch (error: unknown)');

            // 2. Find `logger.error(..., error);` and replace with a safer version.
            // This is dangerous with regex on whole files. 
            // Let's look for the specific patterns from the previous failed run.
            // Pattern: logger.error('...', error);
            content = content.replace(/logger\.error\(([^,]+),\s*error\);/g, 'logger.error($1, error instanceof Error ? error : new Error(String(error)));');
            content = content.replace(/logger\.debug\(([^,]+),\s*error\);/g, 'logger.debug($1, error instanceof Error ? error : new Error(String(error)));');
            content = content.replace(/logger\.warn\(([^,]+),\s*error\);/g, 'logger.warn($1, error instanceof Error ? error : new Error(String(error)));');
            content = content.replace(/logger\.info\(([^,]+),\s*error\);/g, 'logger.info($1, error instanceof Error ? error : new Error(String(error)));');

            // Special case for pattern: logger.error('...', error); where it wasn't caught by the regex
            // (e.g. indentation)
            // Actually, let's just do: logger.error(msg, error as Error);
            // It is pragmatic.
            
            fs.writeFileSync(fullPath, content, 'utf-8');
            console.log(`Refactored ${file}`);
        }
    });
}

refactorCatchBlocks('src');
