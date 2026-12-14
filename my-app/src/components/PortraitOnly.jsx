import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import './PortraitOnly.css'

const mobileLandscape = '(orientation: landscape) and (hover: none) and (pointer: coarse)'

export default function PortraitOnly({ children }) {
  const [{ isLandscape, hasOpened }, setOrientation] = useState(() => {
    const isLandscape = window.matchMedia(mobileLandscape).matches
    return { isLandscape, hasOpened: !isLandscape }
  })

  useEffect(() => {
    const orientation = window.matchMedia(mobileLandscape)

    function handleOrientationChange({ matches }) {
      setOrientation(({ hasOpened }) => ({
        isLandscape: matches,
        hasOpened: hasOpened || !matches,
      }))
    }

    orientation.addEventListener('change', handleOrientationChange)
    return () => orientation.removeEventListener('change', handleOrientationChange)
  }, [])

  return (
    <>
      {hasOpened && <div inert={isLandscape}>{children}</div>}
      {isLandscape && (
        <div className="portrait-notice" role="status">
          <div className="portrait-notice-content">
            <Smartphone size={40} strokeWidth={1.6} aria-hidden="true" />
            <h1>Поверните телефон</h1>
            <p>Чтобы продолжить, держите устройство вертикально.</p>
          </div>
        </div>
      )}
    </>
  )
}
