import {
  chooseBackup,
  exportBackup,
  getBackupStatus,
  restorePendingBackup
} from '../services/backup'
import { handle } from './respond'

export function registerBackupIpc() {
  handle('backup:status', null, () => getBackupStatus())
  handle('backup:export', null, () => exportBackup())
  handle('backup:chooseImport', null, () => chooseBackup())
  handle('backup:restore', null, () => restorePendingBackup())
}
