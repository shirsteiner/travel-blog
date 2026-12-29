// Usage: npm run photos -- <trip-folder>
// Copies the photos in photo-inbox/<trip-folder>/ (or loose in photo-inbox/) into src/content/blog/<trip-folder>/ as
// web-sized JPEGs with GPS and other metadata removed. Originals are untouched.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import sharp from 'sharp';

const trip = process.argv[2];
if (!trip || !/^[a-z0-9-]+$/.test(trip)) {
  console.error('Usage: npm run photos -- <trip-folder>  (lowercase, numbers, dashes)');
  process.exit(1);
}

const own = join('photo-inbox', trip);
const inbox = existsSync(own) ? own : 'photo-inbox';
const out = join('src/content/blog', trip);
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'photos-'));

try {
  const files = readdirSync(inbox).filter((f) => /\.(jpe?g|png|webp|heic)$/i.test(f));
  if (files.length === 0) console.log(`No photos found in ${inbox}/`);

  for (const file of files) {
    const name = parse(file).name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const target = join(out, `${name}.jpg`);
    if (existsSync(target)) {
      console.log(`skipped ${file}: ${target} already exists`);
      continue;
    }
    let source = join(inbox, file);
    if (/\.heic$/i.test(file)) {
      // iPhone format: macOS converts it first
      const converted = join(temp, `${name}.jpg`);
      execFileSync('sips', ['-s', 'format', 'jpeg', source, '--out', converted], { stdio: 'ignore' });
      source = converted;
    }
    // sharp drops all metadata unless told to keep it; rotate() applies orientation first
    await sharp(source)
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toFile(target);
    console.log(`added ${target}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
