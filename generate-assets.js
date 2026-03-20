const sharp = require('sharp');

// Camera + shirt icon SVG (1024x1024) — camera symbol only
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <!-- Background -->
  <rect width="1024" height="1024" fill="#0a0a0a"/>

  <!-- Camera body outline -->
  <rect x="152" y="282" width="720" height="500" rx="64" ry="64"
        fill="none" stroke="#f472b6" stroke-width="26"/>

  <!-- Camera bump (shutter hump) -->
  <rect x="352" y="218" width="210" height="88" rx="24" ry="24"
        fill="none" stroke="#f472b6" stroke-width="26"/>

  <!-- Viewfinder dot (top-right) -->
  <circle cx="768" cy="330" r="30" fill="white"/>

  <!-- Lens white ring -->
  <circle cx="512" cy="532" r="188" fill="none" stroke="white" stroke-width="26"/>

  <!-- T-shirt (pink fill, inside lens) -->
  <path d="
    M 374,480
    L 414,462
    Q 456,470 512,482
    Q 568,470 610,462
    L 650,480
    L 636,518
    L 610,505
    L 610,630
    L 414,630
    L 414,505
    L 388,518
    Z
  " fill="#f472b6"/>
</svg>`;

// Full logo SVG for splash (2048x2048)
// Camera content occupies viewBox "152 218 720 564" — use nested svg to crop tightly
// Display camera at 400x314, text at 210px font beside it, all centered
const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">
  <!-- Background -->
  <rect width="2048" height="2048" fill="#0a0a0a"/>

  <!-- Camera tightly cropped: content bbox x=152,y=218,w=720,h=564 -->
  <!-- Display size: 440x345 (same 720:564 ratio), centered vertically at y=1024 -->
  <!-- Whole logo block ~1240px wide, centered: left margin (2048-1240)/2 = 404 -->
  <svg x="404" y="852" width="440" height="345" viewBox="152 218 720 564">
    <rect x="152" y="282" width="720" height="500" rx="64" ry="64"
          fill="none" stroke="#f472b6" stroke-width="26"/>
    <rect x="352" y="218" width="210" height="88" rx="24" ry="24"
          fill="none" stroke="#f472b6" stroke-width="26"/>
    <circle cx="768" cy="330" r="30" fill="white"/>
    <circle cx="512" cy="532" r="188" fill="none" stroke="white" stroke-width="26"/>
    <path d="M 374,480 L 414,462 Q 456,470 512,482 Q 568,470 610,462 L 650,480 L 636,518 L 610,505 L 610,630 L 414,630 L 414,505 L 388,518 Z"
          fill="#f472b6"/>
  </svg>

  <!-- Text: "Rate My" (white) + "Outfit" (pink), right of camera -->
  <!-- Text left x=924 (404+440+80), vertically centered around y=1024 -->
  <text x="924" y="990"
        font-family="'Arial Black', 'Arial Bold', Arial, sans-serif"
        font-weight="900" font-size="210" fill="white">Rate My</text>
  <text x="924" y="1224"
        font-family="'Arial Black', 'Arial Bold', Arial, sans-serif"
        font-weight="900" font-size="210" fill="#f472b6">Outfit</text>
</svg>`;

// Adaptive icon — same camera symbol but transparent background, centered with safe-zone padding
const adaptiveIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect x="152" y="282" width="720" height="500" rx="64" ry="64"
        fill="none" stroke="#f472b6" stroke-width="26"/>
  <rect x="352" y="218" width="210" height="88" rx="24" ry="24"
        fill="none" stroke="#f472b6" stroke-width="26"/>
  <circle cx="768" cy="330" r="30" fill="white"/>
  <circle cx="512" cy="532" r="188" fill="none" stroke="white" stroke-width="26"/>
  <path d="
    M 374,480
    L 414,462
    Q 456,470 512,482
    Q 568,470 610,462
    L 650,480
    L 636,518
    L 610,505
    L 610,630
    L 414,630
    L 414,505
    L 388,518
    Z
  " fill="#f472b6"/>
</svg>`;

async function generate() {
  try {
    await sharp(Buffer.from(iconSvg)).png().toFile('assets/icon.png');
    console.log('✓ assets/icon.png (1024x1024)');

    await sharp(Buffer.from(splashSvg)).png().toFile('assets/splash.png');
    console.log('✓ assets/splash.png (2048x2048)');

    await sharp(Buffer.from(adaptiveIconSvg)).png().toFile('assets/adaptive-icon.png');
    console.log('✓ assets/adaptive-icon.png (1024x1024, transparent)');

    console.log('\nDone.');
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

generate();
