import fs from 'fs';
import path from 'path';

function fix_extensions(directory) {
    const pattern = /((?:from|import)\s+['"])((\.?\.\/)[^'"]*)(?<!\.js)(['"])/g;

    function walk(dir) {
        const files = fs.readdirSync(dir);
        for (const file of files) {
            const fullPath = path.join(dir, file);
            const stat = fs.statSync(fullPath);
            if (stat.isDirectory()) {
                walk(fullPath);
            } else if (file.endsWith('.ts')) {
                const content = fs.readFileSync(fullPath, 'utf-8');
                const newContent = content.replace(pattern, '$1$2.js$4');

                if (newContent !== content) {
                    console.log(`Updating ${fullPath}`);
                    fs.writeFileSync(fullPath, newContent, 'utf-8');
                }
            }
        }
    }
    walk(directory);
}

fix_extensions('src');
