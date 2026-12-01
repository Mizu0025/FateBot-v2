import fs from 'fs';
import path from 'path';

function fixUnknownErrors(directory) {
    const pattern = /catch\s*\(\s*error\s*\)/g;
    const replacement = 'catch (error: any)';

    function walk(dir) {
        const files = fs.readdirSync(dir);
        for (const file of files) {
            const fullPath = path.join(dir, file);
            const stat = fs.statSync(fullPath);
            if (stat.isDirectory()) {
                walk(fullPath);
            } else if (file.endsWith('.ts')) {
                const content = fs.readFileSync(fullPath, 'utf-8');
                if (pattern.test(content)) {
                    console.log(`Fixing ${fullPath}`);
                    const newContent = content.replace(pattern, replacement);
                    fs.writeFileSync(fullPath, newContent, 'utf-8');
                }
            }
        }
    }
    walk(directory);
}

fixUnknownErrors('src');
