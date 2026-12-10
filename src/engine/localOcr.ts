import { createWorker } from 'tesseract.js';
import { parseListingLocally } from './localListingParser';

/**
 * Upscales small screenshots and converts dark-mode or low-contrast images into
 * crisp dark-on-light grayscale canvases so local Tesseract OCR reads titles reliably.
 */
async function preprocessImageForOcr(
  imageDataUrl: string,
  invertMode: 'auto' | 'force-invert' | 'normal' = 'auto'
): Promise<{ dataUrl: string; wasInverted: boolean }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = Math.max(img.width, img.height);
      const scale = maxDim < 1400 ? Math.min(2.5, 1400 / Math.max(1, maxDim)) : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: imageDataUrl, wasInverted: false });
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const pixels = imageData.data;

      let lumSum = 0;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 32) {
        lumSum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
        count++;
      }
      const avgLum = count > 0 ? lumSum / count : 200;
      const shouldInvert =
        invertMode === 'force-invert' ||
        (invertMode === 'auto' && avgLum < 120);

      for (let i = 0; i < pixels.length; i += 4) {
        let gray =
          0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
        if (shouldInvert) {
          gray = 255 - gray;
        }
        const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.25 + 128));
        pixels[i] = contrasted;
        pixels[i + 1] = contrasted;
        pixels[i + 2] = contrasted;
      }

      ctx.putImageData(imageData, 0, 0);
      resolve({ dataUrl: canvas.toDataURL('image/png'), wasInverted: shouldInvert });
    };
    img.onerror = () => resolve({ dataUrl: imageDataUrl, wasInverted: false });
    img.src = imageDataUrl;
  });
}

export async function runEnhancedLocalOcr(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  onProgress?.(0);
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const firstPass = await preprocessImageForOcr(imageDataUrl, 'auto');
    const result1 = await worker.recognize(firstPass.dataUrl);
    const text1 = (result1.data.text || '').trim();

    if (text1 && parseListingLocally(text1).isPhoneListing) {
      return text1;
    }

    const secondPass = await preprocessImageForOcr(
      imageDataUrl,
      firstPass.wasInverted ? 'normal' : 'force-invert'
    );
    const result2 = await worker.recognize(secondPass.dataUrl);
    const text2 = (result2.data.text || '').trim();

    if (text2 && parseListingLocally(text2).isPhoneListing) {
      return text2;
    }

    return [text1, text2].filter(Boolean).join('\n');
  } finally {
    await worker.terminate();
  }
}
