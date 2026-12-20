from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parents[1]
src = root / "cn-lead-harvester"
target = root / "cn-lead-harvester-store.zip"
files = """manifest.json background.js content.js app.js sidepanel.html popup.html panel.css
lib/extractor.js lib/export.js lib/ai.js lib/store.js icons/icon16.png icons/icon48.png
icons/icon128.png LICENSE README.md""".split()
version = json.loads((src / "manifest.json").read_text("utf-8"))["version"]
for name in files:
    if not (src / name).is_file():
        raise FileNotFoundError(name)
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for name in files:
        archive.write(src / name, name)
with ZipFile(target) as archive:
    if archive.namelist() != files or any(archive.read(n) != (src/n).read_bytes() for n in files):
        raise ValueError("ZIP verification failed")
print(version, target)
