import React, { useState } from 'react'
import Cropper from 'react-easy-crop'
import { RotateCw, X } from 'lucide-react'
import getCroppedImg from '../../utils/cropImage'

export default function RoomImageEditorModal({
  isOpen,
  imageSrc,
  onClose,
  onCropComplete,
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  if (!isOpen || !imageSrc) return null

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360)
  }

  const handleSave = async () => {
    if (!imageSrc || !croppedAreaPixels) return
    setIsProcessing(true)
    setErrorMsg('')
    try {
      const croppedBlob = await getCroppedImg(imageSrc, croppedAreaPixels, rotation)
      const previewUrl = URL.createObjectURL(croppedBlob)
      onCropComplete({ blob: croppedBlob, previewUrl })
      onClose()
    } catch (err) {
      console.error('Failed to crop image:', err)
      setErrorMsg('Failed to process image. Please try again.')
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 select-none animate-fadeIn font-lato"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isProcessing) onClose()
      }}
    >
      <div
        className="bg-[var(--hb-bg-100)] rounded-[8px] p-6 max-w-[440px] w-full shadow-2xl relative text-[var(--hb-on-bg-primary)] border border-[var(--hb-on-bg-disabled)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          disabled={isProcessing}
          className="absolute top-4 right-4 text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] p-1 rounded transition-colors cursor-pointer disabled:opacity-50"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="text-lg font-bold text-[var(--hb-on-bg-primary)] mb-4">Edit Room Picture</h3>

        {/* Cropper Container */}
        <div className="relative w-full h-[280px] bg-black/70 rounded overflow-hidden select-none">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={1}
            cropShape="round"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onRotationChange={setRotation}
            onCropComplete={(_, croppedPixels) => setCroppedAreaPixels(croppedPixels)}
          />
        </div>

        {/* Controls: Zoom Slider & Rotate Button */}
        <div className="mt-4 flex flex-col gap-3">
          {/* Zoom row */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[var(--hb-on-bg-secondary)] w-12">Zoom</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-[var(--hb-purple)] cursor-pointer h-1.5 bg-[var(--hb-on-bg-disabled)] rounded-lg"
            />
          </div>

          {/* Rotation row */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold text-[var(--hb-on-bg-secondary)]">Rotate</span>
            <button
              type="button"
              onClick={handleRotate}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[var(--hb-purple)] hover:text-[var(--hb-purple-lighten)] hover:bg-[var(--hb-bg-screen)] rounded transition-colors cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate 90° ({rotation}°)</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <span className="text-[var(--hb-red)] text-xs mt-2 font-normal block">
            {errorMsg}
          </span>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 rounded text-sm font-medium text-[var(--hb-on-bg-secondary)] hover:text-[var(--hb-on-bg-primary)] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isProcessing}
            className="w-[90px] h-[34px] rounded bg-[var(--hb-purple)] hover:bg-[var(--hb-purple-lighten)] text-[var(--hb-on-accent)] font-semibold text-base transition-colors cursor-pointer flex items-center justify-center shadow-sm disabled:opacity-50"
          >
            {isProcessing ? 'Saving...' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  )
}
