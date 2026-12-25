import { memo } from 'react'

import Section from '../../components/Section'
import Webdav from './Webdav'
import { useI18n } from '@/lang'

export default memo(() => {
  const t = useI18n()

  return (
    <Section title={t('setting_sync')}>
      <Webdav />
    </Section>
  )
})
