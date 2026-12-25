import type { UpdateState } from '@shared/types'

// What choosing Download leads to.
export const afterDownload = ({ installsOnQuit }: UpdateState): string =>
  installsOnQuit
    ? 'Download it now, and it installs when you quit Untai.'
    : 'Download it now, then choose Update now when you want it installed.'
