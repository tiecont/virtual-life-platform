// Bespoke 512x512 multi-layered Flash-Vector VFX texture generator (primary, impact, board_rune)
// rendered deterministically via SVG -> Sharp lossless RGBA PNG per Pet form.
import sharp from 'sharp';

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makePrng(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function defsBlock(idPrefix, primary, secondary) {
  return `<defs>
    <radialGradient id="${idPrefix}_rad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1"/>
      <stop offset="28%" stop-color="${secondary}" stop-opacity="0.95"/>
      <stop offset="68%" stop-color="${primary}" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="${primary}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${idPrefix}_lin" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.98"/>
      <stop offset="35%" stop-color="${secondary}" stop-opacity="0.95"/>
      <stop offset="78%" stop-color="${primary}" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="${primary}" stop-opacity="0.15"/>
    </linearGradient>
    <linearGradient id="${idPrefix}_blade" x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stop-color="${primary}" stop-opacity="0.05"/>
      <stop offset="38%" stop-color="${primary}" stop-opacity="0.92"/>
      <stop offset="76%" stop-color="${secondary}" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="1"/>
    </linearGradient>
    <filter id="${idPrefix}_glow" x="-25%" y="-25%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="7" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>`;
}

function primarySvg(spec) {
  const { vfxKey, motif, stage, primaryColor: p, secondaryColor: s } = spec;
  const rng = makePrng(hashSeed(vfxKey + ':primary'));
  const g = 'vp';
  const layers = [];
  const rotJitter = (rng() - 0.5) * 14;

  // Ambient core halo
  layers.push(`<circle cx="256" cy="256" r="${150 + stage * 22}" fill="url(#${g}_rad)" opacity="0.58"/>`);

  if (motif === 'sword_arc' || motif === 'mecha_blade' || motif === 'flame_scythe') {
    const arcs = stage === 1 ? 1 : stage === 2 ? 2 : 3;
    for (let i = 0; i < arcs; i++) {
      const offset = (i - (arcs - 1) * 0.5) * 34;
      const w = 175 + stage * 18 - i * 16;
      layers.push(
        `<g transform="translate(256,256) rotate(${rotJitter + offset * 0.45}) translate(-256,-256)" filter="url(#${g}_glow)">`,
        `<path d="M ${110 - i * 8} ${390 - i * 12} Q ${256 + w * 0.45} ${256 + offset} ${145 + i * 14} ${105 + i * 12} Q ${335 + stage * 18} ${230 + offset} ${428 - i * 10} ${256 + offset * 0.3} Q ${335 + stage * 18} ${288 + offset} ${110 - i * 8} ${390 - i * 12} Z" fill="url(#${g}_blade)" stroke="#FFFFFF" stroke-width="${2.2 + stage * 0.6}" stroke-linejoin="round"/>`,
        `</g>`,
      );
    }
  } else if (motif === 'star_lance' || motif === 'leaf_spear' || motif === 'ice_prism') {
    const count = stage === 1 ? 1 : stage === 2 ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) * 0.5) * 26;
      const len = 185 + stage * 16 - Math.abs(i - (count - 1) * 0.5) * 22;
      layers.push(
        `<g transform="translate(256,256) rotate(${rotJitter * 0.5 + spread * 0.35}) translate(0,${spread * 1.15})" filter="url(#${g}_glow)">`,
        `<polygon points="${256 - len * 0.78},256 ${256 - len * 0.15},${256 - 24 - stage * 3} ${256 + len * 0.95},256 ${256 - len * 0.15},${256 + 24 + stage * 3}" fill="url(#${g}_blade)" stroke="#FFFFFF" stroke-width="2.5"/>`,
        `<polygon points="${256 - len * 0.45},256 ${256 + len * 0.05},${256 - 9} ${256 + len * 0.85},256 ${256 + len * 0.05},${256 + 9}" fill="#FFFFFF" opacity="0.92"/>`,
        `</g>`,
      );
    }
  } else if (motif === 'claw_burst' || motif === 'ice_claw') {
    const claws = stage === 1 ? 3 : stage === 2 ? 4 : 5;
    for (let i = 0; i < claws; i++) {
      const dy = (i - (claws - 1) * 0.5) * 44;
      const bow = 26 + stage * 10;
      layers.push(
        `<path d="M 88 ${276 + dy} Q 256 ${210 + dy - bow} 436 ${248 + dy} Q 260 ${244 + dy - bow * 0.4} 88 ${276 + dy} Z" fill="url(#${g}_blade)" stroke="#FFFFFF" stroke-width="2" filter="url(#${g}_glow)"/>`,
      );
    }
  } else if (motif === 'tidal_wave' || motif === 'moon_arc') {
    const ribbons = stage + 2;
    for (let i = 0; i < ribbons; i++) {
      const rOuter = 132 + i * 24;
      const rInner = rOuter - 24 - stage * 4;
      const a0 = -120 + i * 16 + rotJitter;
      layers.push(
        `<g transform="translate(256,256) rotate(${a0})" filter="url(#${g}_glow)">`,
        `<path d="M ${-rOuter} 0 A ${rOuter} ${rOuter} 0 0 1 ${rOuter} 0 A ${rInner} ${rInner} 0 0 0 ${-rInner} 0 Z" fill="url(#${g}_lin)" stroke="#FFFFFF" stroke-width="2" opacity="${0.92 - i * 0.12}"/>`,
        `</g>`,
      );
    }
  } else if (motif === 'geode_spike' || motif === 'obsidian_shard') {
    const shards = 3 + stage * 2;
    for (let i = 0; i < shards; i++) {
      const ang = (i / shards) * 360 + rotJitter;
      const rad = 148 + (i % 2) * 36 + stage * 12;
      layers.push(
        `<g transform="translate(256,256) rotate(${ang})" filter="url(#${g}_glow)">`,
        `<polygon points="0,-${rad} 26,-36 0,24 -26,-36" fill="url(#${g}_lin)" stroke="#FFFFFF" stroke-width="2.4"/>`,
        `<polygon points="0,-${rad * 0.82} 11,-32 0,10 -11,-32" fill="#FFFFFF" opacity="0.82"/>`,
        `</g>`,
      );
    }
  } else {
    // star_orb, petal_nova, dragon_sigil, clock_rune, diamond_seal
    const petals = 4 + stage * 2;
    for (let i = 0; i < petals; i++) {
      const ang = (i / petals) * 360 + rotJitter;
      const len = 145 + stage * 22;
      layers.push(
        `<g transform="translate(256,256) rotate(${ang})" filter="url(#${g}_glow)">`,
        `<path d="M 0 -${len} Q 34 -${len * 0.45} 0 0 Q -34 -${len * 0.45} 0 -${len} Z" fill="url(#${g}_lin)" stroke="#FFFFFF" stroke-width="2.2"/>`,
        `</g>`,
      );
    }
    layers.push(`<circle cx="256" cy="256" r="${46 + stage * 10}" fill="none" stroke="${s}" stroke-width="${5 + stage}" opacity="0.95"/>`);
    layers.push(`<circle cx="256" cy="256" r="${24 + stage * 5}" fill="#FFFFFF" opacity="0.96"/>`);
  }

  // Crisp flying energy sparks around projectile
  const sparkCount = 6 + stage * 4;
  for (let i = 0; i < sparkCount; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 105 + rng() * 115;
    const sx = (256 + Math.cos(ang) * dist).toFixed(1);
    const sy = (256 + Math.sin(ang) * dist).toFixed(1);
    const sr = (4 + rng() * 7).toFixed(1);
    layers.push(`<polygon points="${sx},${Number(sy) - Number(sr)} ${Number(sx) + Number(sr) * 0.55},${sy} ${sx},${Number(sy) + Number(sr)} ${Number(sx) - Number(sr) * 0.55},${sy}" fill="${i % 2 === 0 ? '#FFFFFF' : s}" opacity="0.9"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${defsBlock(g, p, s)}${layers.join('')}</svg>`;
}

function impactSvg(spec) {
  const { vfxKey, stage, primaryColor: p, secondaryColor: s } = spec;
  const rng = makePrng(hashSeed(vfxKey + ':impact'));
  const g = 'vi';
  const layers = [];
  const rays = 8 + stage * 4;

  layers.push(`<circle cx="256" cy="256" r="${175 + stage * 20}" fill="url(#${g}_rad)" opacity="0.78"/>`);
  layers.push(`<circle cx="256" cy="256" r="${128 + stage * 22}" fill="none" stroke="${p}" stroke-width="${8 + stage * 2}" opacity="0.88" filter="url(#${g}_glow)"/>`);
  layers.push(`<circle cx="256" cy="256" r="${88 + stage * 16}" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.92"/>`);

  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * 360 + (rng() - 0.5) * 10;
    const outer = 165 + rng() * 68 + stage * 8;
    const width = 9 + rng() * 10;
    layers.push(
      `<g transform="translate(256,256) rotate(${ang.toFixed(1)})">`,
      `<polygon points="0,-${outer.toFixed(1)} ${width.toFixed(1)},-24 0,0 -${width.toFixed(1)},-24" fill="${i % 2 === 0 ? s : p}" opacity="0.92"/>`,
      `<polygon points="0,-${(outer * 0.72).toFixed(1)} ${(width * 0.42).toFixed(1)},-18 0,0 -${(width * 0.42).toFixed(1)},-18" fill="#FFFFFF" opacity="0.95"/>`,
      `</g>`,
    );
  }
  layers.push(`<circle cx="256" cy="256" r="${34 + stage * 8}" fill="#FFFFFF" filter="url(#${g}_glow)"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${defsBlock(g, p, s)}${layers.join('')}</svg>`;
}

function boardRuneSvg(spec) {
  const { vfxKey, stage, primaryColor: p, secondaryColor: s } = spec;
  const rng = makePrng(hashSeed(vfxKey + ':rune'));
  const g = 'vr';
  const sides = [4, 6, 8][stage - 1] + (Math.floor(rng() * 2) * 2);
  const layers = [];

  layers.push(`<circle cx="256" cy="256" r="222" fill="url(#${g}_rad)" opacity="0.34"/>`);
  layers.push(`<circle cx="256" cy="256" r="214" fill="none" stroke="${p}" stroke-width="6" opacity="0.92" filter="url(#${g}_glow)"/>`);
  layers.push(`<circle cx="256" cy="256" r="196" fill="none" stroke="${s}" stroke-width="2.5" stroke-dasharray="14 9" opacity="0.88"/>`);
  layers.push(`<circle cx="256" cy="256" r="142" fill="none" stroke="#FFFFFF" stroke-width="3" opacity="0.82"/>`);

  // Inscribed star polygons
  for (let ring = 0; ring < 2; ring++) {
    const r = ring === 0 ? 192 : 138;
    const pts = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2 + ring * (Math.PI / sides);
      pts.push(`${(256 + Math.cos(a) * r).toFixed(1)},${(256 + Math.sin(a) * r).toFixed(1)}`);
    }
    layers.push(`<polygon points="${pts.join(' ')}" fill="none" stroke="${ring === 0 ? s : p}" stroke-width="${ring === 0 ? 3.5 : 4.5}" opacity="0.92" filter="url(#${g}_glow)"/>`);
  }

  // Cardinal runes / diamond nodes
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
    const nx = (256 + Math.cos(a) * 196).toFixed(1);
    const ny = (256 + Math.sin(a) * 196).toFixed(1);
    layers.push(`<circle cx="${nx}" cy="${ny}" r="${8 + stage * 2}" fill="#FFFFFF" stroke="${p}" stroke-width="3"/>`);
  }

  layers.push(`<circle cx="256" cy="256" r="${46 + stage * 6}" fill="none" stroke="${s}" stroke-width="4" opacity="0.95"/>`);
  layers.push(`<circle cx="256" cy="256" r="18" fill="#FFFFFF" opacity="0.95"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${defsBlock(g, p, s)}${layers.join('')}</svg>`;
}

export async function renderBespokeVfxTextures(spec) {
  const [primary, impact, boardRune] = await Promise.all([
    sharp(Buffer.from(primarySvg(spec), 'utf8')).png({ compressionLevel: 9 }).toBuffer(),
    sharp(Buffer.from(impactSvg(spec), 'utf8')).png({ compressionLevel: 9 }).toBuffer(),
    sharp(Buffer.from(boardRuneSvg(spec), 'utf8')).png({ compressionLevel: 9 }).toBuffer(),
  ]);
  return { primary, impact, boardRune };
}
