// node geo.mjs <1.4.7 root> <out.json> seed size preset continents: dump generateGeography output (parity check of C# world gen)
const [root, out, seed, size, preset = 'balanced', continents = '0'] = process.argv.slice(2);
const { generateGeography } = await import(root + '/src/world/generator.js');
const fs = await import('fs');
fs.writeFileSync(out, JSON.stringify(generateGeography(seed, size, preset, { continents: +continents })));
