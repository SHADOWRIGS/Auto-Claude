import { browserClient } from './supabase-browser'

const SIDE = 1600

// Уменьшает фото на устройстве. Заодно исчезают скрытые данные снимка, например место съёмки.
export async function shrink(file: Blob, side = SIDE) {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new Error('bad_photo')
  }
  const scale = Math.min(1, side / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff' // прозрачный фон в JPEG иначе станет чёрным
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('bad_photo')
  return blob
}

export async function upload(user: string, blobs: Blob[]) {
  const bucket = browserClient().storage.from('photos')
  return Promise.all(blobs.map(async (blob) => {
    const path = `${user}/${crypto.randomUUID()}.jpg`
    const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg' })
    if (error) throw error
    return path
  }))
}
