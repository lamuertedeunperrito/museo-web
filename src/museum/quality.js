export const QUALITY_MODE = detectQualityMode()

export const QUALITY_CONFIG = {
  mode: QUALITY_MODE,
  isMobile: QUALITY_MODE === 'mobile',
  maxImageTextureSize: QUALITY_MODE === 'mobile' ? 1024 : 2048,
  maxPixelRatio: QUALITY_MODE === 'mobile' ? 1.25 : 2,
  antialias: QUALITY_MODE === 'desktop',
  shadows: QUALITY_MODE === 'desktop',
  ceilingLightLimit: QUALITY_MODE === 'mobile' ? 2 : 4,
  ceilingLightIntensity: QUALITY_MODE === 'mobile' ? 0.75 : 1.4,
}

function detectQualityMode() {
  const narrowViewport = window.matchMedia('(max-width: 768px)').matches
  const mobileUserAgent = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  )

  return narrowViewport || mobileUserAgent ? 'mobile' : 'desktop'
}
