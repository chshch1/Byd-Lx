import { memo, useState } from 'react'

import Section from '../../components/Section'
import IsEnable from './IsEnable'
import Webdav from './Webdav'
import History from './History'
import { useI18n } from '@/lang'
// import SyncHost from './SyncHost'

export default memo(() => {
  const t = useI18n()

  const [host, setHost] = useState('')

  return (
    <Section title={t('setting_sync')}>
      <IsEnable host={host} setHost={setHost} />
      <Webdav />
      <History setHost={setHost} />
    </Section>
  )
})
