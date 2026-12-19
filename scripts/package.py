"""Create a Cloudflare Pages upload after npm run build."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
if not all((dist / name).is_file() for name in ('index.html', '_worker.js', '_routes.json')):
    raise SystemExit('Run npm run build first.')
target = root / 'Foundry-1.3.1-Cloudflare.zip'
with ZipFile(target, 'w', ZIP_DEFLATED) as archive:
    for path in sorted(dist.rglob('*')):
        if path.is_file() and path.name != '_routes.json':
            archive.write(path, path.relative_to(dist))
print(target)
