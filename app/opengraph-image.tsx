import { OG_SIZE, siteCard } from '@/lib/og/card'
import { SITE_NAME } from '@/lib/seo'

export const alt = `${SITE_NAME}: build your country list on an interactive 3D globe`
export const size = OG_SIZE
export const contentType = 'image/png'

export default function Image() {
  return siteCard()
}
