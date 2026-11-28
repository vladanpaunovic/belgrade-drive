self.onmessage = async ({ data: { url, flipY } }) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
    const bitmap = await createImageBitmap(await response.blob(), {
      imageOrientation: flipY ? 'flipY' : 'from-image', colorSpaceConversion: 'none', premultiplyAlpha: 'none',
    });
    self.postMessage({ bitmap }, [bitmap]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
