export async function compress(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw Error('10MB 이하의 JPG, PNG, WebP를 선택해 주세요.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('이미지를 읽을 수 없어요.');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.72, 0.55, 0.38]) {
      const encoded = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (encoded.length <= 700000) return encoded;
    }
    throw Error('이미지 크기를 줄여 다시 시도해 주세요.');
  } finally {
    bitmap.close();
  }
}
