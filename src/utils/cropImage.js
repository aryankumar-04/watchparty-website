/**
 * Creates an image element from a URL source
 */
const createImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', (error) => reject(error))
    image.setAttribute('crossOrigin', 'anonymous')
    image.src = url
  })

/**
 * Returns a cropped 256x256 Blob from the source image given pixel coordinates and optional rotation
 */
export default async function getCroppedImg(imageSrc, pixelCrop, rotation = 0) {
  const image = await createImage(imageSrc)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('No 2d context')
  }

  let source = image
  if (rotation) {
    const rotRad = (rotation * Math.PI) / 180
    const bBoxWidth = Math.abs(Math.cos(rotRad) * image.width) + Math.abs(Math.sin(rotRad) * image.height)
    const bBoxHeight = Math.abs(Math.sin(rotRad) * image.width) + Math.abs(Math.cos(rotRad) * image.height)

    const rotCanvas = document.createElement('canvas')
    rotCanvas.width = bBoxWidth
    rotCanvas.height = bBoxHeight
    const rotCtx = rotCanvas.getContext('2d')
    if (!rotCtx) throw new Error('No rot canvas context')

    rotCtx.translate(bBoxWidth / 2, bBoxHeight / 2)
    rotCtx.rotate(rotRad)
    rotCtx.drawImage(image, -image.width / 2, -image.height / 2)
    source = rotCanvas
  }

  // Target standard 256x256 dimensions for Hyperbeam avatars
  canvas.width = 256
  canvas.height = 256

  ctx.drawImage(
    source,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    256,
    256
  )

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Canvas is empty'))
        return
      }
      resolve(blob)
    }, 'image/png', 1)
  })
}
